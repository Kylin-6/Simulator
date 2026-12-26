"""Local startup retries only a rules mismatch in a source checkout."""
from pathlib import Path
import os
import sys
import tempfile
import unittest
from unittest.mock import patch

from rmuc_arena import engine

with patch.dict(os.environ), patch.object(sys, "path", sys.path.copy()), patch("os.chdir"):
    from scripts import play_local


class PlayerStartupTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.package = self.root / "package.json"
        self.package.touch()
        (self.root / "frontend/dist").mkdir(parents=True)
        (self.root / "frontend/dist/index.html").touch()
        self.binary = self.root / "simulation/target/release" / ("rmuc-sim.exe" if os.name == "nt" else "rmuc-sim")
        self.binary.parent.mkdir(parents=True)
        self.binary.write_bytes(b"old")
        for context in (patch.dict(os.environ), patch.object(engine, "ROOT", self.root),
                        patch.object(play_local, "root", self.root)):
            context.start()
            self.addCleanup(context.stop)
        os.environ.pop("RMUC_SIM_BINARY", None)

    def test_rebuild_refreshes_identity(self):
        def build(args, *, check, cwd):
            self.assertTrue(check)
            self.assertEqual(cwd, self.root)
            self.assertEqual(args[:6], ["cargo", "build", "--locked", "--release", "--manifest-path", "simulation/Cargo.toml"])
            output = Path(args[args.index("--target-dir") + 1]) / "release" / self.binary.name
            output.parent.mkdir(parents=True, exist_ok=True)
            output.write_bytes(b"new")

        with patch.object(play_local, "ready", return_value=False) as ready, \
             patch.object(play_local, "create_app") as create, patch("subprocess.run", side_effect=build) as cargo:
            create.side_effect = [engine.RulesMismatchError(), create.return_value]
            _, expected = play_local.start_player(True)
            cargo.assert_called_once()
            self.assertEqual(engine.binary_path().read_bytes(), b"new")
            self.assertNotEqual(ready.call_args_list[0].args[1], expected)
            self.assertEqual(ready.call_args_list[-1].args[1], expected)
            self.assertEqual(expected, play_local.build_id())

    def test_retry_limit(self):
        with patch.object(play_local, "prepare_player", side_effect=engine.RulesMismatchError) as prepare, \
             patch("subprocess.run") as cargo, self.assertRaises(engine.RulesMismatchError):
            play_local.start_player(False)
        cargo.assert_called_once()
        self.assertEqual(prepare.call_count, 2)

    def test_no_rebuild_for_other_errors_overrides_or_packages(self):
        with patch.object(play_local, "create_app") as create, patch("subprocess.run") as cargo:
            create.side_effect = RuntimeError("engine exited")
            with self.assertRaisesRegex(RuntimeError, "engine exited"):
                play_local.start_player(False)
            create.side_effect = engine.RulesMismatchError
            os.environ["RMUC_SIM_BINARY"] = str(self.binary)
            with self.assertRaises(engine.RulesMismatchError):
                play_local.start_player(False)
            del os.environ["RMUC_SIM_BINARY"]
            self.package.unlink()
            with self.assertRaises(engine.RulesMismatchError):
                play_local.start_player(False)
            cargo.assert_not_called()
