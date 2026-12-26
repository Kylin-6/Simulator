"""The private launcher must not expand the destinations of ordinary LAN clients."""
import asyncio
from pathlib import Path
import ssl
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

from fastapi import HTTPException
from scripts.package_cloud import archives
from scripts.play_client import JoinRoom, cloud_destination, create_player, destination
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

    def test_distribute_exactly_one_invitation(self):
        game = self.root / "ARTINX-Soul"
        game.mkdir()
        (game / "Play-Cloud.cmd").touch()
        clients = {f"Player-{i:02}": bytes([i]) for i in range(1, 13)}
        archives(game, clients)
        with ZipFile(self.root / "ARTINX-Soul-Cloud.zip") as archive:
            self.assertEqual(archive.namelist(), ["ARTINX-Soul/Play-Cloud.cmd"])
        for name, expected in clients.items():
            with ZipFile(self.root / "Players" / (name + ".zip")) as archive:
                self.assertEqual(archive.namelist(), ["ARTINX-Soul/Play-Cloud.cmd", "ARTINX-Soul/room.artinx"])
                self.assertEqual(archive.read("ARTINX-Soul/room.artinx"), expected)

    def test_base_game_refuses_private_files(self):
        game = self.root / "ARTINX-Soul"
        game.mkdir()
        (game / "room.artinx").touch()
        with self.assertRaises(ValueError):
            archives(game, {})
