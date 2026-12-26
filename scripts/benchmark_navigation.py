"""Compare cold SDK graph builds in fresh, otherwise identical 2027 battles."""
import argparse
import hashlib
import json
from pathlib import Path
import statistics
import subprocess
import sys
import tempfile
import time
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]


def measure(native):
    sys.path.insert(0, str(ROOT))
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
        enabled = runner.NATIVE_NAVIGATION if native else frozenset()
        with patch.object(runner, "NATIVE_NAVIGATION", enabled), runner.Battle(
                None, None, map_name=rules["map"], decks=decks, driver=driver,
                sandbox="trusted-local") as battle:
            start = time.perf_counter()
            battle.step()
            first = time.perf_counter() - start
            for _ in range(119):
                battle.step()
            elapsed = time.perf_counter() - start
            if battle.match.tick != 120 or battle.diagnostics:
                raise RuntimeError((battle.match.tick, battle.diagnostics[:1]))
            print(json.dumps(dict(first_s=first, total_s=elapsed)), flush=True)
            # Keep the tree alive until the parent has sampled its memory.
            sys.stdin.readline()
            battle.save(path)
        print(hashlib.sha256(path.read_bytes()).hexdigest())


def sample(python, mode):
    try:
        import psutil
    except ImportError:
        psutil = None
    cmd = [python, "-B", "-X", "utf8", str(Path(__file__).resolve()), "--worker", mode]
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
    parser.add_argument("--worker", choices=("native", "portable"), help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.worker:
        measure(args.worker == "native")
        return
    runs = {"portable": [], "native": []}
    reference = None
    for mode in ("native", "portable", "portable", "native", "native", "portable"):
        metrics, digest = sample(args.python, mode)
        if reference is not None and reference != digest:
            raise RuntimeError("Different replay contents")
        reference = digest
        runs[mode].append(metrics)
        print(mode, metrics, flush=True)
    print("replay SHA-256", reference)
    for mode, group in runs.items():
        print(mode, "median", {k: round(statistics.median(r[k] for r in group), 3)
                               for k in group[0]})


if __name__ == "__main__":
    main()
