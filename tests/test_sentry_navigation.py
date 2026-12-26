"""Commanded sentries on the measured field. Use the actual 20 Hz engine."""
import math
from pathlib import Path
from unittest.mock import patch
import tempfile
import unittest

from rmuc_arena.driving import DriveStart, deployment, roster_rules
from rmuc_arena.engine import DT, Match
from rmuc_arena.ground_policy import AWAY
from rmuc_arena.models import lineup_deployments
from rmuc_arena.player_navigation import PlayerNavigation
from rmuc_arena.replays import verify_replay
from rmuc_arena.robot_presets import preset_key
from rmuc_arena.runner import Battle
from rmuc_arena.sentry_navigation import SentryPatrol
from rmuc_arena.terrain_routes import field, local, xy


RULES = roster_rules()["2027"]


def command_battle(mode="ai", red_model=2771, blue_model=2773):
    modes = {team: {"1": "off", "3": "off", "4": "off", "7": mode} for team in ("red", "blue")}
    _, driver = deployment(DriveStart(
        team="red", slot=6, season="2027", lineup={**RULES["default_lineup"], "7": red_model}, modes=modes,
        opponent_lineup={**RULES["default_lineup"], "7": blue_model}))
    driver["players"] = [{"team": team, "slot": 6} for team in modes]
    examples = Path(__file__).resolve().parents[1] / "examples"
    decks = {team: [None if modes[team].get(slot) == "off" else examples / preset_key(model, "balanced", "2027")
                    for slot, model in lineup.items()] for team, lineup in driver["lineups"].items()}
    return Battle(None, None, map_name=RULES["map"], decks=decks, driver=driver,
                  sandbox="trusted-local", sentry_modes={t: "semi_automatic" for t in modes})


def sentries(battle):
    return {r["team"]: r for r in battle.match.robots if r["role"] == "sentry"}


class SentryTests(unittest.TestCase):
    def test_a234_folds_to_cross_then_patrols_unfolded_before_handback(self):
        self.check_tunnel_patrol(2773)

    def test_tdt_crosses_then_patrols_for_fifteen_seconds_on_both_sides(self):
        self.check_tunnel_patrol(2774)

    def check_tunnel_patrol(self, model):
        with command_battle(red_model=model, blue_model=model) as battle:
            battle.enable_player_armor("red")
            battle.step()
            targets = {team: local(battle.match.arena, team, *AWAY[0]) for team in sentries(battle)}
            for team, target in targets.items():
                battle.queue_commander(team, 7, team, {"marker": list(target)})
            crossed, arrived, released = {}, {}, {}
            traces = {team: [] for team in targets}
            # The trip alone can exceed the patrol duration if a crossing is busy.
            for _ in range(round(60 / DT)):
                tick = battle.match.tick
                before = sentries(battle)
                frame = battle.step()
                for event in frame["events"]:
                    self.assertNotEqual(event["type"], "invalid_action")
                    if event["type"] == "terrain_buff" and event["kind"] == "tunnel_through":
                        crossed[event["robot"]] = tick
                for team, robot in before.items():
                    key = robot["id"]
                    if key in battle.sentry_patrols:
                        self.assertLess(crossed[key], tick)
                        self.assertEqual(robot["transform_progress"], 0.)
                        arrived.setdefault(team, tick)
                        traces[team].append(xy(robot))
                    elif team in arrived and team not in released:
                        released[team] = tick
                        self.assertNotIn(key, battle.commander.destinations)
                        self.assertEqual(battle.actions[-1][team]["7"], battle.held_commands[team]["7"])
                if len(released) == 2:
                    break
            self.assertEqual(released.keys(), targets.keys())
            for team, points in traces.items():
                self.assertEqual((released[team] - arrived[team]) * DT, 15.)
                self.assertLess(max(math.dist(p, targets[team]) for p in points), 1.)
                self.assertGreater(sum(map(math.dist, points, points[1:])), 5.)

    def test_both_models_redirect_then_patrol_for_fifteen_seconds_and_release(self):
        with patch("rmuc_arena.terrain_routes.field", side_effect=AssertionError("Python route graph")), \
                command_battle() as battle, tempfile.TemporaryDirectory() as folder:
            battle.step()
            arena = battle.match.arena
            goals = battle.commander.destinations
            for team, robot in sentries(battle).items():
                self.assertIn(robot["id"], battle.sentry_routes)
                battle.queue_commander(team, 7, team, {"marker": list(local(arena, team, 4.4, 5.))})
            for _ in range(80):
                battle.step()
            old = dict(battle.sentry_patrols)
            for team, robot in sentries(battle).items():
                self.assertGreater(old[robot["id"]].until, battle.match.tick)
                # A retry and a rejected point must not reset the patrol.
                reply = battle.queue_commander(team, 7, team, {"marker": list(local(arena, team, 4.4, 5.))})
                self.assertFalse(reply["queued"])
                battle.queue_commander(team, 7, team + "-outside", {"marker": [-1, 0]})
            battle.step()
            self.assertEqual(battle.sentry_patrols, old)
            for team in sentries(battle):
                self.assertEqual(battle.commander.receipts[team + "-outside"]["type"], "commander_refused")
            targets = {team: local(arena, team, 5., 3.1) for team in sentries(battle)}
            for team, target in targets.items():
                battle.queue_commander(team, 7, team + "-new", {"marker": list(target)})
            battle.step()
            sent = battle.match.tick
            arrived, released = {}, {}
            traces = {team: [] for team in targets}
            while battle.match.tick < sent + 420 and len(released) < 2:
                tick = battle.match.tick
                before = sentries(battle)
                battle.step()
                for team, robot in before.items():
                    if team in released:
                        continue
                    key = robot["id"]
                    p = xy(robot)
                    if math.dist(p, targets[team]) <= robot["radius"]:
                        arrived.setdefault(team, tick)
                    if key not in goals:
                        released[team] = tick
                        self.assertEqual(battle.actions[-1][team]["7"], battle.held_commands[team]["7"])
                        continue
                    self.assertIsNot(battle.sentry_patrols.get(key), old[key])
                    self.assertEqual(goals[key], targets[team])
                    if team not in arrived:
                        self.assertNotIn(key, battle.sentry_patrols)
                    else:
                        traces[team].append(p)
                        self.assertIn(key, battle.sentry_patrols)
            self.assertEqual(released.keys(), targets.keys())
            for team, points in traces.items():
                self.assertGreater(arrived[team], sent)
                self.assertEqual((released[team] - arrived[team]) * DT, 15.)
                self.assertLess(max(math.dist(p, targets[team]) for p in points), 1.)
                self.assertGreater(sum(map(math.dist, points, points[1:])), 5.)
                self.assertGreater(max(x for x, _ in points) - min(x for x, _ in points), 1.3)
            self.assertFalse(goals)
            path = Path(folder) / "patrol.json"
            battle.save(path)
            self.assertEqual(verify_replay(path)["verified_ticks"], battle.match.tick)

    def test_narrow_mark_holds_and_same_point_with_new_id_restarts(self):
        with command_battle("idle") as battle:
            battle.step()
            mark = {"marker": [3.5, 4.5]}
            battle.queue_commander("red", 7, "narrow", mark)
            battle.step()
            for _ in range(120):
                battle.step()
                if "red-7" in battle.sentry_patrols:
                    break
            patrol = battle.sentry_patrols["red-7"]
            self.assertEqual(battle.commander.destinations["red-7"], tuple(mark["marker"]))
            for _ in range(40):
                battle.step()
                action = battle.actions[-1]["red"]["7"]
                self.assertEqual(action["move"], [0., 0.])
                self.assertTrue(action["brake"])
            # A strategy can still shoot while stopped. Its old route can
            # neither steer the chassis nor fold it under a different roof.
            combat = {"aim": .7, "pitch": .1, "fire": True, "posture": "attack"}
            held = {**combat, "move": [1., 0.], "climb": 1., "heading": .3, "transform": True}
            commands = {"red": {"7": held}, "blue": {}}
            result = battle._navigate_sentries(commands)
            self.assertEqual(result["red"]["7"], {**combat, "move": [0., 0.], "brake": True})
            self.assertEqual(held["move"], [1., 0.])
            battle.queue_commander("red", 7, "again", mark)
            battle.step()
            tick = battle.match.tick
            battle.step()
            replacement = battle.sentry_patrols["red-7"]
            self.assertGreater(replacement.until, patrol.until)
            self.assertEqual((replacement.until - tick) * DT, 15.)

    def test_death_preserves_only_unfinished_trip_and_red_card_cancels(self):
        with command_battle("idle") as battle:
            battle.step()
            goals = battle.commander.destinations
            self.assertFalse(goals)
            battle.queue_commander("red", 7, "trip", {"marker": [4.4, 5.]})
            battle.queue_commander("blue", 7, "here", {"marker": list(xy(sentries(battle)["blue"]))})
            battle.step()
            battle.step()
            self.assertNotIn("red-7", battle.sentry_patrols)
            self.assertIn("blue-7", battle.sentry_patrols)
            for hp in (0, 100):
                for key in ("red-7", "blue-7"):
                    battle.queue_referee({"kind": "robot_state", "robot": key, "values": {"hp": hp}})
                battle.step()
                self.assertTrue(all(r["alive"] == bool(hp) for r in sentries(battle).values()))
            self.assertEqual(set(goals), {"red-7"})
            self.assertNotIn("red-7", battle.sentry_motion)
            for _ in range(70):
                battle.step()
            self.assertIn("red-7", battle.sentry_patrols)
            self.assertNotIn("blue-7", goals)
            battle.queue_referee({"kind": "red", "robot": "red-7"})
            battle.step()
            battle.step()
            self.assertFalse(goals)

    def test_central_structure_snaps_before_counting_down(self):
        with command_battle("idle") as battle:
            battle.step()
            battle.queue_commander("red", 7, "structure", {"marker": [14., 7.5]})
            battle.step()
            battle.step()
            goal = battle.commander.destinations["red-7"]
            self.assertNotEqual(goal, (14., 7.5))
            self.assertNotIn("red-7", battle.sentry_patrols)
            for _ in range(400):
                before = sentries(battle)["red"]
                battle.step()
                if "red-7" in battle.sentry_patrols:
                    break
            self.assertIn("red-7", battle.sentry_patrols)
            self.assertLessEqual(math.dist(xy(before), goal), before["radius"])
            self.assertGreater(math.dist(xy(before), (14., 7.5)), before["radius"])

    def test_blocked_patrol_keeps_combat(self):
        # The third strategy-only chassis is not offered in the driving garage.
        lineup = lineup_deployments({**RULES["default_lineup"], "7": 2772}, "2027")
        with Match(map_name=RULES["map"], lineups=dict(red=lineup, blue=lineup), player_terrain=True) as game:
            game.step({"player_drive": True})
            robots = {r["id"]: r for r in game.robots}
            bot = robots["red-7"]
            arena = game.arena
            graph = field(arena, bot)
            bot = dict(bot, x=4.4, y=5., vx=0., vy=0.)
            # A stationary ally blocks an otherwise open patrol. No sidestep
            # or repeated throttle pulses after the local progress timeout.
            nav = PlayerNavigation(game.snapshot())
            mate = dict(robots["red-3"], x=bot["x"]+bot["radius"]+robots["red-3"]["radius"]+.04,
                        y=bot["y"], z=bot["z"], vx=0., vy=0.)
            patrol = SentryPatrol(graph, xy(bot), 0)
            attempted = []
            for tick in range(100):
                move = patrol.movement(bot, graph, tick)
                if not move["brake"]:
                    attempted.append(tick)
                action = {**move, "fire": True, "aim": .5}
                commands = {"red": {"7": action}, "blue": {}}
                routed = nav.route(commands, [bot, mate], {"red": {"7": {}}}, tick, patrolling={"red-7"})
                self.assertEqual(routed["red"]["7"], {"move": [0., 0.], "brake": True, "fire": True, "aim": .5})
            self.assertTrue(attempted)
            self.assertLess(max(attempted), 40)
