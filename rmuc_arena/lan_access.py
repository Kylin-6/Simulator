"""TLS-only room admission. Installed on the player listener, never grants a seat."""
import secrets
from urllib.parse import parse_qs

from starlette.requests import HTTPConnection, Request
from starlette.responses import HTMLResponse, JSONResponse, RedirectResponse


def login(failed=False, *, cloud=False, manager=False, direct=False, message="", status=None):
    title = "云房间管理" if manager else "云房间" if cloud else "加入训练房间"
    notice = '<small style="margin-bottom:22px;color:#afff00">私人房间，需要密码</small>' if cloud and not manager else ""
    action = "/api/host/login" if manager else "/api/room/access"
    label = "密码" if manager else "房间密码" if cloud else "房间口令"
    account = ('<label>账号<input name="username" autocomplete="username" maxlength="64" '
               'autocapitalize="off" spellcheck="false" required autofocus></label>') if manager else ""
    link = ('<a href="/">返回玩家入口</a>' if manager else '<a href="/host">主持与裁判登录</a>') if cloud and not direct else ""
    error = message or ("账号或密码不正确" if manager else label+"不正确") if failed else ""
    return HTMLResponse("""<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ARTINX-Soul · """ + title + """</title>
<style>
body{margin:0;min-height:100dvh;background:radial-gradient(ellipse at 30% 0%,#402580,#0f091f 65%);
display:grid;place-items:center;color:white;font:16px Roboto,"Source Han Sans SC","Microsoft YaHei",sans-serif}
form{background:#19132b;border:1px solid #c2abff42;border-top:3px solid #784cf6;padding:clamp(22px,5vw,40px);width:min(365px, 78vw);box-shadow:0 24px 90px #05010e66}
small{display:flex;align-items:center;gap:14px;color:#c9bfe0;letter-spacing:2px;font-size:12px}h1{font-size:27px;margin:26px 0}p{color:#ffb5ae}
label{display:block;margin-top:8px;color:#e3dbfc}a{display:block;text-align:center;color:#e3dbfc;font-size:14px;margin-top:12px;text-underline-offset:4px}
input,button{box-sizing:border-box;width:100%;margin:12px 0;padding:14px 16px;font:inherit;color:white}
input{border:1px solid #c2abff66;background:#0f091f}button{cursor:pointer;background:linear-gradient(110deg,#6441db,#4f2baa);
border:0;border-left:4px solid #afff00;clip-path:polygon(0 0,100% 0,100% calc(100% - 15px),calc(100% - 15px) 100%,0 100%)}
:focus-visible{outline:2px solid #afff00;outline-offset:2px}button:focus-visible{clip-path:none}button:hover{background:#784cf6}
</style>""" + f'<form method="post" action="{action}"><small>'
                        '<svg width="35" viewBox="0 0 60 54" aria-hidden="true">'
                        '<path fill="white" d="M0 53 26 1h8l26 52H47L30 18 13 53Z"/>'
                        '<path fill="#afff00" d="M22 43l5-10h13l-5 10Z"/></svg>ARTINX-SOUL　/　RMUC 2027</small>'
                        f'<h1>{title}</h1>{notice}{account}<label>{label}<input type="password" maxlength="64" required ' +
                        ('name="password" autocomplete="current-password"' if manager else 'name="code" autocomplete="off" autofocus') +
                        '></label>' + (f'<p role="alert">{error}</p>' if error else '') +
                        '<button>' + ('登录管理页' if manager else '进入联机大厅') + f'</button>{link}</form></html>',
                        status_code=status or (403 if failed else 200),
                        headers={"Cache-Control": "no-store", "X-Frame-Options": "DENY",
                                 "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; "
                                                            "form-action 'self'; frame-ancestors 'none'"})


class RoomAccess:
    def __init__(self, app, host, code):
        self.app = app
        self.host = host
        self.code = code.encode()
        self.ticket = secrets.token_urlsafe(32).encode()

    async def __call__(self, scope, receive, send):
        if scope["type"] not in ("http", "websocket"):
            return await self.app(scope, receive, send)
        conn = HTTPConnection(scope)
        headers = conn.headers
        ws = scope["type"] == "websocket"
        port = scope["server"][1]
        authority = self.host if port == 443 else f"{self.host}:{port}"
        cookie = f"__Host-artinx-{port}"
        change = ws or scope["method"] != "GET"
        if (scope["scheme"] in ("https", "wss") and headers.get("host") == authority and
                (not change or headers.get("origin") == f"https://{authority}")):
            if secrets.compare_digest(conn.cookies.get(cookie, "").encode(), self.ticket):
                return await self.app(scope, receive, send)
            if not ws:
                if scope["method"] == "GET" and scope["path"] == "/":
                    return await login()(scope, receive, send)
                size = headers.get("content-length", "")
                if (scope["method"] == "POST" and scope["path"] == "/api/room/access"
                        and headers.get("content-type") == "application/x-www-form-urlencoded"
                        and not headers.get("transfer-encoding") and len(size) <= 3
                        and size.isascii() and size.isdecimal() and 0 < int(size) <= 256):
                    body = await Request(scope, receive).body()
                    fields = parse_qs(body.decode("utf-8", "replace"))
                    codes = fields.get("code", [])
                    if len(codes) == 1 and secrets.compare_digest(codes[0].strip().encode(), self.code):
                        response = RedirectResponse("/", status_code=303, headers={"Cache-Control": "no-store"})
                        response.set_cookie(cookie, self.ticket.decode(), secure=True, httponly=True, samesite="strict")
                        return await response(scope, receive, send)
                    return await login(True)(scope, receive, send)
        if ws:
            return await send({"type": "websocket.close", "code": 1008})
        await JSONResponse({"detail": "请通过本房间的安全入口加入"}, status_code=403)(scope, receive, send)
