"""Reproducible input selection for the portable Windows game, player and host."""
import argparse
from pathlib import Path
import shutil
import zipfile

root = Path(__file__).resolve().parents[1]


def assemble(dist, engine, dest, *, desktop=False):
    if engine.name != "artinx-player.exe" or not engine.is_file():
        raise ValueError("Pass player/target/release/artinx-player.exe")
    for page in ("client.html", "index.html", "host.html", "build.txt"):
        if not (dist / page).is_file():
            raise ValueError(f"Missing {page}, run bun run build")
    dest.mkdir(parents=True, exist_ok=False)
    for name in ("THIRD_PARTY_NOTICES.md", "Host-ARTINX-Soul.cmd", "Play-ARTINX-Soul.cmd"):
        if desktop and name.endswith(".cmd"):
            continue
        shutil.copyfile(root / name, dest / name)
    shutil.copyfile(engine, dest / engine.name)
    (dest / "docs").mkdir()
    for path in sorted(dist.rglob("*")):
        if path.is_symlink() or not path.resolve().is_relative_to(dist):
            raise ValueError(path)
        if not path.is_file() or "-custom." in path.name or path.suffix.lower() == ".map":
            continue
        if path.suffix.lower() in {".exe", ".dll", ".py", ".pyd", ".pyc", ".pyw", ".key", ".artinx"}:
            raise ValueError(path)
        target = dest / "frontend/dist" / path.relative_to(dist)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", type=Path, default=root / "frontend/dist")
    parser.add_argument("--engine", type=Path, required=True)
    output = parser.add_mutually_exclusive_group(required=True)
    output.add_argument("--output", type=Path)
    output.add_argument("--play", action="store_true")
    args = parser.parse_args()
    from desktop import windows
    if args.play:
        windows.play(args.dist.resolve(), args.engine.resolve(), assemble)
        raise SystemExit
    windows.build(args.output.resolve(), args.dist.resolve(), args.engine.resolve(), assemble)
    with zipfile.ZipFile(args.output.with_suffix(".zip"), "x", zipfile.ZIP_DEFLATED, compresslevel=7) as package:
        for path in sorted(args.output.rglob("*")):
            if path.is_file():
                package.write(path, path.relative_to(args.output.parent))
    print(package.filename)
