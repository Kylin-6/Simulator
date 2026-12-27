"""Run the cloud admission boundary in memory, without a listener or real secrets."""
from pathlib import Path
from ipaddress import IPv4Network
from types import SimpleNamespace
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from scripts import cloud_room
from scripts.cloud_web import CloudWeb, BROWSER_PORT


class CloudTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.host = "192.168.50.3"
        self.origin = f"https://{self.host}:{cloud_room.PANEL_PORT}"

    @patch("rmuc_arena.lan_host.addresses", return_value=[])
    def test_self_service_queue(self, _):
        from concurrent.futures import ThreadPoolExecutor
        app = cloud_room.create_app("trusted-local", self.root / "submissions", self.root / "cup-data",
                                    test_mode=True, workspace_registry=self.root / "workspaces.json",
                                    lan_host=self.host, dedicated_host=True, self_service=True,
                                    frontend_dir=self.root, clients_only=True)
        self.addCleanup(app.state.arena.shutdown)
        self.addCleanup(app.state.drive.shutdown)
        players, _ = cloud_room.listeners(app, self.host)
        gateway = CloudWeb(app, players, self.host, self.root, "test", "admin", "desk")
        def client(installed):
            url = self.origin if installed else f"https://{self.host}:{BROWSER_PORT}"
            c = TestClient(gateway.installed if installed else gateway.browser, base_url=url,
                           client=("192.168.50.7", 5010), headers={"origin":url}, follow_redirects=False)
            self.assertEqual(c.post("/api/room/access", data={"code":"test"}).status_code, 303)
            return c
        def api(c, path, status=200, **fields):
            response = c.post("/api/lan/"+path, json=fields)
            self.assertEqual(response.status_code, status, response.text)
            return response.json()
        def create(c):
            return api(c, "join", create=True, team="red", slot=4, model=305, name="房主")
        a,b,c = client(True),client(False),client(False)
        with ThreadPoolExecutor(2) as pool:
            one,two = pool.map(create, (a,b))
        if not one.get("player_id"):
            a,b,one,two = b,a,two,one
        host = one["player_id"]
        self.assertTrue(one["players"][0]["host"])
        self.assertEqual(two["creation"]["position"], 1)
        self.assertEqual(api(c,"state",queue=True)["creation"]["position"], 2)
        self.assertEqual(api(c,"state",queue=False)["creation"]["position"], 0)
        guest = api(c,"join",team="blue",slot=4,model=305,name="队员",room_number=1)["player_id"]
        api(c,"start",409,player_id=guest)
        api(a,"leave",player_id=host)
        self.assertTrue(api(c,"state",player_id=guest)["players"][0]["host"])
        api(c,"leave",player_id=guest)
        self.assertEqual(create(a)["creation"]["position"],2)
        self.assertTrue(api(b,"state")["creation"]["seconds"])
        app.state.drive.lobby.deadline -= 46
        self.assertEqual(api(a,"state")["creation"]["position"],1)
        key = create(a)["player_id"]
        api(b,"join",409,team="blue",slot=4,model=305,name="队员",room_number=1)
        api(a,"ready",player_id=key,ready=True)
        self.assertTrue(api(a,"start",player_id=key)["busy"])
        watching = api(b,"state",queue=True)
        self.assertTrue(watching["watch_match"])
        self.assertEqual(watching["creation"]["position"],1)
        app.state.drive.lobby.waiting.update({k:0 for k in app.state.drive.lobby.waiting})
        self.assertEqual(api(c,"state")["creation"]["count"],0)

    @patch("rmuc_arena.lan_host.addresses", return_value=[])
    def test_desk_creator(self, _):
        app = cloud_room.create_app("trusted-local", self.root / "submissions", self.root / "cup-data",
                                    test_mode=True, workspace_registry=self.root / "workspaces.json",
                                    lan_host=self.host, dedicated_host=True, self_service=True,
                                    frontend_dir=self.root, clients_only=True)
        self.addCleanup(app.state.arena.shutdown)
        self.addCleanup(app.state.drive.shutdown)
        players, _ = cloud_room.listeners(app, self.host)
        gateway = CloudWeb(app, players, self.host, self.root, "test", "admin", "desk")
        def client(installed=False):
            url = self.origin if installed else f"https://{self.host}:{BROWSER_PORT}"
            c = TestClient(gateway.installed if installed else gateway.browser, base_url=url,
                           client=("192.168.50.7", 5010), headers={"origin":url}, follow_redirects=False)
            self.assertEqual(c.post("/api/room/access", data={"code":"test"}).status_code, 303)
            return c
        def api(c, path="state", status=200, **fields):
            r = c.post("/api/lan/"+path, json=fields)
            self.assertEqual(r.status_code,status,r.text)
            return r.json()
        owner, other, player = client(), client(), client(True)
        def choose(c,role,status=200,number=1,create=False):
            return api(c,"desk",status,role=role,room_number=number,create=create)
        created = choose(owner,"observer",number=0,create=True)
        self.assertEqual(created["players"],[])
        self.assertTrue(created["creation"]["owner"])
        self.assertFalse(api(player)["creation"]["free"])
        self.assertEqual(choose(other,"referee",number=0,create=True)["creation"]["position"],1)
        choose(owner,"start",409)
        choose(other,"referee",409)
        choose(owner,"open")
        choose(other,"referee")
        choose(owner,"referee",409)
        choose(other,"leave")
        for _ in range(3):
            choose(client(),"observer")
        choose(other,"observer",409)
        self.assertEqual(api(owner)["creation"]["watching"],4)
        choose(owner,"referee")
        key = api(player,"join",team="red",slot=4,model=305,name="player",room_number=1)["player_id"]
        self.assertFalse(api(player)["players"][0]["host"])
        api(player,"ready",player_id=key,ready=True)
        api(player,"start",409,player_id=key)
        choose(other,"start",409)
        start = choose(owner,"start")["creation"]
        self.assertNotIn("grant",api(other)["creation"])
        data = dict(grant=start["grant"],match_id=start["live"]["match_id"],sequence=1,command={})
        api(other,"ruling",403,**data)
        api(owner,"ruling",409,**data)
        choose(owner,"observer")
        api(owner,"ruling",403,**data)
        choose(owner,"referee")
        api(owner,"ruling",403,**data)

    def test_invalid_configuration(self):
        for address in ("0.0.0.0", "127.0.0.1", "224.0.0.1", "255.255.255.255", "::1"):
            with self.subTest(address=address), self.assertRaises(ValueError):
                cloud_room.player_ip(address)
        assets = self.root / "frontend/dist"
        assets.mkdir(parents=True)
        for name in ("index.html", "client.html", "host.html"):
            (assets / name).touch()
        (self.root / "room").write_text("  \n")
        with patch.object(cloud_room, "ROOT", self.root), self.assertRaises(ValueError):
            cloud_room.configure(self.host, self.root, self.root)

    @patch("rmuc_arena.lan_host.addresses", return_value=[])
    def test_web_admission_and_monitoring(self, _):
        assets = self.root / "web"
        (assets / "assets").mkdir(parents=True)
        (assets / "index.html").write_text("player home")
        (assets / "assets/referee.html").write_text("host home")
        (assets / "assets/test.js").write_text("test")
        (assets / "assets/test.glb").write_bytes(b"model")
        (assets / "assets/test-custom.glb").write_bytes(b"private")
        app = cloud_room.create_app("trusted-local", self.root / "submissions", self.root / "cup-data",
                                    test_mode=True, workspace_registry=self.root / "workspaces.json",
                                    lan_host=self.host, dedicated_host=True, frontend_dir=assets, clients_only=True)
        self.addCleanup(app.state.arena.shutdown)
        self.addCleanup(app.state.drive.shutdown)
        players, _ = cloud_room.listeners(app, self.host)
        monitor = SimpleNamespace(virtual_memory=lambda: SimpleNamespace(total=4096, available=2048),
                                  cpu_percent=lambda interval: 27.5, Error=RuntimeError)
        web = CloudWeb(app, players, self.host, assets, "Case", "Manager", "Case", monitor=monitor,
                       admin_networks=(IPv4Network("192.168.50.7/32"),))
        origin = f"https://{self.host}:{BROWSER_PORT}"
        def client(ip="192.168.50.7", installed=False):
            url = self.origin if installed else origin
            return TestClient(web.installed if installed else web.browser, base_url=url, client=(ip, 50000),
                              headers={"origin": url}, follow_redirects=False)
        desk, player, team = client(), client("192.168.50.8"), client(installed=True)
        access, login, state = "/api/room/access", "/api/host/login", "/api/host/state"
        phone = assets.parent / "phone"
        (phone / "assets").mkdir(parents=True)
        (phone / "index.html").write_text("mobile player")
        (phone / "assets/test.js").write_text("mobile script")
        self.assertEqual(player.get("/phone/assets/test.js").status_code, 401)
        self.assertIn("房间密码", player.get("/").text)
        notice = player.get("/api/room/desktop/release.json")
        self.assertEqual(notice.status_code, 200)
        self.assertEqual(notice.headers["cache-control"], "no-store")
        self.assertEqual(set(notice.json()), {"product", "version", "signature"})
        self.assertEqual(team.get("/api/room/desktop/release.json").status_code, 403)
        android = player.get("/api/room/android/release.json")
        self.assertEqual(android.status_code, 200)
        self.assertEqual(android.headers["cache-control"], "no-store")
        self.assertEqual(android.json()["package"], "org.artinx.soul")
        self.assertIsInstance(android.json()["versionCode"], int)
        self.assertEqual(set(android.json()), {"package", "versionCode", "versionName"})
        self.assertEqual(team.get("/api/room/android/release.json").status_code, 403)
        site = assets.parent / "website"
        site.mkdir()
        (site / "index.html").write_text("A-SOUL")
        self.assertEqual(player.get("/soul/").text, "A-SOUL")
        self.assertEqual(player.head("/soul/").status_code, 200)
        self.assertEqual(team.get("/soul/").status_code, 403)
        for path in ("/soul/main.cjs", "/soul/download/room.artinx", "/soul/download/server.key"):
            self.assertEqual(player.get(path).status_code, 404)
        self.assertEqual(player.get("/api/room/desktop/windows.exe").status_code, 401)
        for path in ("/api/room/release", "/cloud-start.js", "/cloud-cache.js"):
            self.assertEqual(player.get(path).status_code, 401)
        self.assertIn("账号", desk.get("/host").text)
        self.assertEqual(player.get("/host").status_code, 403)
        for path in (state, "/api/health", "/assets/test.js"):
            self.assertEqual(desk.get(path).status_code, 401)
        self.assertEqual(team.get("/api/lan/room").status_code, 200)
        self.assertEqual(team.post("/api/lan/state", json={}).status_code, 403)
        self.assertEqual(team.get("/host").status_code, 403)
        for c in (player, team):
            for code in ("", "case", "Case ", "00001234"):
                self.assertEqual(c.post(access, data={"code": code}).status_code, 403)
            self.assertEqual(c.post(access, data={"code": "Case"}).status_code, 303)
            self.assertEqual(c.post("/api/lan/state", json={}).status_code, 200)
            self.assertEqual(c.get(state).status_code, 403)
            self.assertEqual(c.get("/api/replays").status_code, 403)
            self.assertEqual(c.post("/api/lan/start", json={}).status_code, 403)
        self.assertEqual(player.get("/").text, "player home")
        from hashlib import sha256
        from rmuc_arena.lan_assets import fingerprint
        release = player.get("/api/room/release").json()
        self.assertEqual(release["build"], fingerprint(assets))
        self.assertEqual(set(release["files"]), {"index.html", "assets/test.glb"})
        self.assertEqual(release["files"]["assets/test.glb"], [sha256(b"model").hexdigest(), 5])
        self.assertEqual(team.get("/api/room/release").status_code, 403)
        for path in ("/cloud-start.js", "/cloud-cache.js"):
            self.assertEqual(player.get(path).status_code, 200)
        self.assertEqual(team.get("/").status_code, 403)
        self.assertEqual(player.get("/", headers={"sec-ch-ua-mobile": "?1"}).text, "mobile player")
        self.assertEqual(player.get("/", headers={"user-agent": "Android"}).text, "mobile player")
        self.assertEqual(player.get("/phone/assets/test.js").text, "mobile script")
        self.assertEqual(player.get("/phone/assets/referee.html").status_code, 403)
        self.assertTrue(player.get("/api/health").json()["cloud"])
        self.assertEqual(player.get("/api/custom-models").json(), [])
        self.assertEqual(desk.post(access, data={"code": "Case"}).status_code, 303)
        self.assertEqual(desk.get(state).status_code, 401)
        self.assertEqual(desk.post("/api/host/role", json={"role": "referee"}).status_code, 401)
        socket = origin.replace("https:", "wss:") + "/api/host/watch"
        with self.assertRaises(WebSocketDisconnect), desk.websocket_connect(socket):
            self.fail("Player session reached desk stream")
        data = {"username": "Manager", "password": "Case"}
        self.assertEqual(desk.post(login, data=data, headers={"origin":"https://foreign"}).status_code, 403)
        for invalid in ({"password":"Case"}, dict(data, username="manager"), dict(data, password="case")):
            self.assertEqual(desk.post(login, data=invalid).status_code, 403)
        response = desk.post(login, data=data)
        self.assertEqual(response.status_code, 303)
        for flag in ("HttpOnly", "Secure", "SameSite=strict"):
            self.assertIn(flag, response.headers["set-cookie"])
        self.assertEqual(desk.get("/host").text, "host home")
        self.assertIsNone(desk.get(state).json()["usage"]["cpu"])
        web.sampled -= 2
        snapshot = desk.get(state).json()
        self.assertEqual(snapshot["usage"], {"cpu":27.5, "used":2048, "total":4096})
        self.assertEqual(snapshot["url"], origin + "/")
        self.assertEqual(snapshot["total"], 0)
        self.assertEqual(snapshot["watching"], 0)
        self.assertEqual(len(snapshot["seats"]), 10)
        self.assertEqual(desk.post("/api/host/start", json={}).status_code, 409)
        self.assertEqual(desk.post("/api/host/role", json={"role":"observer"}).status_code, 200)
        self.assertEqual(desk.post("/api/host/logout", json={}).status_code, 200)
        self.assertEqual(desk.get(state).status_code, 401)
        self.assertEqual(desk.get("/").text, "player home")
        for _ in range(8):
            self.assertEqual(desk.post(login, data={"password":"invalid"}).status_code, 403)
        self.assertEqual(desk.post(login, data=data).status_code, 429)

    @patch("rmuc_arena.lan_host.addresses", return_value=[])
    def test_split_listeners(self, _):
        app = cloud_room.create_app("trusted-local", self.root / "submissions", self.root / "cup-data",
                                    test_mode=True, workspace_registry=self.root / "workspaces.json",
                                    lan_host=self.host, dedicated_host=True, frontend_dir=self.root,
                                    clients_only=True, room_code="test-only")
        self.addCleanup(app.state.arena.shutdown)
        self.addCleanup(app.state.drive.shutdown)
        players, panel = cloud_room.listeners(app, self.host)
        player = TestClient(players, base_url=self.origin, client=("192.168.50.7", 50000),
                            headers={"origin": self.origin})
        self.assertEqual(player.get("/api/lan/room").status_code, 403)
        path = "/api/room/access"
        self.assertEqual(player.post(path, data={"code": "wrong"}).status_code, 403)
        self.assertEqual(player.post(path, data={"code": "test-only"}, follow_redirects=False).status_code, 303)
        for url in ("/api/lan/room", "/api/lan/client"):
            self.assertEqual(player.get(url).status_code, 200)
        self.assertEqual(player.post("/api/lan/state", json={}).status_code, 200)
        self.assertEqual(player.post("/api/lan/state", json={}, headers={"origin": "http://localhost"}).status_code, 403)
        for url in ("/", "/host.html", "/api/host/state", "/api/health", "/api/replays", "/api/matches"):
            with self.subTest(url=url):
                self.assertEqual(player.get(url).status_code, 403)
        for url in ("/api/host/role", "/api/host/referee", "/api/host/start", "/api/lan/start", "/api/submissions"):
            with self.subTest(url=url):
                self.assertEqual(player.post(url, json={}).status_code, 403)
        with self.assertRaises(WebSocketDisconnect):
            with player.websocket_connect(self.origin.replace("https://", "wss://") + "/api/host/watch"):
                self.fail("Player reached the host stream")

        local = f"http://127.0.0.1:{cloud_room.PANEL_PORT}"
        admin = TestClient(panel, base_url=local, client=("127.0.0.1", 50001), headers={"origin": local})
        self.assertEqual(admin.get("/api/host/state").json()["url"], self.origin + "/")
        self.assertEqual(admin.post("/api/host/role", json={"role": "observer"}).status_code, 200)
        self.assertEqual(admin.post("/api/lan/join", json={}).status_code, 403)
        self.assertEqual(admin.post("/api/drive/input", json={}).status_code, 403)
        self.assertEqual(player.get(local + "/api/host/state").status_code, 403)
