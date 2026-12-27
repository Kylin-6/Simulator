"""Installed player. Serve shipped assets on loopback, bridge game data to one room."""
import argparse
import asyncio
from contextlib import asynccontextmanager, nullcontext
from ipaddress import IPv4Address
import json
from pathlib import Path
import socket
import ssl
import sys
import threading
import time
import webbrowser
from urllib.parse import parse_qs, urlsplit

import httpx
import uvicorn
from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from websockets.asyncio.client import connect
from websockets.exceptions import ConnectionClosed, WebSocketException

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from rmuc_arena.discovery import PROTOCOL, register_local
from rmuc_arena.lan_assets import fingerprint, local_parts
from rmuc_arena.lan_host import private
from rmuc_arena.lan_access import login as login_page


class JoinRoom(BaseModel):
    url: str = Field(max_length=96)
    code: str = Field(default="", max_length=64)
    instance: str | None = None


class CloudJoin(BaseModel):
    model_config = {"extra": "forbid"}
    code: str | None = Field(default=None, strict=True, max_length=64)


def installed_cloud(root):
    """Resolve only the shipped room, never a browser-supplied destination."""
    home = root if (root / "scripts/cloud-address.txt").is_file() else root / ".arena_data/cloud"
    address = home / "scripts/cloud-address.txt"
    if not address.is_file():
        return None
    from scripts.play_cloud import credentials
    endpoint = address.read_text("ascii").strip()
    cloud_destination(endpoint)
    return endpoint, credentials(home / "scripts/server.crt", home / "room.artinx")


class RoomSocket(connect):
    def process_redirect(self, exc):
        return exc  # Never follow a redirect with an admission cookie.


def destination(url):
    parsed = urlsplit(url)
    ip = IPv4Address(parsed.hostname)
    if parsed.scheme not in ("http", "https") or not (private(ip) or ip.is_loopback):
        raise ValueError
    port = parsed.port
    origin = f"{parsed.scheme}://{ip}" + (f":{port}" if port else "")
    if url != origin + "/":
        raise ValueError
    return origin


def cloud_destination(url):
    """An installed cloud edition supplies exactly one HTTPS IPv4 origin."""
    parsed = urlsplit(url)
    ip = IPv4Address(parsed.hostname)
    port = parsed.port
    if not port or url != f"https://{ip}:{port}/":
        raise ValueError("请检查联机包中的服务器地址。")
    return url[:-1]


def allowed(request):
    host, port = request.scope["server"][:2]
    authority = f"127.0.0.1:{port}"
    origin = request.headers.get("origin")
    # Opening the local player from the local menu changes the port. Permit
    # only the top-level document hop. API calls and WS must be same-origin.
    menu = (request.scope.get("method") == "GET" and request.scope["path"] == "/" and
            request.headers.get("sec-fetch-mode") == "navigate" and
            request.headers.get("sec-fetch-site") == "same-site")
    return (host == "127.0.0.1" and request.client.host == host
            and request.headers.get("host") == authority
            and (menu or request.headers.get("sec-fetch-site") not in ("cross-site", "same-site"))
            and (origin == "http://" + authority or
                 origin is None and request.scope.get("method") in ("GET", "HEAD")))


def create_player(assets, *, context=None, build=None, cloud_endpoint=None):
    if cloud_endpoint is not None:
        if not context or not context.check_hostname or context.verify_mode != ssl.CERT_REQUIRED:
            raise ValueError("联机包需要验证服务器证书。")
        cloud_origin = cloud_destination(cloud_endpoint)
    build = build or fingerprint(assets)
    context = context or ssl.create_default_context()
    host = None
    if cloud_endpoint:
        from rmuc_arena.desktop_relay import DesktopHost
        host = DesktopHost(assets, build, cloud_origin, context, RoomSocket)
    remote = None
    tables = {}
    joining = asyncio.Lock()

    @asynccontextmanager
    async def lifespan(app):
        yield
        if host:
            await host.stop(force=True)
        if remote:
            await remote.aclose()
        await asyncio.to_thread(directory.close)

    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.state.hosting = host
    app.state.last_use = time.monotonic()
    app.state.streams = 0
    directory = register_local(app)

    @app.middleware("http")
    async def local_only(request: Request, call_next):
        if not allowed(request):
            return Response(status_code=403)
        app.state.last_use = time.monotonic()
        if request.method == "POST":
            length = request.headers.get("content-length", "")
            form = cloud_endpoint and request.url.path == "/api/room/access"
            expected = "application/x-www-form-urlencoded" if form else "application/json"
            if (not length.isdecimal() or len(length) > 6 or int(length) > (1024 if form else 600000) or
                    request.headers.get("content-type", "").split(";")[0] != expected):
                return Response(status_code=400)
        result = await call_next(request)
        result.headers["X-Frame-Options"] = "DENY"
        result.headers["X-Content-Type-Options"] = "nosniff"
        return result

    @app.get("/")
    async def index():
        if cloud_endpoint and not remote:
            return login_page(cloud=True, direct=True)
        return FileResponse(assets / ("index.html" if remote else "client.html"),
                            headers={"Cache-Control": "no-store"})

    @app.post("/api/local/connect")
    async def join(room: JoinRoom):
        nonlocal remote
        if joining.locked() or remote:
            raise HTTPException(409, "当前客户端已连接。换房请重新启动客户端。")
        if cloud_endpoint is not None:
            if room.url != cloud_endpoint:
                raise HTTPException(403, "此邀请只能用于指定的训练房。")
            if not room.code:
                raise HTTPException(403, "请输入房间密码。")
            origin = cloud_origin
        else:
            try:
                origin = destination(room.url)
            except (ValueError, TypeError):
                raise HTTPException(400, "请填写局域网或训练私网的房间地址。")
        async with joining:
            client = httpx.AsyncClient(base_url=origin, verify=context, trust_env=False,
                                       headers={"Origin": origin}, timeout=8)
            try:
                if origin.startswith("https:"):
                    login = await client.post("/api/room/access", data={"code": room.code})
                    if login.status_code == 429:
                        raise HTTPException(429, "尝试次数过多，请稍后再试。")
                    if login.status_code != 303:
                        raise HTTPException(403, "房间密码不正确。" if cloud_endpoint else "房间准入失败，请核对玩家地址和口令。")
                response = await client.get("/api/lan/room")
                if response.status_code == 403:
                    raise HTTPException(403, "专职主持电脑不能入座，请换到玩家电脑。")
                info = response.raise_for_status().json()
                if info["game"] != PROTOCOL or room.instance and info["instance"] != room.instance:
                    raise HTTPException(409, "房间已更换，请重新选择。")
                config = await client.get("/api/lan/client")
                data = config.json() if config.status_code == 200 else {}
                if data.get("build") != build:
                    raise HTTPException(409, "资源版本不匹配，请使用房主分发的同版客户端。")
                tables.update(health=data["health"], models=data["models"])
                if cloud_endpoint:
                    tables["health"]["cloud_client"] = True
                if data.get("local_static"):
                    tables["parts"] = await asyncio.to_thread(local_parts)
                remote = client
                return {"connected": True}
            except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
                raise HTTPException(502, "未能连接房间，请检查玩家端口、网络和 HTTPS 证书。")
            finally:
                if remote is not client:
                    await client.aclose()

    app.state.join = join

    if cloud_endpoint:
        @app.post("/api/room/access")
        async def direct_login(request: Request):
            from fastapi.responses import RedirectResponse
            fields = parse_qs((await request.body()).decode("utf-8", "replace"), keep_blank_values=True)
            values = fields.get("code", [])
            if len(values) != 1 or not 1 <= len(values[0]) <= 64:
                return login_page(True, cloud=True, direct=True)
            try:
                await join(JoinRoom(url=cloud_endpoint, code=values[0]))
            except HTTPException as exc:
                return login_page(True, cloud=True, direct=True, status=exc.status_code, message=exc.detail)
            return RedirectResponse("/", status_code=303)

    if host:
        @app.post("/api/local/hosting")
        async def hosting(request: Request):
            if not remote:
                raise HTTPException(409, "请先登录云房间")
            data = await request.json()
            if data == {"enabled": True}:
                await host.enable(remote, True)
            elif data == {"enabled": False}:
                await host.stop()
            else:
                raise HTTPException(400)
            return {"ok":True}

    @app.api_route("/api/{path:path}", methods=["GET", "POST"])
    async def api(path: str, request: Request):
        if not remote:
            raise HTTPException(409, "请先连接房间。")
        if request.method == "GET":
            if path == "health":
                return tables["health"]
            if path == "drive/models":
                return tables["models"]
            if path == "custom-models":
                return []  # Local game pack contains the built-in models only.
            replay = path.split("/")
            if path != "matches" and not (len(replay) == 2 and replay[0] == "replays" and
                    replay[1].replace("-", "").replace("_", "").isalnum()):
                raise HTTPException(403)
        elif path not in {"lan/join", "lan/ready", "lan/leave", "lan/state", "lan/start", "lan/desk", "lan/ruling",
                           "drive/input", "drive/control", "drive/armor", "commander", "highlights"}:
            raise HTTPException(403)
        if host and path in ("lan/join", "lan/desk"):
            data = await request.json()
            if isinstance(data, dict) and data.get("create") is True:
                await host.enable(remote, False)
        req = remote.build_request(request.method, "/api/" + path,
                                   content=await request.body(), headers={"Content-Type": "application/json"})
        try:
            response = await remote.send(req, stream=True)
        except httpx.HTTPError:
            raise HTTPException(502, "房间连接中断，请检查网络。")
        if response.status_code == 403:
            await response.aclose()
            raise HTTPException(403, "房间拒绝访问。房间重开后请重新启动客户端。")

        async def chunks():
            try:
                async for chunk in response.aiter_bytes():
                    yield chunk
            finally:
                await response.aclose()
        return StreamingResponse(chunks(), status_code=response.status_code,
                                 media_type="application/json", headers={"Cache-Control": "no-store"})

    @app.websocket("/api/drive/{route}")
    async def bridge(ws: WebSocket, route: str):
        if route not in ("input", "ws"):
            await ws.close(code=1008)
            return
        await relay(ws, "/api/drive/" + route)

    @app.websocket("/api/lan/watch")
    async def watch(ws: WebSocket):
        await relay(ws, "/api/lan/watch")

    async def relay(ws: WebSocket, path: str):
        if not remote or not allowed(ws):
            await ws.close(code=1008)
            return
        origin = str(remote.base_url).rstrip("/")
        cookie = remote.build_request("GET", path).headers.get("cookie")
        headers = {"Cookie": cookie} if cookie else {}
        options = {"ssl": context} if origin.startswith("https:") else {}
        await ws.accept()
        app.state.streams += 1
        status = 1013
        try:
            async with RoomSocket("ws" + origin[4:] + path, origin=origin, proxy=None, max_queue=4,
                                  max_size=8*1024*1024, open_timeout=5, close_timeout=1,
                                  additional_headers=headers, **options) as upstream:
                if path != "/api/drive/input" and "parts" in tables:
                    frame, ids = tables["parts"]
                    hello = json.loads(await asyncio.wait_for(ws.receive_text(), 5))
                    if not isinstance(hello, dict):
                        return
                    await upstream.send(json.dumps({**hello, "static_parts": ids}))
                    first = json.loads(await asyncio.wait_for(upstream.recv(), 8))
                    for field in first.pop("local", []):
                        first["state"]["frame"][field] = frame[field]
                    await ws.send_json(first)
                async def outbound():
                    while True:
                        await upstream.send(await ws.receive_text())

                async def inbound():
                    while True:
                        await ws.send_text(await upstream.recv())

                tasks = [asyncio.create_task(fn()) for fn in (outbound, inbound)]
                try:
                    await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
                finally:
                    for task in tasks:
                        task.cancel()
                    await asyncio.gather(*tasks, return_exceptions=True)
                    if upstream.close_code in (1000, 1008):
                        status = upstream.close_code
        except ConnectionClosed as exc:
            if exc.rcvd and exc.rcvd.code == 1008:
                status = 1008
        except (WebSocketException, WebSocketDisconnect, OSError, asyncio.TimeoutError, ValueError, KeyError):
            pass
        finally:
            app.state.last_use = time.monotonic()
            app.state.streams -= 1
        try:
            await ws.close(code=status)
        except (WebSocketDisconnect, RuntimeError):
            pass

    app.mount("/", StaticFiles(directory=assets))
    return app


def register_player(app, assets):
    """A private loopback origin per joined room. Other tabs keep their local match."""
    from rmuc_arena.local_hosting import authorize
    workers = set()
    lock = asyncio.Lock()
    build = None
    cloud_lock = asyncio.Lock()
    probe = None
    cached, expires = None, 0.
    original = app.router.lifespan_context

    @asynccontextmanager
    async def lifespan(parent):
        async with original(parent):
            yield
            if probe is not None:
                await probe.aclose()
            for server, task in tuple(workers):
                server.should_exit = True
            await asyncio.gather(*(task for _, task in tuple(workers)), return_exceptions=True)
    app.router.lifespan_context = lifespan

    async def run(server, player, listener):
        with listener:
            task = asyncio.create_task(server.serve(sockets=[listener]))
            try:
                while not task.done() and not server.should_exit:
                    await asyncio.wait([task], timeout=3)
                    if player.state.hosting and player.state.hosting.socket:
                        continue
                    if not player.state.streams and time.monotonic() - player.state.last_use > 180:
                        server.should_exit = True
            finally:
                server.should_exit = True
                await task

    @app.post("/api/local/connect")
    async def local_join(request: Request, room: JoinRoom):
        authorize(request)
        return await launch(room)

    @app.get("/api/local/cloud")
    async def cloud_status(request: Request):
        nonlocal probe, cached, expires
        authorize(request)
        if request.headers.get("sec-fetch-site") in ("cross-site", "same-site"):
            raise HTTPException(403)
        async with cloud_lock:
            if cached is not None and time.monotonic() < expires:
                return cached
            status = {"enabled": True, "online": False}
            try:
                cloud = await asyncio.to_thread(installed_cloud, ROOT)
                if not cloud:
                    return {"enabled": False, "online": False}
                endpoint, context = cloud
                origin = cloud_destination(endpoint)
                if probe is None or str(probe.base_url).rstrip("/") != origin:
                    if probe is not None:
                        await probe.aclose()
                    probe = httpx.AsyncClient(base_url=origin, verify=context, trust_env=False,
                                              headers={"Origin": origin}, timeout=3)
                response = await probe.get("/api/lan/room")
                info = response.raise_for_status().json()
                if (info["game"] == PROTOCOL and type(info["busy"]) is bool
                        and type(info["used"]) is type(info["capacity"]) is int
                        and 0 <= info["used"] <= info["capacity"] <= 10):
                    status.update(online=True, busy=info["busy"], used=info["used"], capacity=info["capacity"])
            except (httpx.HTTPError, ValueError, OSError, KeyError, TypeError):
                if probe is not None:
                    await probe.aclose()
                    probe = None
            cached, expires = status, time.monotonic() + 1.5
            return status

    @app.post("/api/local/cloud/connect")
    async def cloud_join(request: Request, invitation: CloudJoin):
        authorize(request)
        try:
            cloud = await asyncio.to_thread(installed_cloud, ROOT)
        except (OSError, ValueError, TypeError):
            cloud = None
        if not cloud:
            raise HTTPException(409, "缺少云房配置，请完整解压队内联机包。")
        if not invitation.code:
            raise HTTPException(403, "请输入房间密码。")
        endpoint, context = cloud
        return await launch(JoinRoom(url=endpoint, code=invitation.code), context, endpoint)

    async def launch(room, context=None, endpoint=None):
        nonlocal build
        if lock.locked() or len(workers) >= 6:
            raise HTTPException(409, "已有连接，请关闭不用的房间并稍后重试。")
        async with lock:
            if not build:
                build = await asyncio.to_thread(fingerprint, assets)
            player = await asyncio.to_thread(create_player, assets, build=build, context=context, cloud_endpoint=endpoint)
            await player.state.join(room)
            listener = socket.socket()
            listener.bind(("127.0.0.1", 0))
            listener.listen()
            server = uvicorn.Server(uvicorn.Config(player, proxy_headers=False, access_log=False, log_level="warning",
                                                   ws_per_message_deflate=False, ws_max_size=16384, ws_max_queue=4))
            # Signals and the event loop belong to the single-player launcher.
            server.capture_signals = nullcontext
            task = asyncio.create_task(run(server, player, listener))
            workers.add((server, task))
            task.add_done_callback(lambda done: workers.discard((server, done)))
            while not server.started:
                if task.done():
                    raise HTTPException(503, "本机客户端启动失败，请重开游戏。")
                await asyncio.sleep(.01)
            port = listener.getsockname()[1]
            desktop = getattr(app.state, "desktop", None)
            if desktop is not None:
                desktop.player(port, task)
            return {"port": port}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--frontend-dir", type=Path, default=ROOT / "frontend/dist")
    p.add_argument("--no-open", action="store_true")
    args = p.parse_args()
    if not (args.frontend_dir / "client.html").is_file():
        p.error("缺少本机联机资源，请完整解压玩家包。")
    app = create_player(args.frontend_dir.resolve())
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        listener.listen()
        url = f"http://127.0.0.1:{listener.getsockname()[1]}/"
        print(url, flush=True)
        if not args.no_open:
            threading.Timer(.35, webbrowser.open, args=(url,)).start()
        uvicorn.Server(uvicorn.Config(app, proxy_headers=False, access_log=False, log_level="warning",
                                      ws_per_message_deflate=False, ws_max_size=16384,
                                      ws_max_queue=4)).run(sockets=[listener])


if __name__ == "__main__":
    main()
