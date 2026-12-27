"""Compare 2027 player controllers. Each sample uses a fresh 5v5 match."""
import argparse
import os
import json
from pathlib import Path
import statistics
import subprocess
import sys
import tempfile
import time
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]


def measure(native, baseline_root, baseline_engine):
    sys.path.insert(0, str(ROOT if native or not baseline_root else baseline_root))
    if not native and baseline_engine:
        os.environ["RMUC_SIM_BINARY"] = str(baseline_engine.resolve())
    from rmuc_arena import runner
    from rmuc_arena.driving import DriveStart, deployment, roster_rules
    from rmuc_arena.robot_presets import preset_key

    rules = roster_rules()["2027"]
    _, driver = deployment(DriveStart(season="2027", team="blue", slot=7,
                                      lineup=rules["default_lineup"]))
    decks = {team: [ROOT / "examples" / preset_key(n, "balanced", "2027") for n in lineup.values()]
             for team, lineup in driver["lineups"].items()}
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "replay.json"
        enabled = runner.NATIVE_NAVIGATION if native or baseline_root else frozenset()
        started = time.perf_counter()
        with patch.object(runner, "NATIVE_NAVIGATION", enabled), runner.Battle(
                None, None, map_name=rules["map"], decks=decks, driver=driver,
                sandbox="trusted-local") as battle:
            start = time.perf_counter()
            steps = []
            for _ in range(120):
                before = time.perf_counter()
                battle.step()
                steps.append(time.perf_counter() - before)
            elapsed = time.perf_counter() - start
            if battle.match.tick != 120 or battle.diagnostics:
                raise RuntimeError((battle.match.tick, battle.diagnostics[:1]))
            metrics = dict(setup_s=start-started, first_s=steps[0], total_s=elapsed,
                           ready_s=start-started+steps[0], p95_ms=sorted(steps[1:])[113]*1000,
                           over_50ms=sum(t > .05 for t in steps[1:]))
            if hasattr(battle, "graph_ms"):
                metrics["graph_ms"] = battle.graph_ms
            print(json.dumps(metrics), flush=True)
            # Keep the tree alive until the parent has sampled its memory.
            sys.stdin.readline()
            battle.save(path)
        # Check each replay against its own commands. Different controller
        # implementations can choose different actions.
        from rmuc_arena.replays import verify_replay
        verify_replay(path)
        print(battle.result()["digest"])


def sample(args, mode):
    try:
        import psutil
    except ImportError:
        psutil = None
    cmd = [args.python, "-B", "-X", "utf8", str(Path(__file__).resolve()), "--worker", mode]
    if args.baseline_root:
        cmd.extend(["--baseline-root", str(args.baseline_root.resolve())])
    if args.baseline_engine:
        cmd.extend(["--baseline-engine", str(args.baseline_engine.resolve())])
    with subprocess.Popen(cmd, cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          text=True, encoding="utf-8") as child:
        try:
            metrics = json.loads(child.stdout.readline())
            if psutil is not None:
                parent = psutil.Process(child.pid)
                tree = [parent, *parent.children(recursive=True)]
                metrics["uss_mib"] = sum(p.memory_full_info().uss for p in tree) / 2**20
        finally:
            child.stdin.close()
        digest = child.stdout.readline().strip()
        if child.wait() or not digest:
            raise RuntimeError("Incomplete benchmark")
    return metrics, digest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--python", default=sys.executable, help="Project Python executable")
    parser.add_argument("--worker", choices=("native", "baseline"), help=argparse.SUPPRESS)
    parser.add_argument("--baseline-root", type=Path, help="Prior checkout containing rmuc_arena and config")
    parser.add_argument("--baseline-engine", type=Path, help="Prior rmuc-sim executable")
    args = parser.parse_args()
    if args.worker:
        measure(args.worker == "native", args.baseline_root, args.baseline_engine)
        return
    runs = {"baseline": [], "native": []}
    reference = {}
    for mode in ("native", "baseline", "baseline", "native", "native", "baseline"):
        metrics, digest = sample(args, mode)
        if reference.setdefault(mode, digest) != digest:
            raise RuntimeError("Different replay contents")
        runs[mode].append(metrics)
        print(mode, metrics, flush=True)
    print("simulation digests", reference)
    for mode, group in runs.items():
        print(mode, "median", {k: round(statistics.median(r[k] for r in group), 3)
                               for k in group[0]})


if __name__ == "__main__":
    main()
