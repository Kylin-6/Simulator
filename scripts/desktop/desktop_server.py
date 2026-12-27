"""Single desktop session. The Electron parent owns the lifetime of every listener."""
import asyncio
from contextlib import ExitStack, nullcontext
import json
import os
from pathlib import Path
import socket
import sys
import threading
import time

import uvicorn
from fastapi import HTTPException
from starlette.responses import FileResponse, Response

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from rmuc_arena.discovery import advertise
from rmuc_arena.local_hosting import PANEL_PORT
from rmuc_arena.paths import data_path
from rmuc_arena.server import create_app


def notify(kind, port):
    print("ARTINX " + json.dumps([kind, port]), flush=True)


def bind(ip, port):
    sock = socket.socket()
    try:
        sock.bind((ip, port))
        sock.listen()
        return sock
    except BaseException:
        sock.close()
        raise


def paired(stack, ip):
    # A cloud referee tunnel can own the preferred local port. Never attach to it.
    for port in [PANEL_PORT, 0, 0, 0]:
        with ExitStack() as attempt:
            try:
                panel = attempt.enter_context(bind("127.0.0.1", port))
                public = attempt.enter_context(bind(ip, panel.getsockname()[1]))
            except OSError:
                continue
            stack.enter_context(attempt.pop_all())
            return panel, public
    raise OSError("No common port for the game and host")


class Desktop:
    def __init__(self, data):
        self.data = data
        self.port = None
        self.server = None
        self.thread = None
        self.stopping = threading.Event()

    def player(self, port, task):
        notify("player", port)
        task.add_done_callback(lambda _: notify("closed", port))

    def host(self, ip):
        if self.port:
            return self.port
        if self.stopping.is_set() or self.thread and self.thread.is_alive():
            raise HTTPException(409, "正在关闭上次的房间，请稍后再试。")
        self.server = None
        self.thread = threading.Thread(target=self._serve, args=(ip,), daemon=True)
        self.thread.start()
        for _ in range(300):
            if self.port:
                return self.port
            if not self.thread.is_alive():
                break
            time.sleep(.05)
        self.stopping.set()
        if self.server:
            self.server.should_exit = True
        raise HTTPException(503, "开房失败，请检查本机网卡和网络权限后重启游戏。")

    def _serve(self, ip):
        lan = self.data / "lan"
        with ExitStack() as stack:
            panel, players = paired(stack, ip)
            port = panel.getsockname()[1]
            app = create_app("trusted-local", lan / "submissions", lan / "cup-data",
                             workspace_registry=lan / "workspaces.json", lan_host=ip,
                             dedicated_host=True, frontend_dir=ROOT / "frontend/dist")
            server = uvicorn.Server(uvicorn.Config(
                app, host=ip, port=port, log_level="warning", proxy_headers=False,
                access_log=False, ws_max_size=16384, ws_per_message_deflate=True))
            self.server = server
            server.capture_signals = nullcontext

            async def run():
                job = asyncio.create_task(server.serve(sockets=[panel, players]))
                try:
                    while not server.started and not job.done():
                        await asyncio.sleep(.01)
                    if server.started and not self.stopping.is_set():
                        advertise(stack, app.state.drive.lobby, ip, port)
                        notify("host", port)
                        self.port = port
                    else:
                        server.should_exit = True
                    await job
                finally:
                    if self.port:
                        notify("closed", port)
                    self.port = None

            asyncio.run(run())

    def stop(self):
        self.stopping.set()
        if self.server:
            self.server.should_exit = True
        if self.thread:
            self.thread.join(6)


class Menu:
    """Only replace the local menu chunks. Multiplayer checks the original shipped assets."""
    def __init__(self, app, desktop):
        self.app, self.desktop = app, desktop
        root = ROOT / "frontend/menu"
        self.files = {"/" + f.relative_to(root).as_posix(): f for f in root.rglob("*") if f.is_file()}
        self.files["/"] = self.files["/index.html"]

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            path = scope["path"]
            if self.desktop.port and path.startswith("/api/") and path != "/api/local/hosting":
                return await Response(status_code=403)(scope, receive, send)
            if path in self.files and scope["method"] in ("GET", "HEAD"):
                return await FileResponse(self.files[path], headers={"Cache-Control": "no-cache"})(scope, receive, send)
        await self.app(scope, receive, send)


async def main():
    data = data_path(".arena_data")
    data.mkdir(parents=True, exist_ok=True)
    # Reuse the origin so local settings survive a relaunch. Never reuse another process.
    previous = data / "desktop-port"
    try:
        port = int(previous.read_text("ascii"))
        if not 1024 <= port <= 65535:
            raise ValueError
        listener = bind("127.0.0.1", port)
    except (OSError, ValueError):
        listener = bind("127.0.0.1", 0)
    with listener:
        port = listener.getsockname()[1]
        desktop = Desktop(data)
        app = create_app("trusted-local", data / "submissions", data / "cup-data",
                         local_hosting=True, local_discovery=True)
        app.state.desktop = desktop
        server = uvicorn.Server(uvicorn.Config(Menu(app, desktop), host="127.0.0.1", port=port,
            log_level="warning", access_log=False, proxy_headers=False, ws_per_message_deflate=False))

        def monitor():
            try:
                sys.stdin.buffer.read(1)
            finally:
                server.should_exit = True

        threading.Thread(target=monitor, daemon=True).start()
        task = asyncio.create_task(server.serve(sockets=[listener]))
        try:
            while not server.started and not task.done():
                await asyncio.sleep(.015)
            if server.started:
                previous.write_text(str(port), encoding="ascii")
                notify("menu", port)
            await task
        finally:
            desktop.stop()


if __name__ == "__main__":
    os.chdir(ROOT)
    asyncio.run(main())
