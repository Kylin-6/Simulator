"""Run the cloud admission boundary in memory, without a listener or real secrets."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from scripts import cloud_room


class CloudTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.host = "192.168.50.3"
        self.origin = f"https://{self.host}:{cloud_room.PANEL_PORT}"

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
