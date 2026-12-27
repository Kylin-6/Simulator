"""The private launcher must not expand the destinations of ordinary LAN clients."""
import asyncio
from pathlib import Path
import ssl
import tempfile
import unittest
from unittest.mock import AsyncMock, patch
from zipfile import ZipFile

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from scripts.package_cloud import archive, read_invitation
from scripts.play_client import JoinRoom, cloud_destination, create_player, destination, register_player
from scripts.play_cloud import credentials


class CloudClientTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.url = "https://127.0.0.1:1234/"

    def test_separate_origin_policy(self):
        self.assertEqual(cloud_destination(self.url), self.url[:-1])
        for invalid in ("http://127.0.0.1:1234/", self.url + "api/host/start",
                        self.url + "?code=x", "https://user@127.0.0.1:1234/",
                        "https://127.0.0.1:0/", "https://localhost:1234/"):
            with self.subTest(url=invalid), self.assertRaises(ValueError):
                cloud_destination(invalid)
        with self.assertRaises(ValueError):
            destination("https://8.8.8.8:1234/")

    def test_local_cloud_is_optional_and_only_accepts_the_packaged_room(self):
        app = FastAPI()
        register_player(app, self.root)
        origin = "http://127.0.0.1:57123"
        status, join = "/api/local/cloud", "/api/local/cloud/connect"
        with TestClient(app, base_url=origin, client=("127.0.0.1", 50000)) as client:
            with patch("scripts.play_client.installed_cloud", return_value=None):
                self.assertFalse(client.get(status).json()["enabled"])
                self.assertEqual(client.post(join, headers={"origin": origin}, json={}).status_code, 409)
            with patch("scripts.play_client.installed_cloud", return_value=(self.url, None)):
                self.assertEqual(client.get(status, headers={"sec-fetch-site": "cross-site"}).status_code, 403)
                self.assertEqual(client.post(join, json={}).status_code, 403)
                self.assertEqual(client.post(join, headers={"origin": origin}, json={"url": self.url}).status_code, 422)
                for body in ({}, {"code": ""}):
                    self.assertEqual(client.post(join, headers={"origin": origin}, json=body).status_code, 403)
                with patch("scripts.play_client.create_player") as player:
                    check = AsyncMock(side_effect=HTTPException(403, "denied"))
                    player.return_value.state.join = check
                    self.assertEqual(client.post(join, headers={"origin": origin}, json={"code": "Test"}).status_code, 403)
                    self.assertEqual(check.await_args.args[0], JoinRoom(url=self.url, code="Test"))

    def test_cloud_cannot_switch_origin_or_disable_verification(self):
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        with patch("scripts.play_client.register_local"), patch("httpx.AsyncClient") as client:
            app = create_player(self.root, build="offline", context=ctx, cloud_endpoint=self.url)
            with self.assertRaises(HTTPException) as caught:
                asyncio.run(app.state.join(JoinRoom(url="https://127.0.0.1:1235/")))
            self.assertEqual(caught.exception.status_code, 403)
            client.assert_not_called()
            ctx.check_hostname = False
            for context in (None, ctx):
                with self.assertRaises(ValueError):
                    create_player(self.root, build="offline", context=context, cloud_endpoint=self.url)

    def test_missing_or_invalid_invitation(self):
        path = self.root / "room.artinx"
        for data in (None, b"", b"ARTINX-ROOM-1 \n", b"ARTINX-ROOM-1 " + b"x" * 65):
            if data is not None:
                path.write_bytes(data)
            with self.assertRaises(ValueError):
                credentials(self.root / "server.crt", path)

    def test_one_team_archive_with_identical_copies(self):
        game = self.root / "ARTINX-Soul"
        game.mkdir()
        (game / "Play-Cloud.cmd").touch()
        invitation = b"shared offline test"
        archive(game, invitation)
        self.assertEqual({p.name for p in self.root.iterdir()}, {"ARTINX-Soul", "ARTINX-Soul-Cloud.zip"})
        with ZipFile(self.root / "ARTINX-Soul-Cloud.zip") as package:
            self.assertEqual(package.namelist(), ["ARTINX-Soul/Play-Cloud.cmd", "ARTINX-Soul/room.artinx"])
            self.assertEqual(package.read("ARTINX-Soul/room.artinx"), invitation)
            for dest in ("team-a", "team-b"):
                package.extractall(self.root / dest)
                for name in package.namelist():
                    self.assertEqual((self.root / dest / name).read_bytes(), (self.root / name).read_bytes())

    def test_no_extra_invitation_in_assets(self):
        game = self.root / "ARTINX-Soul"
        game.mkdir()
        (game / "other.artinx").touch()
        with self.assertRaises(ValueError):
            archive(game, b"shared offline test")

    def test_invalid_team_credential(self):
        path = self.root / "room.artinx"
        path.write_bytes(b"ARTINX-ROOM-1 test\nextra data")
        with self.assertRaises(ValueError):
            read_invitation(path, self.root / "server.crt")
