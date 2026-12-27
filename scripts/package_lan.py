"""Package the verified browser, server sources and bundled controllers."""
import argparse
from pathlib import Path
import tarfile
import tempfile
import zipfile

root = Path(__file__).resolve().parents[1]


def files():
    for item in ("LICENSE", "THIRD_PARTY_NOTICES.md", "docs/LAN.md",
                 "scripts/artinx-room.service.in", "scripts/serve_lan.sh", "player/Cargo.toml", "player/Cargo.lock",
                 "player/catalog.json", "simulation/Cargo.toml", "simulation/Cargo.lock"):
        yield root / item
    for pattern in ("simulation/src/**/*.rs", "simulation/src/**/*.in", "simulation/src/player/*.html", "config/*.json"):
        yield from sorted(root.glob(pattern))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", type=Path, default=root / "frontend/dist")
    parser.add_argument("--windows-exe", type=Path, help="Also build a Windows host zip with this artinx-player.exe")
    args = parser.parse_args()
    dist = args.dist.resolve()
    if not all((dist / f).is_file() for f in ("index.html", "host.html", "build.txt")) or not any(
            b"/api/lan/" in p.read_bytes() for p in dist.rglob("*.js")):
        raise SystemExit("Run bun run build with the LAN client first")
    entries = {p.relative_to(root).as_posix(): p for p in files()}
    for path in sorted(dist.rglob("*")):
        if path.is_file() and "-custom." not in path.name and path.suffix.lower() not in {".py", ".pyc", ".pyd", ".map", ".exe", ".dll"}:
            entries["frontend/dist/" + path.relative_to(dist).as_posix()] = path
    for path in entries.values():
        if not path.is_file() or path.is_symlink() or not path.resolve().is_relative_to(root):
            raise ValueError(f"Missing or external file: {path}")
    output = root / "build/ARTINX-Soul-LAN.tar.gz"
    output.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as temp:
        pending = Path(temp) / output.name
        with tarfile.open(pending, "w:gz", compresslevel=7) as archive:
            for name, path in entries.items():
                archive.add(path, arcname="ARTINX-Soul-LAN/" + name, recursive=False)
        pending.replace(output)
        print(output, flush=True)
        if args.windows_exe:
            output = root / "build/ARTINX-Soul-Host-Windows.zip"
            pending = Path(temp) / output.name
            if args.windows_exe.name != "artinx-player.exe":
                parser.error("Pass the native artinx-player.exe")
            entries = {k:v for k,v in entries.items() if k.startswith("frontend/dist/") or k in ("LICENSE","THIRD_PARTY_NOTICES.md")}
            for name in ("Play-ARTINX-Soul.cmd", "Host-ARTINX-Soul.cmd"):
                entries[name] = root / name
            entries["artinx-player.exe"] = args.windows_exe
            with zipfile.ZipFile(pending, "w", zipfile.ZIP_DEFLATED, compresslevel=7) as archive:
                for name, path in entries.items():
                    archive.write(path, arcname="ARTINX-Soul-Host/" + name)
            pending.replace(output)
            print(output)


if __name__ == "__main__":
    main()
