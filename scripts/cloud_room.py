"""One Linux room, a mutual TLS game listener and a loopback-only host panel."""
import asyncio
from contextlib import nullcontext
from ipaddress import IPv4Address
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
    async def players(scope, receive, send):
        if scope["type"] == "lifespan":
            return await app(scope, receive, send)
        path = scope["path"]
        ws = scope["type"] == "websocket"
        method = scope.get("method")
        if (scope["server"][0] == host and scope["scheme"] == ("wss" if ws else "https")
                and (path in WS if ws else (method == "GET" and path in GET
                                             or method == "POST" and path in POST))):
            return await app(scope, receive, send)
        if ws:
            return await send({"type": "websocket.close", "code": 1008})
        await JSONResponse({"detail": "本入口仅开放训练对局数据"}, status_code=403)(scope, receive, send)

    async def panel(scope, receive, send):
        # The SSH tunnel carries plain loopback HTTP. Only the advertised
        # player address is HTTPS. Preserve the real scheme for origin checks.
        scope.setdefault("state", {})["player_scheme"] = "https"
        return await app(scope, receive, send)

    return players, panel


def configure(host, data, credentials):
    host = player_ip(host)
    assets = ROOT / "frontend/dist"
    if not all((assets / page).is_file() for page in ("index.html", "client.html", "host.html")):
        raise RuntimeError("Build all player and host entries before starting the room")
    code = (credentials / "room").read_text(encoding="utf-8").strip()
    if not 1 <= len(code) <= 64:
        raise ValueError("Missing or invalid room credential")
    app = create_app("trusted-local", data / "submissions", data / "cup-data",
                     workspace_registry=data / "workspaces.json", lan_host=host,
                     dedicated_host=True, frontend_dir=assets, clients_only=True, room_code=code)
    players, panel = listeners(app, host)
    options = dict(port=PANEL_PORT, workers=1, log_level="warning", proxy_headers=False,
                   access_log=False, ws_max_size=16384, ws_max_queue=8, ws_per_message_deflate=True,
                   ws_ping_interval=10, ws_ping_timeout=10, timeout_graceful_shutdown=12)
    public = uvicorn.Config(players, host=host, ssl_certfile=str(credentials / "server.crt"),
                            ssl_keyfile=str(credentials / "server.key"), ssl_ca_certs=str(credentials / "players.crt"),
                            ssl_cert_reqs=ssl.CERT_REQUIRED, limit_concurrency=128, **options)
    public.load()
    if not public.ssl or public.ssl.verify_mode != ssl.CERT_REQUIRED:
        raise RuntimeError("Client certificate verification is required")
    public.ssl.minimum_version = ssl.TLSVersion.TLSv1_2
    # The shared FastAPI app runs its startup and shutdown exactly once.
    local = uvicorn.Config(panel, host="127.0.0.1", lifespan="off", **options)
    return public, local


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
