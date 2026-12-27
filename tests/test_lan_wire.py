import json
from pathlib import Path
import tempfile
import unittest
from rmuc_arena.lan import Lobby
from rmuc_arena.lan_assets import fingerprint
from rmuc_arena.lan_wire import packed_delta
from scripts.play_client import destination


class WireTests(unittest.TestCase):
    def test_private_referee_entry_is_independent_of_installed_player(self):
        with tempfile.TemporaryDirectory() as tmp:
            dist = Path(tmp)
            assets = dist / "assets"
            assets.mkdir()
            (dist / "index.html").write_text("game.js")
            (assets / "game.js").write_text("game")
            before = fingerprint(dist)
            (assets / "referee.html").write_text("ref.js")
            (assets / "ref.js").write_text("private panel")
            self.assertEqual(fingerprint(dist), before)
            (assets / "game.js").write_text("updated")
            self.assertNotEqual(fingerprint(dist), before)

    def test_origin(self):
        for value in ("http://127.0.0.1:1234", "https://10.1.2.3", "http://192.168.0.1:62717"):
            self.assertEqual(destination(value+"/"), value)
        for value in ("http://8.8.8.8/", "https://x@10.1.2.3/", "https://10.1.2.3/api/host/start",
                      "ws://10.1.2.3/", "http://192.168.0.1:0/", "http://localhost/"):
            with self.assertRaises(ValueError):
                destination(value)

    def test_different_occupants_and_reconnect(self):
        lobby = Lobby(None)
        metadata = {}
        def view(revision, tick, side, choice, since, baseline):
            state = dict(metadata=metadata, match_id="one", revision=revision, busy=True,
                         prematch={"selection": choice}, radar_side=side,
                         frame=dict(tick=tick, robots=[dict(id="red-1", x=1.0+revision)],
                                    radar={side: {"private": side}}, events=[]),
                         input_ack={"sequence":choice,"tick":tick}, events=[])
            return json.loads(lobby.encode_live(state,since,baseline,packed=True))
        for side in ("red","blue"):
            self.assertEqual(set(view(1,0,side,1,-1,None)["state"]["frame"]["radar"]),{side})
        for choice in (2,3):
            packet = view(2,0,"red",choice,0,1)
            self.assertEqual(packet["input_ack"]["sequence"],choice)
            self.assertEqual(packet["state"]["prematch"]["selection"],choice)
            self.assertEqual(packet["state"]["base_revision"],1)
            self.assertNotIn("blue",json.dumps(packet))
        self.assertNotIn("base_revision",view(3,1,"red",5,-1,None)["state"])
        self.assertNotIn("base_revision",view(4,11,"red",6,1,3)["state"])

    def test_tree_and_exact_replacement(self):
        base={"robots":[dict(id="red-1",hp=200, x=1.,quaternion=[1.,0.,0.,0.])],
              "tick":39,"teams":{"blue":{"resources":1}}}
        now={"robots":[dict(id="red-1",hp=190, x=1.125,quaternion=[1.,0.,.125,0.])],
             "tick":40,"teams":{"blue":{"resources":0}}}
        patch,trees=packed_delta(base,now)
        self.assertEqual(patch,dict(tick=40,teams=now["teams"]))
        self.assertEqual(trees["robots"][1:],[190])
        self.assertEqual(base["robots"][0]["x"],1)
        now["robots"][0]["id"]="blue-1"
        self.assertIsNone(packed_delta(base,now))
