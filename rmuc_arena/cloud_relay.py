"""Authenticated desktop room transport. Only game messages cross the tunnel."""
import asyncio
import hashlib
import json
import secrets
import time
from contextlib import suppress

from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.websockets import WebSocket, WebSocketDisconnect

from .discovery import presence

ENGINE = "/api/lan/engine"
STATE = "/api/lan/state"
ROOM = "/api/lan/room"
CREATE = {"/api/lan/join", "/api/lan/desk"}
PANEL = {"/api/host/state", "/api/host/role", "/api/host/referee", "/api/lan/ruling"}
HTTP = CREATE | PANEL | {STATE, "/api/lan/ready", "/api/lan/leave", "/api/lan/start",
                         "/api/drive/input", "/api/drive/control", "/api/drive/armor",
                         "/api/commander", "/api/highlights"}
STREAM = {"/api/drive/ws", "/api/drive/input", "/api/lan/watch", "/api/host/watch"}
GRACE = 30


def encode(message):
    return json.dumps(message, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def mobile(headers):
    return headers.get("sec-ch-ua-mobile") == "?1" or any(
        token in headers.get("user-agent", "") for token in ("Android", "Mobile", "iPhone", "iPad"))


class Link:
    def __init__(self, shared, token):
        self.shared, self.token = shared, token
        self.serial = 0
        self.pending = {}
        self.socket = None
        self.lost = None
        self.used = False
        self.presence = {}

    def channel(self):
        if len(self.pending) >= 128 or not self.socket:
            raise ConnectionError
        self.serial += 1
        queue = self.pending[self.serial] = asyncio.Queue(12)
        return self.serial, queue

    async def call(self, path, identity, body):
        key, queue = self.channel()
        try:
            await self.socket.send_text(encode([key, "http", path, identity, body]))
            reply = await asyncio.wait_for(queue.get(), 12)
            if not reply or reply[0] != "http" or type(reply[1]) is not int or not 200 <= reply[1] <= 599:
                raise ConnectionError
            return reply[1], reply[2]
        finally:
            self.pending.pop(key, None)

    async def stream(self, ws, path, identity):
        key, queue = self.channel()
        upstream = self.socket
        async def upload():
            while True:
                data = await ws.receive_text()
                if len(data) > 16384:
                    return
                await upstream.send_text(encode([key, "data", data]))

        async def download():
            while True:
                packet = await queue.get()
                if not packet or packet[0] == "close":
                    return 1008 if packet and packet[1] == 1008 else 1013
                await ws.send_text(packet[1])

        tasks = []
        try:
            await ws.accept()
            await upstream.send_text(encode([key, "open", path, identity]))
            tasks = [asyncio.create_task(fn()) for fn in (upload, download)]
            done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            await ws.close(next(iter(done)).result() or 1000)
        finally:
            self.pending.pop(key, None)
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
            with suppress(RuntimeError, OSError, WebSocketDisconnect):
                await upstream.send_text(encode([key, "close"]))

    def disconnect(self):
        self.socket = None
        self.lost = time.monotonic()
        for queue in self.pending.values():
            while not queue.empty():
                queue.get_nowait()
            queue.put_nowait(None)


class CloudRelay:
    def __init__(self, lobby, build):
        self.lobby, self.build = lobby, build
        self.dashboard = None
        self.player_url = None
        self.links = {}
        self.active = None
        self.lock = asyncio.Lock()
        self.salt = secrets.token_bytes(32)

    def expire(self):
        for session, link in list(self.links.items()):
            if link.lost and time.monotonic() - link.lost >= GRACE:
                self.release(link)
                self.links.pop(session, None)

    def release(self, link):
        if self.active is link:
            self.active = None
            link.used = True

    async def register(self, ws, session):
        await ws.accept()
        link = None
        try:
            hello = await asyncio.wait_for(ws.receive_json(), 6)
            self.expire()
            old = self.links.get(session)
            if (hello["build"] != self.build or type(hello["shared"]) is not bool or
                    old and (old.socket or old.token != hello["token"]) or
                    not old and (hello["token"] or len(self.links) >= 32)):
                return await ws.close(1008)
            link = old or Link(hello["shared"], secrets.token_hex(24))
            self.links[session] = link
            link.socket, link.lost = ws, None
            await ws.send_json([0, "ready", link.token])
            while True:
                key, kind, *payload = await asyncio.wait_for(ws.receive_json(), 12)
                if key == 0:
                    if kind == "stop":
                        self.release(link)
                        del self.links[session]
                        return await ws.close()
                    if kind == "status":
                        if self.active is link:
                            link.presence = payload[0]
                            if payload[1] and not self.lock.locked():
                                self.release(link)
                        await ws.send_json([0, "status", self.active is link, link.used])
                    continue
                queue = link.pending.get(key)
                if queue:
                    if queue.full():
                        link.pending.pop(key)
                        while not queue.empty():
                            queue.get_nowait()
                        queue.put_nowait(None)
                    else:
                        queue.put_nowait([kind, *payload])
        except (WebSocketDisconnect, TimeoutError, ValueError, KeyError, TypeError, IndexError, RuntimeError):
            with suppress(RuntimeError, WebSocketDisconnect):
                await ws.close(1013)
        finally:
            if link and link.socket is ws:
                link.disconnect()
                if link.used and self.links.get(session) is link:
                    del self.links[session]

    def available(self, session, phone):
        return next((link for key, link in self.links.items() if link.socket and not link.used
                     and (link.shared if phone else key == session)), None)

    async def handle(self, scope, receive, send, session, browser, headers, manager=False):
        self.expire()
        path = scope["path"]
        identity = hashlib.sha256(self.salt + session.encode()).hexdigest()
        if scope["type"] == "websocket":
            ws = WebSocket(scope, receive, send)
            if path == ENGINE and not browser:
                return await self.register(ws, session)
            if path not in STREAM or not self.active:
                return await ws.close(1008)
            try:
                return await self.active.stream(ws, path, identity)
            except (ConnectionError, RuntimeError, WebSocketDisconnect, OSError, KeyError):
                with suppress(RuntimeError, WebSocketDisconnect):
                    await ws.close(1013)
                return

        async def reply(data, status=200):
            await JSONResponse(data, status, headers={"Cache-Control":"no-store"})(scope, receive, send)

        if path == ROOM and scope["method"] == "GET":
            info = presence(self.lobby)
            if self.active:
                info.update({k:self.active.presence[k] for k in ("used","busy") if k in self.active.presence})
            return await reply(info)
        if (path not in HTTP or path.startswith("/api/host/") != manager
                or scope["method"] != ("GET" if path == "/api/host/state" else "POST")):
            return await reply({"detail":"无权访问此入口"}, 403)
        phone = browser and mobile(headers)
        try:
            body = {}
            if scope["method"] == "POST":
                length = headers.get("content-length", "")
                if (not length.isdecimal() or len(length)>6 or not 0<int(length)<=600000
                        or headers.get("transfer-encoding") or headers.get("content-type","").split(";")[0]!="application/json"):
                    raise ValueError
                body = await Request(scope, receive).json()
                if not isinstance(body, dict):
                    raise ValueError
            creating = path in CREATE and body.get("create") is True
            if creating and path == "/api/lan/desk" and body.get("role") not in ("observer", "referee"):
                raise ValueError
            if creating and browser and not phone:
                return await reply({"detail":"请用手机或桌面完整版创建"}, 403)
            if path in CREATE and "create" in body and type(body["create"]) is not bool:
                raise ValueError
            if creating:
                async with self.lock:
                    status, data = await self.lobby_request(path, identity, session, phone, body, creating, browser)
            elif path == STATE:
                status, data = await self.lobby_request(path, identity, session, phone, body, False, browser)
            elif self.active:
                if path in CREATE and body.get("room_number") != self.lobby.room_number:
                    return await reply({"detail":"房间已更新，请重新选择机位"}, 409)
                status, data = await self.active.call(path, identity, body)
            else:
                return await reply({"detail":"房间已释放，请返回大厅"}, 409)
            if status == 200 and path == "/api/host/state":
                data.update(url=self.player_url, browser=browser,
                            usage=self.dashboard.usage if self.dashboard else None)
            if status == 200 and isinstance(data, dict) and "creation" in data:
                mine = self.links.get(session)
                if data["creation"]["free"] and path in ("/api/lan/leave", "/api/lan/desk") and self.active:
                    self.release(self.active)
                data["creation"].update(relay=True, phone=phone, available=bool(self.available(session, True)),
                                        hosting=bool(mine and not mine.used and mine.socket),
                                        assigned=bool(mine and mine is self.active))
                if data.get("you") or data["creation"]["role"]:
                    self.lobby.queue_state(identity, False, occupied=True)
            return await reply(data, status)
        except (ValueError, TypeError, KeyError, IndexError):
            return await reply({"detail":"房间数据无效"}, 400)
        except (ConnectionError, TimeoutError, OSError, WebSocketDisconnect, RuntimeError):
            return await reply({"detail":"托管电脑连接中断，正在等待重连"}, 503)

    async def lobby_request(self, path, identity, session, phone, body, creating, browser):
        change = body.get("queue")
        if change is not None and type(change) is not bool:
            raise ValueError
        if change and browser and not phone:
            return 403, {"detail":"请用手机或桌面完整版排队"}
        lobby = self.lobby
        turn = lobby.queue_state(identity, change, occupied=bool(self.active))
        chosen = None
        if creating:
            if self.active or turn["count"] and turn["position"] != 1:
                turn = lobby.queue_state(identity, True, occupied=bool(self.active))
                body, path = {}, STATE
            else:
                chosen = self.available(session, phone)
                if not chosen:
                    return 409, {"detail":"没有可用的托管电脑，请队友在桌面完整版开启托管"}
        link = chosen or self.active
        if link:
            if chosen:
                await chosen.socket.send_json([0, "reserve", lobby.room_number])
            status, data = await link.call(path, identity, {k:v for k,v in body.items() if k!="queue"})
            if status != 200:
                return status, data
            if chosen:
                if not chosen.socket or chosen.used or data["creation"]["free"]:
                    return 409, {"detail":"托管电脑已退出，请重新创建"}
                self.active = link
                lobby.room_number += 1
                turn = lobby.queue_state(identity, False, occupied=True)
            elif data["creation"]["free"]:
                self.release(link)
        else:
            if body.get("player_id"):
                return 409, {"detail":"房间已释放"}
            data = lobby.snapshot(None)
            data["creation"] = turn
        data["creation"].update({k:turn[k] for k in ("position","count","seconds")})
        return 200, data
