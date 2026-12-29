"""Read ARTINX-Soul WebView draw intervals and Android presentation times over adb."""
import argparse
import bisect
import json
import math
import re
import shlex
import subprocess
import time
from pathlib import Path


def report(draws, times):
    out = {}
    if draws:
        rates = [d["fps"] for d in draws]
        out["draw"] = {
            "windows": len(draws),
            "fiveSecondFps": rates,
            "fps": round(1000 * sum(d["frames"] for d in draws) / sum(d["ms"] for d in draws), 2),
            "minWindowFps": min(rates),
            "windowsBelow45": sum(d["frames"] * 1000 < 45 * d["ms"] for d in draws),
            "windowsAtOrBelow30": sum(d["frames"] * 1000 <= 30 * d["ms"] for d in draws),
            "worstWindowP95Ms": max(d["p95"] for d in draws),
            "over100ms": sum(d["over100"] for d in draws),
        }
    frames = sorted(set(times))
    if len(frames) > 1:
        dt = sorted((b-a)/1e6 for a, b in zip(frames, frames[1:]))
        out["present"] = {
            "seconds": round(sum(dt)/1000, 2),
            "fps": round(1000*len(dt)/sum(dt), 2),
            "p95Ms": round(dt[math.ceil(len(dt)*.95)-1], 2),
            "maxMs": round(dt[-1], 2),
            "over100ms": sum(gap > 100 for gap in dt),
        }
        # Fixed wall-clock windows count only new presentations in (start, end].
        # A long stall can span several boundaries. Do not restart at the
        # next frame or discard those empty windows.
        step = 5_000_000_000
        counts = []
        left = 1
        for end in range(frames[0] + step, frames[-1] + 1, step):
            right = bisect.bisect_right(frames, end, left)
            counts.append(right - left)
            left = right
        if counts:
            out["present"].update(windows=len(counts), minWindowFps=min(counts) / 5,
                                  fiveSecondFps=[count / 5 for count in counts],
                                  windowsBelow45=sum(count < 225 for count in counts),
                                  windowsAtOrBelow30=sum(count <= 150 for count in counts))
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--adb", default="adb")
    parser.add_argument("-s", "--serial", required=True)
    parser.add_argument("--seconds", type=int, default=60)
    parser.add_argument("--present-only", action="store_true",
                        help="Measure Android presentations only when WebView does not expose console logs.")
    args = parser.parse_args()
    adb = [args.adb, "-s", args.serial]
    package = json.loads(Path(__file__).with_name("android-release.json").read_bytes())["package"]

    def run(*command):
        return subprocess.check_output(adb + list(command), encoding="utf8", errors="replace", timeout=8)

    pid = run("shell", "pidof", package).strip()
    if not pid.isdigit():
        parser.error("Open the match on the selected Android device first.")
    # Android 16 on V2463A includes the creation time in the actual layer name.
    match = re.search(r"\{(" + re.escape(package + "/" + package) +
                      r"\.MainActivity(?: \d\d-\d\d \d\d:\d\d:\d\d\.\d{3})?#\d+)",
                      run("shell", "dumpsys", "SurfaceFlinger", "--list"))

    def presented():
        if not match:
            return set()
        rows = run("shell", "dumpsys", "SurfaceFlinger", "--latency", shlex.quote(match[1])).splitlines()[1:]
        return {int(p[1]) for p in map(str.split, rows)
                if len(p) == 3 and p[1].isdigit() and 0 < int(p[1]) < 2**62}

    def samples():
        logs = run("logcat", "-d", "--pid=" + pid, "-s", "chromium:I")
        return {line: json.loads(data[1]) for line in logs.splitlines()
                if (data := re.search(r'SOUL_DRAW (\{[^}]+\})', line))}

    if args.present_only and not match:
        raise SystemExit("No game presentation layer was found.")
    prior = {} if args.present_only else samples()
    start = max(presented(), default=0)
    times = set()
    end = time.monotonic() + args.seconds
    while (remaining := end - time.monotonic()) > 0:
        time.sleep(min(.65, remaining))
        times.update(t for t in presented() if t > start)
    if run("shell", "pidof", package).strip() != pid:
        raise SystemExit("Application process changed during capture.")
    # The first draw window can include time before this measurement.
    draws = [] if args.present_only else [sample for line, sample in samples().items() if line not in prior][1:]
    print(json.dumps(report(draws, times), indent=2))
    if args.present_only and len(times) < 2:
        raise SystemExit("No Android presentation intervals were recorded.")
    if not args.present_only and not draws:
        raise SystemExit("No complete 3D sample. Keep driving for at least 12 seconds.")


if __name__ == "__main__":
    main()
