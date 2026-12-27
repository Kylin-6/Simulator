"""Run the desktop and the gateway on distinct apps with a loopback WebSocket."""
import asyncio
import json
from pathlib import Path
import socket
import tempfile
import time
import unittest
from unittest.mock import patch

import httpx
import uvicorn
from websockets.asyncio.client import connect

from rmuc_arena.cloud_relay import ENGINE
from rmuc_arena.desktop_relay import DesktopHost, serve_link
from rmuc_arena.server import create_app
from rmuc_arena.local_hosting import PANEL_PORT
from scripts.cloud_web import CloudWeb, BROWSER_PORT
from starlette.datastructures import Headers


class RelayTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        asyncio.get_running_loop().set_debug(False)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        def app(name):
            work = root / name
            service = create_app("trusted-local", work/"submissions", work/"matches", test_mode=True,
                                 workspace_registry=work/"workspaces.json", lan_host="127.0.0.1",
                                 frontend_dir=work, clients_only=True, self_service=True, relay_worker=True,
                                 relay_only=name=="cloud")
            self.addCleanup(service.state.arena.shutdown)
            self.addCleanup(service.state.drive.shutdown)
            return service
        self.cloud, self.desktop = await asyncio.to_thread(lambda:(app("cloud"),app("desktop")))
        web = CloudWeb(self.cloud, self.cloud, "127.0.0.1", root, "test", "admin", "desk", relay=True)
        self.relay = web.relay
        async def gateway(scope, receive, send):
            # The test socket is loopback only. Supply the same verified TLS
            # origin and private session boundary as the production listeners.
            headers = Headers(scope=scope)
            session = headers.get("test-user", "desktop")
            installed = session == "desktop"
            port = PANEL_PORT if installed else BROWSER_PORT
            cookie = f"__Host-artinx-{port}"
            web.sessions[cookie,session] = time.monotonic()+60
            host = f"127.0.0.1:{port}".encode()
            scope.update(server=("127.0.0.1",port),scheme="wss" if scope["type"]=="websocket" else "https")
            scope["headers"] = [(k,v) for k,v in scope["headers"] if k not in (b"host",b"origin",b"cookie")]
            scope["headers"].extend([(b"host",host),(b"origin",b"https://"+host),
                                     (b"cookie",f"{cookie}={session}".encode())])
            await (web.installed if installed else web.browser)(scope, receive, send)
        listener = socket.socket()
        listener.bind(("127.0.0.1",0))
        listener.listen()
        self.origin = "127.0.0.1:"+str(listener.getsockname()[1])
        self.server = uvicorn.Server(uvicorn.Config(gateway, lifespan="off", log_level="error",
                                     ws_max_size=16*1024*1024, interface="asgi3"))
        self.serving = asyncio.create_task(self.server.serve(sockets=[listener]))
        while not self.server.started:
            await asyncio.sleep(.01)
        self.client = httpx.AsyncClient(base_url="http://"+self.origin,trust_env=False,timeout=15)
        self.task = None

    async def asyncTearDown(self):
        await self.client.aclose()
        if self.task:
            await self.socket.close()
            await asyncio.gather(self.task,return_exceptions=True)
        self.server.should_exit = True
        await self.serving

    async def attach(self, shared, token=""):
        self.socket = await connect("ws://"+self.origin+ENGINE,proxy=None)
        await self.socket.send(json.dumps(dict(build=self.relay.build,shared=shared,token=token)))
        _,kind,self.token = json.loads(await self.socket.recv())
        self.assertEqual(kind,"ready")
        self.task = asyncio.create_task(serve_link(self.desktop,self.socket,asyncio.Event()))

    async def post(self, user, path, status=200, **data):
        headers = {"test-user":user,"user-agent":"Android" if user=="phone" else "test"}
        r = await self.client.post("/api/"+path,json=data,headers=headers)
        self.assertEqual(r.status_code,status,r.text[:300])
        return r.json()

    async def test_phone_game(self):
        desk = dict(role="observer",create=True,room_number=0,name="主持")
        await self.post("phone","lan/desk",409,**desk)
        await self.attach(True)
        await self.post("web","lan/desk",403,**desk)
        with patch.object(self.cloud.state.drive,"start",side_effect=AssertionError):
            room = await self.post("phone","lan/desk",**desk)
            self.assertTrue(room["creation"]["owner"])
            self.assertTrue((await self.post("desktop","lan/state"))["creation"]["assigned"])
            seat = await self.post("web","lan/join",team="red",slot=4,model=305,name="队员",room_number=1)
            key = seat["player_id"]
            await self.post("web","lan/ready",player_id=key,ready=True)
            await self.post("web","lan/start",409,player_id=key)
            await self.post("phone","lan/desk",role="start",room_number=1)
            state = await self.post("web","lan/state",player_id=key)
            match = state["match"]["match_id"]
            self.assertFalse(self.cloud.state.drive.busy)
            self.assertTrue(self.desktop.state.drive.busy)
            async with connect("ws://"+self.origin+"/api/drive/ws",proxy=None,
                               additional_headers={"test-user":"web"},max_size=2**23) as ws:
                await ws.send(json.dumps(dict(match_id=match,player_id=key,compact=True)))
                self.assertEqual(json.loads(await asyncio.wait_for(ws.recv(),8))["type"],"static")
                await self.post("web","drive/control",command="ready",sequence=1,match_id=match,player_id=key)
                async with asyncio.timeout(50):
                    while self.desktop.state.drive.frame["tick"]<2:
                        self.assertIsNone(self.desktop.state.drive.error)
                        await asyncio.sleep(.05)
                self.assertTrue(await asyncio.wait_for(ws.recv(),5))
                self.assertEqual(self.cloud.state.drive.frame["tick"],0)
                await self.post("web","drive/control",command="stop",sequence=2,match_id=match,player_id=key)
            async with asyncio.timeout(12):
                while self.desktop.state.drive.busy:
                    await asyncio.sleep(.1)
            self.assertTrue((await self.post("phone","lan/state"))["creation"]["free"])
            await self.post("phone","lan/desk",409,**desk)

    async def test_private_desktop_and_reconnect(self):
        await self.attach(False)
        fields = dict(team="red",slot=4,model=305,name="房主",create=True)
        await self.post("phone","lan/join",409,**fields)
        key = (await self.post("desktop","lan/join",**fields))["player_id"]
        await self.socket.close()
        await asyncio.gather(self.task,return_exceptions=True)
        await self.post("phone","lan/state",503)
        await self.attach(False,self.token)
        self.assertTrue((await self.post("desktop","lan/state",player_id=key))["creation"]["owner"])
        await self.post("web","submissions",403)
        await self.post("desktop","lan/leave",player_id=key)
        await self.socket.close()
        await asyncio.gather(self.task,return_exceptions=True)
        await self.attach(True)
        second = await self.post("phone","lan/join",**fields)
        self.assertEqual(second["creation"]["number"],2)
        await self.post("web","lan/join",409,room_number=1,team="blue",slot=4,model=305,name="队员")
        await self.socket.close()
        await asyncio.gather(self.task,return_exceptions=True)
        self.relay.active.lost = time.monotonic()-31
        self.assertTrue((await self.post("web","lan/state"))["creation"]["free"])

    async def test_opt_in_and_version(self):
        async with connect("ws://"+self.origin+ENGINE,proxy=None) as sock:
            await sock.send(json.dumps(dict(build="older",shared=True,token="")))
            await asyncio.wait_for(sock.wait_closed(),5)
            self.assertEqual(sock.close_code,1008)
        def connector(url, **kwargs):
            return connect(url,proxy=None)
        worker = DesktopHost(None,self.relay.build,"http://"+self.origin,None,connector)
        self.client.cookies.set("test","local")
        with patch("rmuc_arena.desktop_relay.create_worker",return_value=self.desktop):
            try:
                await worker.enable(self.client,True)
                self.assertTrue((await self.post("phone","lan/state"))["creation"]["available"])
                await worker.stop()
                async with asyncio.timeout(4):
                    while (await self.post("phone","lan/state"))["creation"]["available"]:
                        await asyncio.sleep(.05)
            finally:
                await worker.stop(force=True)

