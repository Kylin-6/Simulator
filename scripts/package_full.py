"""Reproducible input selection for the portable Windows game, player and host."""
import argparse
import importlib.metadata
from pathlib import Path
import shutil
import sys
import zipfile

from package_lan import files, root


def runtime(dest):
    if sys.platform != "win32" or sys.prefix == sys.base_prefix:
        raise SystemExit("Use the project virtual environment on Windows.")
    dest.mkdir()
    base = Path(sys.base_prefix)
    for path in [base / "python.exe", base / "LICENSE.txt", *base.glob("*.dll")]:
        shutil.copyfile(path, dest / path.name)
    ignore = shutil.ignore_patterns("__pycache__", "test", "tests", "*_test.pyd", "_test*.pyd",
                                   "site-packages", "idlelib", "ensurepip", "tkinter", "tcl*", "_tkinter*")
    for sub in ("Lib", "DLLs"):
        shutil.copytree(base / sub, dest / sub, ignore=ignore)
    packages = dest / "Lib/site-packages"
    for name in ("httpx", "httpcore", "anyio", "certifi", "idna", "h11", "uvicorn", "websockets",
                 "fastapi", "starlette", "pydantic", "pydantic-core", "annotated-doc", "annotated-types",
                 "typing-extensions", "typing-inspection", "click", "imageio-ffmpeg", "opentelemetry-api"):
        dep = importlib.metadata.distribution(name)
        for file in dep.files:
            if (".." in file.parts or file.is_absolute() or "__pycache__" in file.parts or
                    file.suffix == ".pyc" or file.name in ("direct_url.json", "RECORD", "INSTALLER", "REQUESTED")):
                continue
            path = Path(dep.locate_file(file))
            if not path.is_file() or not path.resolve().is_relative_to(Path(sys.prefix).resolve()):
                raise ValueError(path)
            (packages / file).parent.mkdir(exist_ok=True, parents=True)
            shutil.copyfile(path, packages / file)


def assemble(dist, engine, dest):
    if not all((dist / page).is_file() for page in ("client.html", "index.html", "host.html")):
        raise SystemExit("Build all game entries first.")
    dest.mkdir(parents=True, exist_ok=False)
    for path in [*files(), root / "Host-ARTINX-Soul.cmd", root / "Play-ARTINX-Soul.cmd"]:
        if path.is_symlink() or not path.resolve().is_relative_to(root):
            raise ValueError(path)
        name = path.relative_to(root)
        if name.parts[0] in ("simulation", "tests"):
            continue
        (dest / name).parent.mkdir(exist_ok=True, parents=True)
        shutil.copyfile(path, dest / name)
    (dest / "simulation/target/release").mkdir(parents=True)
    shutil.copyfile(engine, dest / "simulation/target/release/rmuc-sim.exe")
    shutil.copytree(dist, dest / "frontend/dist", ignore=shutil.ignore_patterns("*-custom.*", "*.map"))
    runtime(dest / "runtime")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", type=Path, default=root / "frontend/dist")
    parser.add_argument("--engine", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    assemble(args.dist.resolve(), args.engine.resolve(), args.output.resolve())
    with zipfile.ZipFile(args.output.with_suffix(".zip"), "x", zipfile.ZIP_DEFLATED, compresslevel=4) as package:
        for path in sorted(args.output.rglob("*")):
            if path.is_file():
                package.write(path, path.relative_to(args.output.parent))
    print(package.filename)
