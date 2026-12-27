"""HTTPS admission for browser players, installed clients and the cloud desk."""
from collections import OrderedDict, deque
import hashlib
import json
from pathlib import Path
import secrets
import time
from urllib.parse import parse_qs

from starlette.requests import HTTPConnection, Request
from starlette.datastructures import Headers
from starlette.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse
from starlette.websockets import WebSocketDisconnect

from rmuc_arena.lan_access import login
from rmuc_arena.lan_assets import release_files
from rmuc_arena.local_hosting import PANEL_PORT


BROWSER_PORT = 62719
SESSION_SECONDS = 8 * 3600
HOST_POST = {"/api/host/role", "/api/host/start", "/api/host/referee"}
NO_STORE = {"Cache-Control": "no-store", "X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff"}


def valid_body(headers, kind, limit):
    size = headers.get("content-length", "")
    return (headers.get("content-type") == kind and not headers.get("transfer-encoding")
            and len(size) <= 5 and size.isascii() and size.isdecimal() and 0 < int(size) <= limit)


class LocalPanelRelay:
    """Runs after DedicatedHost has checked the loopback peer and origin."""
    def __init__(self, app, gateway):
        self.app, self.gateway = app, gateway

    async def __call__(self, scope, receive, send):
        if (scope.get("state", {}).get("player_scheme") == "https"
                and scope.get("path", "").startswith("/api/host/")):
            relay = self.gateway.relay
            relay.expire()
            if relay.active or scope["path"] != "/api/host/state":
                self.gateway.measure()
                return await relay.handle(scope, receive, send, "loopback", False, Headers(scope=scope), manager=True)
        return await self.app(scope, receive, send)


class CloudWeb:
    def __init__(self, app, players, host, assets, code, username, password, *, monitor=None, admin_networks=(), relay=False):
        self.players = players
        self.desk = app.state.host_panel
        self.host = host
        self.assets = assets
        self.phone = assets.parent / "phone"
        self.site = assets.parent / "website"
        self.downloads = {}
        if (self.site / "files.json").is_file():
            self.downloads = json.loads((self.site / "files.json").read_text("utf-8"))
        # Cloud deployments use immutable release directories. Never include
        # management HTML, local settings, credentials or arbitrary disk paths.
        build = hashlib.sha256()
        entries = {}
        for name, digest in release_files(assets):
            build.update(name.encode() + b"\0" + digest)
            if name != "index.html" and not (name.startswith("assets/") and not name.endswith(".html")):
                continue
            path = assets / name
            if not path.resolve().is_relative_to(assets.resolve()):
                raise ValueError(name)
            entries[name] = [digest.hex(), path.stat().st_size]
        self.relay = None
        if relay:
            from rmuc_arena.cloud_relay import CloudRelay
            self.relay = CloudRelay(app.state.drive.lobby, build.hexdigest())
            self.relay.dashboard = self.desk
            self.relay.player_url = f"https://{host}:{BROWSER_PORT}/"
            self.desk.panel.add_middleware(LocalPanelRelay, gateway=self)
        self.release = JSONResponse({"build": build.hexdigest(), "files": entries}, headers=NO_STORE)
        self.home = None
        if "index.html" in entries:
            html = (assets / "index.html").read_text("utf-8")
            marker = '<script type="module"'
            if marker in html and "</head>" in html:
                html = html.replace(marker, '<template id="game-resources">' + marker, 1).replace(
                    "</head>", '</template><script defer src="/cloud-start.js"></script></head>', 1)
            self.home = HTMLResponse(html, headers=NO_STORE)
        self.code = code.encode()
        self.username = username.encode()
        self.password = password.encode()
        self.admin_networks = admin_networks
        self.sessions = OrderedDict()
        self.failures = OrderedDict()
        self.tables = {
            "/api/health": JSONResponse(dict(app.state.player_tables["health"], cloud=True), headers=NO_STORE),
            "/api/drive/models": JSONResponse(app.state.player_tables["models"], headers=NO_STORE),
            "/api/custom-models": JSONResponse([], headers=NO_STORE),
        }
        self.monitor = monitor
        self.sampled = None

    def measure(self):
        # Both sockets run on the same event loop. Only take one sample per
        # second across all dashboards, outside the simulation lock.
        now = time.monotonic()
        if self.monitor is None or self.sampled is not None and now - self.sampled < 1:
            return
        try:
            memory = self.monitor.virtual_memory()
            cpu = self.monitor.cpu_percent(interval=None)
            self.desk.usage = dict(cpu=cpu if self.sampled is not None else None,
                                   used=memory.total-memory.available, total=memory.total)
            self.sampled = now
        except (OSError, self.monitor.Error):
            self.sampled = self.desk.usage = None

    async def installed(self, scope, receive, send):
        if scope["type"] == "lifespan":
            return await self.players(scope, receive, send)
        return await self.route(scope, receive, send, False)

    async def browser(self, scope, receive, send):
        return await self.route(scope, receive, send, True)

    async def authenticate(self, scope, receive, cookie, manager):
        now = time.monotonic()
        source = (scope["client"][0], manager)
        attempts = self.failures.setdefault(source, deque())
        self.failures.move_to_end(source)
        if len(self.failures) > 2048:
            self.failures.popitem(last=False)
        while attempts and attempts[0] <= now - 60:
            attempts.popleft()
        if len(attempts) >= 8:
            return login(True, cloud=True, manager=manager, status=429, message="尝试次数过多，请稍后再试")
        attempts.append(now)
        body = await Request(scope, receive).body()
        fields = parse_qs(body.decode("utf-8", "replace"), keep_blank_values=True)
        expected = {"username": self.username, "password": self.password} if manager else {"code": self.code}
        valid = fields.keys() == expected.keys()
        for key, value in expected.items():
            inputs = fields.get(key, [])
            valid &= len(inputs) == 1 and secrets.compare_digest(inputs[0].encode(), value)
        if not valid:
            return login(True, cloud=True, manager=manager)
        self.failures.pop(source, None)
        while self.sessions and (next(iter(self.sessions.values())) <= now or len(self.sessions) >= 1024):
            self.sessions.popitem(last=False)
        token = secrets.token_urlsafe(32)
        self.sessions[cookie, token] = now + SESSION_SECONDS
        result = RedirectResponse("/host" if manager else "/", status_code=303, headers=NO_STORE)
        result.set_cookie(cookie, token, httponly=True, secure=True, samesite="strict")
        return result

    async def route(self, scope, receive, send, browser):
        connection = HTTPConnection(scope)
        headers = connection.headers
        path = scope["path"]
        ws = scope["type"] == "websocket"
        port = BROWSER_PORT if browser else PANEL_PORT
        authority = f"{self.host}:{port}"
        get = not ws and scope["method"] == "GET"
        post = not ws and scope["method"] == "POST"
        manager = path in ("/host", "/assets/referee.html") or path.startswith("/api/host/")
        cookie = "__Host-artinx-desk" if manager else f"__Host-artinx-{port}"
        key = cookie, connection.cookies.get(cookie, "")

        async def deny(status=403):
            if ws:
                return await send({"type": "websocket.close", "code": 1008})
            return await JSONResponse({"detail": "请重新登录" if status == 401 else "无权访问此入口"},
                                      status_code=status, headers=NO_STORE)(scope, receive, send)

        site = browser and not ws and scope["method"] in ("GET", "HEAD") and (
            path == "/soul" or path.startswith("/soul/"))
        if (tuple(scope["server"][:2]) != (self.host, port) or scope["scheme"] != ("wss" if ws else "https")
                or headers.get("host") != authority or not scope.get("client")
                or not get and not site and headers.get("origin") != f"https://{authority}"):
            return await deny()
        if site:
            if path == "/soul":
                return await RedirectResponse("/soul/")(scope, receive, send)
            name = path[len("/soul/"):] or "index.html"
            download = name.startswith("download/")
            if download:
                name = name[len("download/"):]
                digest = self.downloads.get(name)
                if not digest or "/" in name or "\\" in name:
                    return await deny(404)
                file = Path("/opt/artinx/downloads") / (digest[:14] + "-" + name)
            else:
                if name not in {"index.html", "site.js", "site.css", "favicon.svg", "2734.webp",
                                "2735.webp", "2774.webp", "game0.png", "game1.png", "game2.png",
                                "license.txt", "notices.txt", "files.json"}:
                    return await deny(404)
                file = self.site / name
            if not file.is_file() or file.is_symlink():
                return await deny(404)
            policy = {"X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
                      "Content-Security-Policy": "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
                      "Cache-Control": "no-cache"}
            return await FileResponse(file, headers=policy, filename=name if download else None)(scope, receive, send)
        if browser and get and path == "/api/room/desktop/release.json":
            return await FileResponse(Path(__file__).with_name("desktop-release.json"),
                                      headers=NO_STORE)(scope, receive, send)
        if browser and get and path == "/api/room/android/release.json":
            return await FileResponse(Path(__file__).with_name("android-release.json"),
                                      headers=NO_STORE)(scope, receive, send)
        if manager:
            if not browser:
                return await deny()
            if self.admin_networks:
                from ipaddress import IPv4Address
                if not any(IPv4Address(scope["client"][0]) in net for net in self.admin_networks):
                    return await deny()
        if not browser and get and path == "/api/lan/room":
            if self.relay:
                return await self.relay.handle(scope, receive, send, "", False, headers)
            # mTLS only. This is the public headcount, never a login or a seat.
            return await self.players(scope, receive, send)
        if post and path in ("/api/host/login", "/api/room/access"):
            if not valid_body(headers, "application/x-www-form-urlencoded", 2048):
                return await deny()
            result = await self.authenticate(scope, receive, cookie, manager)
            return await result(scope, receive, send)

        def active(session):
            return self.sessions.get(session, 0) > time.monotonic()

        if browser and get and path.startswith("/phone/assets/"):
            if not active(key) and not active(("__Host-artinx-desk", connection.cookies.get("__Host-artinx-desk", ""))):
                return await deny(401)
            name = path[len("/phone/assets/"):]
            if "/" in name or "\\" in name or ":" in name or not name.endswith((".js", ".css", ".bin")):
                return await deny()
            file = self.phone / "assets" / name
            if not file.is_file() or file.is_symlink():
                return await deny(404)
            return await FileResponse(file, headers={"Cache-Control": "private, max-age=86400"})(scope, receive, send)
        if browser and get and (path == "/favicon.svg" or path.startswith("/assets/") and not manager):
            if not active(key) and not active(("__Host-artinx-desk", connection.cookies.get("__Host-artinx-desk", ""))):
                return await deny(401)
            if ".." in path.split("/") or "\\" in path or "-custom." in path or path.endswith(".html"):
                return await deny()
            return await self.desk.panel(scope, receive, send)
        if not active(key):
            if browser and get and path in ("/", "/host", "/assets/referee.html"):
                return await login(cloud=True, manager=manager)(scope, receive, send)
            return await deny(401 if browser else 403)
        if post and path in ("/api/room/logout", "/api/host/logout"):
            self.sessions.pop(key, None)
            result = JSONResponse({"ok": True}, headers=NO_STORE)
            result.delete_cookie(cookie, secure=True, httponly=True, samesite="strict")
            return await result(scope, receive, send)

        if browser and get and path in ("/", "/host", "/assets/referee.html"):
            from rmuc_arena.cloud_relay import mobile
            entry = self.phone / ("assets/referee.html" if manager else "index.html")
            if mobile(headers) and entry.is_file():
                return await FileResponse(entry, headers=NO_STORE)(scope, receive, send)

        async def authenticated_send(message):
            if message["type"] == "websocket.send" and not active(key):
                await send({"type": "websocket.close", "code": 1008})
                raise WebSocketDisconnect(1008)
            await send(message)

        async def authenticated_receive():
            message = await receive()
            if message["type"] == "websocket.receive" and not active(key):
                return {"type": "websocket.disconnect", "code": 1008}
            return message

        if manager:
            if get and path in ("/host", "/assets/referee.html"):
                return await FileResponse(self.assets / "assets/referee.html", headers=NO_STORE)(scope, receive, send)
            if get and path == "/api/host/state":
                self.measure()
            elif not (ws and path == "/api/host/watch" or post and path in HOST_POST
                      and valid_body(headers, "application/json", 8192)):
                return await deny()
            if self.relay:
                self.relay.expire()
            if self.relay and (path != "/api/host/state" or self.relay.active):
                return await self.relay.handle(scope, authenticated_receive, authenticated_send,
                                               key[1], browser, headers, manager=True)
            scope.setdefault("state", {}).update(cloud_browser=True, host_session=key[1])
            return await self.desk.panel(scope, authenticated_receive, authenticated_send)
        if browser and get and path == "/api/room/release":
            return await self.release(scope, receive, send)
        if browser and get:
            if path in ("/cloud-start.js", "/cloud-cache.js"):
                return await FileResponse(Path(__file__).with_name(path[1:]), media_type="text/javascript",
                                          headers=NO_STORE)(scope, receive, send)
            if path == "/":
                return await self.home(scope, receive, send)
            if path in self.tables:
                return await self.tables[path](scope, receive, send)
        if self.relay and not (get and path == "/api/lan/client"):
            return await self.relay.handle(scope, authenticated_receive, authenticated_send,
                                           key[1], browser, headers)
        scope.setdefault("state", {})["cloud_session"] = key[1]
        if post and path == "/api/lan/ruling" and valid_body(headers, "application/json", 8192):
            return await self.desk.panel(scope, authenticated_receive, authenticated_send)
        return await self.players(scope, authenticated_receive, authenticated_send)
