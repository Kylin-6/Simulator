"""One room shared by the team client, HTTPS browser and local control panel."""
import asyncio
from contextlib import nullcontext
from ipaddress import IPv4Address, IPv4Network
import os
from pathlib import Path
import signal
import ssl
import sys

import uvicorn
from starlette.responses import JSONResponse

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from rmuc_arena.local_hosting import PANEL_PORT
from rmuc_arena.server import create_app
from scripts.cloud_web import BROWSER_PORT, CloudWeb


# Never expose the general-purpose local server, host controls, uploads, assets
# or replay archive on the public socket, even with a valid player certificate.
GET = frozenset({"/api/lan/room", "/api/lan/client"})
POST = frozenset({
    "/api/room/access", "/api/lan/state", "/api/lan/join", "/api/lan/ready",
    "/api/lan/leave", "/api/drive/input", "/api/drive/control", "/api/drive/armor",
    "/api/commander", "/api/highlights",
})
WS = frozenset({"/api/drive/ws", "/api/drive/input", "/api/lan/watch"})


def player_ip(address):
    ip = IPv4Address(address)
    if ip.is_loopback or ip.is_unspecified or ip.is_multicast or ip.is_reserved:
        raise ValueError("ARTINX_ROOM_IP must name a non-loopback IPv4 interface")
    return str(ip)


def listeners(app, host):
    post = POST | {"/api/lan/start", "/api/lan/desk"} if app.state.drive.lobby.self_service else POST
    async def players(scope, receive, send):
        if scope["type"] == "lifespan":
            return await app(scope, receive, send)
        path = scope["path"]
        ws = scope["type"] == "websocket"
        method = scope.get("method")
        if (scope["server"][0] == host and scope["scheme"] == ("wss" if ws else "https")
                and (path in WS if ws else (method == "GET" and path in GET
                                             or method == "POST" and path in post))):
            return await app(scope, receive, send)
        if ws:
            return await send({"type": "websocket.close", "code": 1008})
        await JSONResponse({"detail": "本入口仅开放训练对局数据"}, status_code=403)(scope, receive, send)

    async def panel(scope, receive, send):
        scope.setdefault("state", {})["player_scheme"] = "https"
        return await app(scope, receive, send)

    return players, panel


def configure(host, data, credentials):
    host = player_ip(host)
    assets = ROOT / "frontend/dist"
    if not all((assets / page).is_file() for page in ("index.html", "client.html", "host.html")):
        raise RuntimeError("Build all player and host entries before starting the room")
    code = (credentials / "room").read_text(encoding="utf-8").rstrip("\r\n")
    if not code.strip() or len(code) > 64 or "\n" in code or "\r" in code:
        raise ValueError("Missing or invalid room credential")
    if not (assets / "assets/referee.html").is_file():
        raise RuntimeError("Build the cloud desk first")
    import psutil
    networks = tuple(IPv4Network(item.strip()) for item in os.environ["ARTINX_HOST_NETWORKS"].split(","))
    account = (credentials / "host").read_text(encoding="utf-8").splitlines()
    if len(account) != 2 or not all(1 <= len(field) <= 64 for field in account):
        raise ValueError("Expected a host username and password on separate lines")
    app = create_app("trusted-local", data / "submissions", data / "cup-data",
                     workspace_registry=data / "workspaces.json", lan_host=host,
                     dedicated_host=True, frontend_dir=assets, clients_only=True, self_service=True, relay_only=True)
    players, panel = listeners(app, host)
    gateway = CloudWeb(app, players, host, assets, code, *account, monitor=psutil, admin_networks=networks, relay=True)
    options = dict(workers=1, interface="asgi3", log_level="warning", proxy_headers=False,
                   access_log=False, ws_max_size=16384, ws_max_queue=8, ws_per_message_deflate=True,
                   ws_ping_interval=10, ws_ping_timeout=10, timeout_graceful_shutdown=12)
    tls = dict(ssl_certfile=str(credentials / "server.crt"), ssl_keyfile=str(credentials / "server.key"))
    public = uvicorn.Config(gateway.installed, host=host, port=PANEL_PORT, **tls,
                            ssl_ca_certs=str(credentials / "players.crt"),
                            ssl_cert_reqs=ssl.CERT_REQUIRED, limit_concurrency=128, **{**options, "ws_max_size": 16*1024*1024})
    public.load()
    if not public.ssl or public.ssl.verify_mode != ssl.CERT_REQUIRED:
        raise RuntimeError("Client certificate verification is required")
    public.ssl.minimum_version = ssl.TLSVersion.TLSv1_2
    # The shared FastAPI app runs its startup and shutdown exactly once.
    local = uvicorn.Config(panel, host="127.0.0.1", port=PANEL_PORT, lifespan="off", **options)
    web = uvicorn.Config(gateway.browser, host=host, port=BROWSER_PORT, lifespan="off",
                         limit_concurrency=128, **tls, **options)
    web.load()
    web.ssl.minimum_version = ssl.TLSVersion.TLSv1_2
    return public, local, web


async def main():
    os.chdir(ROOT)
    configs = configure(os.environ["ARTINX_ROOM_IP"], Path(os.environ["RMUC_USER_DATA"]),
                        Path(os.environ["CREDENTIALS_DIRECTORY"]))
    servers = [uvicorn.Server(config) for config in configs]
    for server in servers:
        server.capture_signals = nullcontext

    def stop():
        for server in servers:
            server.should_exit = True

    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, stop)
    tasks = [asyncio.create_task(server.serve()) for server in servers]
    await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
    stop()
    await asyncio.gather(*tasks)


if __name__ == "__main__":
    asyncio.run(main())
