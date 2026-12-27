"""Measured 2027 tunnel choices, policy observations and actual RFID crossings."""
import json
import math
from pathlib import Path
import unittest

from rmuc_arena.driving import DriveStart, deployment, roster_rules
from rmuc_arena.engine import Match, POLICY_INTERVAL
from rmuc_arena.ground_policy import AWAY, SIEGE, act
from rmuc_arena.models import lineup_deployments
from rmuc_arena.robot_presets import preset_key
from rmuc_arena.runner import Battle
from rmuc_arena.sdk import zone_center
from rmuc_arena.terrain_routes import drive, field, local, xy


RULES = roster_rules()["2027"]
LINEUP = {**RULES["default_lineup"], "4": 2733, "7": 2773}
SIDES = (("red", "blue"), ("blue", "red"))


def deck(arena, side):
    t = next(t for t in arena["terrain"] if t["id"] == f"{side}_trapezoid")
    return t["x"]+t["w"]/2, t["y"]+t["h"]/2


def tunnels(arena, path):
    # Identify each link by the middle card on its axis, in either direction.
    cards = {f"{side}_{name}": zone_center(arena, f"{side}_{name}_1")
             for side, _ in SIDES for name in ("road_tunnel", "near_tunnel", "far_tunnel")}
    return [name for (a, _), (b, op) in zip(path, path[1:]) if op == "tunnel"
            for name, p in cards.items() if math.dist(a, p)+math.dist(p, b) < math.dist(a, b)+1e-6]


class TunnelRoutes(unittest.TestCase):
    def setUp(self):
        lineup = lineup_deployments(LINEUP, "2027")
        self.game = Match(map_name=RULES["map"], lineups=dict(red=lineup, blue=lineup), player_terrain=True)
        self.addCleanup(self.game.close)
        self.arena = self.game.arena

    def observation(self, team):
        obs = self.game.observation(team, [3, 4, 7])
        obs.update(time=30., tick=600, enemies=[], enemy_drones=[])
        robots = {r["slot"]: r for r in obs["robots"]}
        for r in robots.values():
            r.update(ammo=140)
        return obs, robots

    def test_missions_keep_cards_and_use_open_firing_positions(self):
        for team, other in SIDES:
            obs, robots = self.observation(team)
            _, state = act(obs, None)
            self.assertEqual(state["3"]["job"], "capture")
            self.assertIn(state["3"]["goal"], [local(self.arena, team, *p) for p in AWAY])
            self.assertEqual(state["4"]["job"], "flank")
            self.assertEqual(state["4"]["goal"], deck(self.arena, other))
            self.assertEqual(tunnels(self.arena, state["4"]["nav"]["path"]),
                             [f"{team}_road_tunnel", f"{team}_far_tunnel"])
            self.assertEqual(state["7"]["job"], "screen")
            # The sentry can cover the same approach when both posts are held
            # and a teammate already occupies the closer firing position.
            away = obs["positions"][f"{other}_outpost"]
            away.update(controller=team, active=[team])
            obs["zones"][away["zones"][1]]["occupants"] = [robots[3]["id"]]
            obs["bases"][other]["armor_open"] = True
            robots[3]["x"], robots[3]["y"] = local(self.arena, team, *AWAY[0])
            robots[4]["x"], robots[4]["y"] = local(self.arena, team, *SIEGE[0])
            _, state = act(obs, None)
            self.assertEqual(state["3"]["job"], "hold")
            self.assertEqual(state["7"]["goal"], deck(self.arena, other))
            self.assertIn(f"{team}_far_tunnel", tunnels(self.arena, state["7"]["nav"]["path"]))
            obs["positions"][f"{team}_outpost"].update(controller=other, control="temporary")
            _, state = act(obs, state)
            self.assertEqual(state["7"]["job"], "recover_post")
            self.assertEqual(state["4"]["job"], "recover_post")

    def test_traffic_is_directional_private_and_changes_the_card_approach(self):
        for team, other in SIDES:
            obs, robots = self.observation(team)
            r = robots[3]
            graph = field(self.arena, r)
            x, y = zone_center(self.arena, f"{other}_near_tunnel_1")
            foe = dict(robots[4], id=f"{other}-4", team=other, x=x, y=y, alive=False)
            obs["enemies"] = [foe]
            obs["vision"]["7"]["enemies"] = [foe["id"]]
            _, state = act(obs, None)
            self.assertEqual(tunnels(self.arena, state["3"]["nav"]["path"]), [f"{other}_near_tunnel"])
            obs["vision"]["3"]["enemies"] = [foe["id"]]
            _, state = act(obs, None)
            self.assertEqual(state["3"]["goal"], local(self.arena, team, *AWAY[1]))
            self.assertEqual(tunnels(self.arena, state["3"]["nav"]["path"]), [f"{team}_road_tunnel"])
            goal = local(self.arena, team, *AWAY[0])
            mate = dict(robots[4], x=x, y=y, vx=1. if team == "red" else -1., vy=0.)
            path = graph.plan(xy(r), goal, traffic=graph.traffic(r, [mate]))
            self.assertEqual(tunnels(self.arena, path), [f"{other}_near_tunnel"])
            mate["vx"] *= -1
            path = graph.plan(xy(r), goal, traffic=graph.traffic(r, [mate]))
            self.assertEqual(tunnels(self.arena, path), [f"{other}_far_tunnel"])
            self.assertEqual(tunnels(self.arena, graph.plan(xy(r), goal)), [f"{other}_near_tunnel"])

    def test_late_queue_changes_route_once_without_changing_orders(self):
        for team, other in SIDES:
            _, robots = self.observation(team)
            for slot in (3, 7):
                r, nav = robots[slot], {}
                goal = local(self.arena, team, *AWAY[0])
                x, y = zone_center(self.arena, f"{other}_near_tunnel_1")
                stopped = dict(robots[4], x=x, y=y, vx=0., vy=0.)
                for now, traffic, tunnel in ((0., [], "near"), (.1, [stopped], "near"), (.2, [], "near"),
                                             (.7, [stopped], "near"), (1.3, [stopped], "far"), (1.4, [], "far")):
                    drive(r, goal, self.arena, nav, now, traffic)
                    self.assertEqual(tunnels(self.arena, nav["path"]), [f"{other}_{tunnel}_tunnel"])
                    self.assertEqual(tuple(nav["goal"]), goal)
                    nav = json.loads(json.dumps(nav, allow_nan=False))

    def test_balance_infantry_jumps_only_after_rising(self):
        lineup = [{"slot": 3, "model": 2734}, {"slot": 4, "model": 2735}]
        game = self.game
        game.reset(map_name=RULES["map"], lineups=dict(red=lineup, blue=lineup), player_terrain=True)
        for tick in range(170):
            folded = 25 <= tick < 85
            commands = {side: {"3": {"transform": folded},
                               "4": {"transform": folded, "jump": float(tick in (66, 124))}}
                        for side, _ in SIDES}
            frame = game.step(dict(commands, player_drive=True) if not tick else commands)
            if tick in (24, 65, 84, 120):
                for robot in game.robots:
                    self.assertAlmostEqual(robot["transform_progress"], float(folded))
            jumped = {e["robot"] for e in frame["events"] if e["type"] == "jump"}
            self.assertEqual(jumped, {"red-4", "blue-4"} if tick == 124 else set())
            if tick in (130, 169):
                for robot in game.robots:
                    self.assertEqual(robot["grounded"], robot["slot"] == 3 or tick == 169)

    def test_engine_reaches_card_and_trapezoid_folded_only_during_crossings(self):
        game = self.game
        # Exercise ORIGIN twice. Keep the tunnel-only route by withholding the
        # stair option from the planner, then let it use the full hardware.
        for slot, model, tunnel_only in ((3, LINEUP["3"], False), (3, 2734, False),
                (4, 2735, True), (4, 2735, False), (7, LINEUP["7"], False), (7, 2774, False)):
            lineup = [{"slot": slot, "model": model}]
            for highland in (False, True):
                game.reset(map_name=RULES["map"], lineups=dict(red=lineup, blue=lineup), player_terrain=True)
                goals = {side: deck(self.arena, other) if highland else local(self.arena, side, *AWAY[0])
                         for side, other in SIDES}
                nav = {side: {} for side in goals}
                cards = {side: set() for side in goals}
                passed = {side: 0 for side in goals}
                climbs = {side: 0 for side in goals}
                while game.time < 24:
                    if game.tick % POLICY_INTERVAL == 0:
                        observations = [dict(r, step_climb_m=0.) for r in game.robots] if tunnel_only else game.robots
                        commands = {r["team"]: {str(slot): drive(r, goals[r["team"]], self.arena,
                                                               nav[r["team"]], game.time)} for r in observations}
                    frame = game.step(dict(commands, player_drive=True) if not game.tick else commands)
                    for event in frame["events"]:
                        self.assertNotEqual(event["type"], "invalid_action", event)
                        if event["type"] == "step_climb":
                            r = next(r for r in game.robots if r["id"] == event["robot"])
                            self.assertEqual(r["transform_progress"], 0.)
                            climbs[r["team"]] += 1
                        if event["type"] == "terrain_buff" and event["kind"] == "tunnel_through":
                            r = next(r for r in game.robots if r["id"] == event["robot"])
                            self.assertAlmostEqual(r["transform_progress"], 1.)
                            passed[r["team"]] += 1
                    for r in game.robots:
                        cards[r["team"]].update(r["last_raw_zones"])
                    if all(math.dist(xy(r), goals[r["team"]]) <= .23 and not r["transform_progress"]
                           for r in game.robots):
                        break
                for r in game.robots:
                    team = r["team"]
                    other = "blue" if team == "red" else "red"
                    self.assertLessEqual(math.dist(xy(r), goals[team]), .23, r["id"])
                    self.assertEqual(r["transform_progress"], 0.)
                    if model == 2735 and not tunnel_only:
                        self.assertEqual(climbs[team], 1 if highland else 2)
                        self.assertEqual(passed[team], 1 if highland else 0)
                        self.assertIn(f"{team}_far_tunnel_1" if highland else f"{other}_central", cards[team])
                        continue
                    self.assertEqual(passed[team], 2 if highland else 1)
                    expected = ({f"{team}_road_tunnel_1", f"{team}_far_tunnel_1"} if highland
                                else {f"{other}_near_tunnel_1", f"{other}_central"})
                    self.assertTrue(expected <= cards[team], (r["id"], cards[team]))


class InstalledControllers(unittest.TestCase):
    def battle(self, opponent=LINEUP):
        _, driver = deployment(DriveStart(season="2027", team="red", slot=6, lineup=LINEUP,
                                          opponent_lineup=opponent))
        driver["players"] = [{"team": side, "slot": 6} for side, _ in SIDES]
        examples = Path(__file__).resolve().parents[1] / "examples"
        decks = {side: [examples / preset_key(n, "balanced", "2027") for n in lineup.values()]
                 for side, lineup in driver["lineups"].items()}
        return Battle(None, None, map_name=RULES["map"], decks=decks,
                      driver=driver, sandbox="trusted-local", record=False)

    def test_both_commanders_use_their_own_sentry_and_discard_stale_folds(self):
        with self.battle(RULES["default_lineup"]) as battle:
            for side, _ in SIDES:
                battle.commander.destinations[f"{side}-7"] = list(local(battle.match.arena, side, *AWAY[0]))
            held = {side: {"7": {"transform": True, "heading": 0.}} for side, _ in SIDES}
            commands = battle._navigate_sentries(held)
            for side, op in (("red", "tunnel"), ("blue", "steps")):
                self.assertIn(op, [k for _, k in battle.sentry_motion[f"{side}-7"]["path"]])
                self.assertNotIn("transform", commands[side]["7"])
                self.assertTrue(held[side]["7"]["transform"])

    def test_five_on_five_flank_does_not_replace_capture(self):
        with self.battle() as battle:
            battle.enable_player_armor("red")
            cards = {r["id"]: set() for r in battle.match.robots}
            buffs = {key: 0 for key in cards}
            while battle.match.time < 18:
                frame = battle.step()
                for r in frame["robots"]:
                    cards[r["id"]].update(r["last_raw_zones"])
                for event in frame["events"]:
                    self.assertNotEqual(event["type"], "invalid_action", event)
                    if event["type"] == "terrain_buff" and event["kind"] == "tunnel_through":
                        buffs[event["robot"]] += 1
            self.assertEqual(battle.diagnostics, [])
            for side, other in SIDES:
                self.assertIn(f"{other}_near_tunnel_1", cards[f"{side}-3"])
                self.assertIn(f"{other}_central", cards[f"{side}-3"])
                self.assertIn(f"{side}_road_tunnel_1", cards[f"{side}-7"])
                self.assertIn(f"{side}_far_tunnel_1", cards[f"{side}-4"])
                self.assertEqual(buffs[f"{side}-4"], 2)
                flank = next(r for r in frame["robots"] if r["id"] == f"{side}-4")
                self.assertLess(math.dist(xy(flank), deck(battle.match.arena, other)), .45)
