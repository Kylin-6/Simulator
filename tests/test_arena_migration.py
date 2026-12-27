"""Compatibility tests for the native Arena verifier and per-team controllers."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from rmuc_arena import replays, runner
from rmuc_arena.driving import DriveStart, deployment, roster_rules
from rmuc_arena.engine import Match
from rmuc_arena.robot_presets import preset_key


class ArenaMigrationTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "test replay.json"

    def record(self, steps):
        with Match(map_name="rmuc2027", player_terrain=True) as match:
            first = match.snapshot()
            meta = dict(seed=match.seed, duration=match.duration, map=match.arena["name"],
                        season="2027", player_terrain=True, engine_hash=first["engine_hash"])
            frames = runner.FrameLog(first)
            actions = [{} for _ in range(steps)]
            for commands in actions:
                frames.append(match.step(commands))
            match.finish(None, "stopped")
            frames[-1] = match.snapshot()
            result = dict(reason=match.reason, digest=match.digest())
            replays.write_replay(self.path, meta, frames, actions, [], result)
        return json.loads(self.path.read_bytes())

    def check_native(self, log):
        self.path.write_text(json.dumps(log), encoding="utf-8")
        with patch.object(replays, "_verify_python", side_effect=AssertionError("native path skipped")):
            return replays.verify_replay(self.path)

    def test_legacy_and_compact_frames(self):
        for count in (0, 3):
            log = self.record(count)
            expected = replays._verify_python(self.path)
            log["frames"][0]["events"].append({"type": "policy_error"})
            log["frames"][0]["tick"] = 0.0
            self.assertEqual(self.check_native(log), expected)
            log["format"] = "rmuc-replay-v3"
            fixed = log.pop("static")
            log["frames"] = [{**fixed, **f} for f in log["frames"]]
            self.assertEqual(self.check_native(log), expected)

    def test_corruption(self):
        for error, mutate in [
            ("Initial frame mismatch", lambda r: r["static"].pop("arena")),
            ("different Rust engine", lambda r: r["metadata"].update(engine_hash="wrong")),
            ("diverges at tick 2", lambda r: r["frames"][2].update(tick=10)),
            ("Frame/action count mismatch", lambda r: r["frames"].pop()),
            ("Final digest mismatch", lambda r: r["result"].update(digest="wrong")),
        ]:
            with self.subTest(error=error), self.assertRaisesRegex(ValueError, error):
                log = self.record(3)
                mutate(log)
                self.check_native(log)

    def test_builtin_seats_without_python_workers_preserve_decisions(self):
        rules = roster_rules()["2027"]
        examples = Path(__file__).resolve().parents[1] / "examples"

        def run():
            _, driver = deployment(DriveStart(season="2027", team="blue", slot=7,
                                              lineup=rules["default_lineup"]))
            decks = {team: [examples / preset_key(n, "balanced", "2027") for n in lineup.values()]
                     for team, lineup in driver["lineups"].items()}
            with runner.Battle(None, None, map_name=rules["map"], decks=decks,
                               driver=driver, sandbox="trusted-local") as battle:
                workers = [p for _, _, p in battle.policies if isinstance(p, runner.Policy)]
                self.assertEqual(len(battle.policies), 7)
                for _ in range(60):
                    battle.prepare_decisions()
                    battle.step()
                self.assertFalse(battle.diagnostics)
                return len(workers), battle.actions, battle.match.digest()

        with patch.multiple(runner, GROUND_ADAPTERS=frozenset(), NATIVE_NAVIGATION=frozenset()):
            old = run()
        popen = runner.subprocess.Popen

        def rust_only(command, *args, **kwargs):
            self.assertEqual(Path(command[0]).stem, "rmuc-sim")
            return popen(command, *args, **kwargs)

        with patch.object(runner.subprocess, "Popen", side_effect=rust_only) as launches:
            new = run()
            self.assertEqual(launches.call_count, 1)
        self.assertEqual((old[0], new[0]), (7, 0))
        # Steering uses the platform math library. Check every operation
        # and its value at each tick without requiring identical last bits.
        def same(left, right):
            if isinstance(left, dict):
                self.assertEqual(left.keys(), right.keys())
                for key, value in left.items():
                    same(value, right[key])
            elif isinstance(left, (tuple, list)):
                self.assertEqual(len(left), len(right))
                for x, y in zip(left, right):
                    same(x, y)
            elif isinstance(left, float):
                self.assertAlmostEqual(left, right, delta=1e-9)
            else:
                self.assertEqual(left, right)

        same(old[1], new[1])

    def test_native_clock_drives_both_carriers_and_records_applied_commands(self):
        rules = roster_rules()["2027"]
        examples = Path(__file__).resolve().parents[1] / "examples"
        _, driver = deployment(DriveStart(
            season="2027", team="blue", slot=7,
            lineup={**rules["default_lineup"], "1": 2712},
            opponent_lineup={**rules["default_lineup"], "1": 2711}))
        decks = {team: [examples / preset_key(n, "balanced", "2027") for n in lineup.values()]
                 for team, lineup in driver["lineups"].items()}
        with patch.object(runner, "PlayerNavigation", side_effect=AssertionError("host steering")), \
                patch.object(runner.Battle, "_plan_builtin", side_effect=AssertionError("host planning")), \
                runner.Battle(None, None, map_name=rules["map"], decks=decks, driver=driver,
                              sandbox="trusted-local") as battle:
            self.assertTrue(battle.native_loop)
            for speed in (1, 2, .5, 4, 8):
                frame = battle.step(speed=speed)
                battle.match.wait_for_input()
                self.assertEqual(frame["tick"], battle.match.tick)
                self.assertEqual(battle.match.tick, len(battle.actions))
                self.assertTrue(battle.actions[-1]["blue"]["7"]["brake"])
                self.assertIn("drones", battle.actions[-1]["red"]["6"])
            # Run the rest without wall-clock pacing. The exact same Rust
            # step must drive both models into the rack and keep grabbing.
            for _ in range(495):
                frame = battle.step()
            self.assertEqual({r["model_slot"] for r in frame["robots"]
                              if r["role"] == "heavy" and r["carried_units"] > 0}, {2711, 2712})
            self.assertFalse(battle.diagnostics)
            battle.save(self.path)
        replays.verify_replay(self.path)
