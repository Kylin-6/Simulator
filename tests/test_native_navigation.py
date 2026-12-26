"""Compare graph connectivity and live steering against the portable Arena SDK."""
import subprocess
import unittest
from unittest.mock import patch

from rmuc_arena import sdk
from rmuc_arena.engine import Match, binary_path
from rmuc_arena.terrain_routes import Field


class NavigationMigrationTests(unittest.TestCase):
    def test_graphs_and_live_clearance(self):
        with Match(map_name="rmuc2027", player_terrain=True) as match:
            arena = match.arena
            for team in ("red", "blue"):
                with self.subTest(team=team):
                    with patch.object(sdk, "_NAV_GRAPHS", {}):
                        nodes, edges, clear, inside = sdk._prepare_chapter4(arena, team)
                    native = sdk._native_graph

                    def checked(*args):
                        result = native(*args)
                        self.assertIsNotNone(result, "Rebuild rmuc-sim to test the native graph")
                        return result

                    with patch.object(sdk, "_navigation_engine", match.binary), \
                            patch.object(sdk, "_NAV_GRAPHS", {}), \
                            patch.object(sdk, "_native_graph", side_effect=checked) as calls:
                        points, links, fast_clear, fast_inside = sdk._prepare_chapter4(arena, team)
                    calls.assert_called_once()
                    self.assertEqual(points, nodes)
                    self.assertEqual(links, edges)
                    for a, b in zip(nodes, reversed(nodes)):
                        self.assertEqual(fast_clear(a, b, fast_inside(a, True)), clear(a, b, inside(a, True)))
                    for robot in match.robots:
                        if robot["team"] != team or robot["role"] != "infantry":
                            continue
                        original = Field(arena, robot)
                        with patch.object(sdk, "_navigation_engine", match.binary):
                            migrated = Field(arena, robot)
                        self.assertEqual(migrated.edges, original.edges)
                        self.assertEqual(migrated.links, original.links)

    def test_slow_helper_falls_back_to_portable_graph(self):
        with Match(map_name="rmuc2027", player_terrain=True) as match:
            points = match.arena["navigation"]["nodes"]
            expected = sdk._prepare_chapter4(match.arena, "red", waypoints=points)
            with patch.object(sdk, "_navigation_engine", match.binary), \
                    patch("subprocess.run", side_effect=subprocess.TimeoutExpired("graph", 1)):
                fallback = sdk._prepare_chapter4(match.arena, "red", waypoints=points)
            self.assertEqual(expected[:2], fallback[:2])

    def test_wire_compatibility(self):
        def decode(data):
            result = subprocess.CompletedProcess([], 0, stdout=data, stderr=b"")
            with patch("subprocess.run", return_value=result):
                return sdk._native_graph(binary_path(), [], [], .36, [], 15, 0, {})

        self.assertIsNone(decode(b'{"error":"missing op"}\n'))
        with self.assertRaisesRegex(ValueError, "Truncated"):
            decode(b"NAV1\x01\0\0\0")
        with self.assertRaisesRegex(RuntimeError, "Navigation graph failed"):
            decode(b"unknown")

    def test_windows_tree_timeout_still_reaps_worker(self):
        from unittest.mock import Mock
        from rmuc_arena import platform_support

        process = Mock(pid=123)
        process.poll.return_value = None
        with patch.object(platform_support.os, "name", "nt"), \
                patch("subprocess.run", side_effect=subprocess.TimeoutExpired("taskkill", 5)):
            platform_support.kill_process_tree(process)
        process.kill.assert_called_once_with()
