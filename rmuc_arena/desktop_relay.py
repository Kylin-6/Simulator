"""Outbound-only, one-room desktop host. No local listening port or remote filesystem API."""
import asyncio
import json
import time
from contextlib import suppress

import httpx
from fastapi import HTTPException
from websockets.exceptions import WebSocketException

from .cloud_relay import ENGINE, GRACE, HTTP, PANEL, STREAM, encode
from .discovery import presence
from .paths import data_path


def create_worker(assets):
    from .server import create_app
    root = data_path(".arena_data") / "cloud-host"
    return create_app("trusted-local", root / "submissions", root / "matches",
                      workspace_registry=root / "workspaces.json", lan_host="127.0.0.1",
                      frontend_dir=assets, clients_only=True, self_service=True, relay_worker=True)


async def dispatch(app, socket, key, path, session, body=None, queue=None):
    panel = path in PANEL or path == "/api/host/watch"
    target = app.state.host_panel.panel if panel else app
    state = dict(cloud_session=session)
    if path.startswith("/api/host/"):
        state.update(cloud_browser=True, host_session=session)
    async def respond(*fields):
        await socket.send(encode([key, *fields]))

    if queue is None:
        if path not in HTTP:
            return await respond("http", 403, {})
        async def route(scope, receive, send):
            scope["state"] = state
            await target(scope, receive, send)
        try:
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=route),
                                         base_url="http://127.0.0.1") as client:
                result = await (client.get(path) if path == "/api/host/state" else client.post(path, json=body))
                await respond("http", result.status_code, result.json())
        except Exception:
            await respond("http", 502, {"detail":"托管电脑处理失败"})
        return

    if path not in STREAM:
        return await respond("close", 1008)
    scope = dict(type="websocket", scheme="ws", path=path, query_string=b"", state=state,
                 headers=[(b"host", b"127.0.0.1")], server=("127.0.0.1", 80), client=("127.0.0.1", 0))
    async def send(message):
        if message["type"] == "websocket.send":
            await respond("data", message["text"])
        elif message["type"] == "websocket.close":
            await respond("close", message["code"])
    try:
        await target(scope, queue.get, send)
    finally:
        await respond("close", 1000)


async def serve_link(app, socket, assigned):
    room = app.state.drive
    channels, tasks = {}, set()
    async def heartbeat():
        while True:
            info = await asyncio.to_thread(presence, room.lobby)
            with room.lock:
                free = not room.busy and not room.lobby.members and not room.lobby.creator
            await socket.send(encode([0, "status", info, free and assigned.is_set()]))
            await asyncio.sleep(1)
    pulse = asyncio.create_task(heartbeat())
    try:
        while True:
            key, kind, *args = json.loads(await asyncio.wait_for(socket.recv(), 8))
            if key == 0:
                if kind == "reserve":
                    with room.lock:
                        if not room.busy and not room.lobby.members and not room.lobby.creator:
                            room.lobby.room_number = args[0]
                if kind == "status":
                    if args[0]:
                        assigned.set()
                    if args[1]:
                        return
                continue
            if kind in ("http","open"):
                if len(tasks) >= 128 or key in channels:
                    raise ValueError
                queue = None
                if kind == "open":
                    queue = channels[key] = asyncio.Queue(64)
                    queue.put_nowait({"type":"websocket.connect"})
                task = asyncio.create_task(dispatch(app, socket, key, *args, queue=queue))
                tasks.add(task)
                def done(task, key=key):
                    tasks.discard(task)
                    channels.pop(key, None)
                    if not task.cancelled():
                        task.exception()
                task.add_done_callback(done)
            elif key in channels:
                message = ({"type":"websocket.receive","text":args[0]} if kind == "data"
                           else {"type":"websocket.disconnect","code":1000})
                await asyncio.wait_for(channels[key].put(message), 1)
    finally:
        pending = [pulse, *tasks]
        for task in pending:
            task.cancel()
        await asyncio.gather(*pending, return_exceptions=True)


class DesktopHost:
    def __init__(self, assets, build, origin, context, connector):
        self.assets, self.build, self.origin = assets, build, origin
        self.context, self.connector = context, connector
        self.task = self.socket = self.worker = None
        self.assigned = asyncio.Event()
        self.lock = asyncio.Lock()

    async def enable(self, remote, shared):
        async with self.lock:
            if self.task and not self.task.done():
                if self.socket and not self.assigned.is_set():
                    return
                raise HTTPException(409, "托管连接正在恢复或已被占用")
            self.assigned.clear()
            ready = asyncio.Event()
            cookie = remote.build_request("GET", ENGINE).headers["cookie"]
            self.task = asyncio.create_task(self.run(cookie, shared, ready))
            wait = asyncio.create_task(ready.wait())
            try:
                await asyncio.wait([wait,self.task], timeout=25, return_when=asyncio.FIRST_COMPLETED)
                if not ready.is_set():
                    await self.stop()
                    raise HTTPException(503, "托管启动失败，请检查本机引擎和客户端版本")
            finally:
                wait.cancel()

    async def stop(self, force=False):
        if self.task:
            if not force and (self.assigned.is_set() or self.worker and
                    (self.worker.busy or self.worker.lobby.members or self.worker.lobby.creator)):
                raise HTTPException(409, "本局正在使用这台电脑")
            if self.socket:
                with suppress(OSError, WebSocketException):
                    await self.socket.send(encode([0,"stop"]))
            self.task.cancel()
            await asyncio.gather(self.task, return_exceptions=True)
            self.task = None

    async def run(self, cookie, shared, ready):
        app = await asyncio.to_thread(create_worker, self.assets)
        self.worker = room = app.state.drive
        token, deadline = "", 0
        try:
            while not token or time.monotonic() < deadline:
                try:
                    async with self.connector("ws"+self.origin[4:]+ENGINE, origin=self.origin,
                            additional_headers={"Cookie":cookie}, ssl=self.context, proxy=None,
                            open_timeout=5, close_timeout=1, max_size=2**21, ping_interval=5, ping_timeout=5) as socket:
                        await socket.send(encode(dict(build=self.build, shared=shared, token=token)))
                        _, kind, token = json.loads(await asyncio.wait_for(socket.recv(), 5))
                        if kind != "ready":
                            return
                        self.socket, deadline = socket, 0
                        room.relay_paused = False
                        ready.set()
                        await serve_link(app, socket, self.assigned)
                        return
                except (WebSocketException, OSError, TimeoutError):
                    if not token:
                        return
                    self.socket = None
                    room.relay_paused = True
                    deadline = deadline or time.monotonic()+GRACE
                    await asyncio.sleep(1)
        finally:
            self.socket = self.worker = None
            await asyncio.gather(asyncio.to_thread(room.shutdown), asyncio.to_thread(app.state.arena.shutdown))
