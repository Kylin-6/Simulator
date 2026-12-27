"""Bundle a matched game and two native macOS runtimes in one Finder ZIP."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import stat
import struct
import tarfile
import tempfile
import tomllib
import zipfile

from package_cloud import read_invitation
from rmuc_arena.lan_assets import fingerprint


ROOT = Path(__file__).resolve().parents[1]
TITLE = "ARTINX-Soul-Mac/"
ARCHES = {"aarch64": ("arm64", 0x0100000C), "x86_64": ("x86_64", 0x01000007)}
# uv's CPython 3.12.14 build-standalone, 20260901, install_only_stripped.
PYTHON = {
    "aarch64": "81a359f1cfadd4da11766534c5913791cea55f26e1bb902cacd2a531bb1e4b2b",
    "x86_64": "65b195c9cedc1fef6767f044f9822069adbd1bd9204d424ece4628776fdc04bb",
}
PACKAGES = {
    "httpx", "httpcore", "anyio", "certifi", "idna", "h11", "websockets", "uvicorn",
    "fastapi", "starlette", "pydantic", "pydantic-core", "annotated-doc", "annotated-types",
    "typing-extensions", "typing-inspection", "click", "imageio-ffmpeg", "opentelemetry-api",
}
COMMANDS = ("Play-ARTINX-Soul.command", "Play-Cloud.command", "Host-ARTINX-Soul.command", "Check.command")


def put(z, name, payload, executable=False):
    if (not name or "\\" in name or ".." in PurePosixPath(name).parts or name.startswith("/")
            or TITLE + name in z.NameToInfo):
        raise ValueError(f"Invalid or duplicate path {name}")
    info = zipfile.ZipInfo(TITLE + name)
    info.create_system = 3
    perms = 0o755 if executable else 0o600 if name.endswith(".artinx") else 0o644
    info.external_attr = (stat.S_IFREG | perms) << 16
    z.writestr(info, payload, compress_type=zipfile.ZIP_DEFLATED, compresslevel=3)


def check_arch(data, cpu, path):
    if struct.unpack_from("<II", data) != (0xFEEDFACF, cpu):
        raise ValueError(f"Unexpected Mach-O architecture in {path}")


def wheels(lock, platform):
    selected = {}
    for package in tomllib.loads(lock.decode())["package"]:
        name = package["name"]
        if name not in PACKAGES or "python_full_version < '3.11'" in package.get("resolution-markers", []):
            continue
        choices = {w["url"].split("/")[-1]: w["hash"] for w in package["wheels"]}
        native = [n for n in choices if "macosx_" in n and n.endswith(platform + ".whl")
                  and ("cp312-cp312-" in n or "py3-none-" in n)]
        options = native or [n for n in choices if n.endswith("-none-any.whl")]
        if len(options) != 1 or name in selected:
            raise ValueError(f"Check locked Mac wheel selection for {name}")
        selected[name] = options[0], choices[options[0]]
    if set(selected) != PACKAGES:
        raise ValueError(f"Missing packages {PACKAGES - set(selected)}")
    return selected.values()


def runtime(z, inputs, lock, arch):
    platform, cpu = ARCHES[arch]
    prefix = "game/runtime/" + platform + "/"
    engine = inputs / "cargo" / (arch + "-apple-darwin") / "release/rmuc-sim"
    data = engine.read_bytes()
    check_arch(data, cpu, engine)
    if any(p in data for p in (b":\\Users\\", b"/Users/")):
        raise ValueError("Rebuild the Rust engine with --remap-path-prefix")
    put(z, prefix + "bin/rmuc-sim", data, True)
    source = inputs / ("python-" + arch + ".tar.gz")
    if hashlib.sha256(source.read_bytes()).hexdigest() != PYTHON[arch]:
        raise ValueError(f"Python digest mismatch for {arch}")
    with tarfile.open(source, "r:gz") as tar:
        for member in tar:
            if not member.isfile() or not member.name.startswith("python/"):
                continue
            name = member.name.removeprefix("python/")
            executable = name == "bin/python3.12"
            if not (executable or name.startswith("lib/python3.12/") or name == "lib/libpython3.12.dylib"):
                continue
            if ("/site-packages/" in name or "/__pycache__/" in name or name.endswith(".pyc")
                    or name.startswith("lib/python3.12/lib-dynload/_tkinter.")):
                continue
            content = tar.extractfile(member).read()
            if executable or name.endswith((".dylib", ".so")):
                check_arch(content, cpu, name)
            put(z, prefix + name, content, executable)
    for filename, digest in wheels(lock, platform):
        wheel = inputs / "wheels" / filename
        if "sha256:" + hashlib.sha256(wheel.read_bytes()).hexdigest() != digest:
            raise ValueError(f"Wheel digest mismatch for {filename}")
        with zipfile.ZipFile(wheel) as dep:
            for entry in dep.infolist():
                if entry.is_dir():
                    continue
                name = entry.filename
                if ".data/" in name:
                    raise ValueError(f"Review wheel layout in {filename}")
                executable = name.startswith("imageio_ffmpeg/binaries/ffmpeg-")
                content = dep.read(entry)
                if executable or name.endswith(".so"):
                    check_arch(content, cpu, name)
                put(z, prefix + "lib/python3.12/site-packages/" + name, content, executable)


def assemble(args):
    dest = args.output.resolve()
    if dest.exists():
        raise FileExistsError(dest)
    dest.parent.mkdir(exist_ok=True, parents=True)
    source = ROOT / "scripts/mac"
    with tempfile.TemporaryDirectory(dir=dest.parent) as folder, zipfile.ZipFile(args.game) as game:
        tmp = Path(folder)
        pending = tmp / dest.name
        lock = game.read("ARTINX-Soul/uv.lock")
        with zipfile.ZipFile(pending, "x") as z:
            for command in COMMANDS:
                put(z, command, (source / "launch.sh").read_bytes().replace(b"\r\n", b"\n"), True)
            put(z, "使用说明.txt", (source / "README.md").read_bytes())
            put(z, "game/scripts/mac_check.py", (source / "mac_check.py").read_bytes())
            for entry in game.infolist():
                if entry.is_dir() or not entry.filename.startswith("ARTINX-Soul/"):
                    continue
                name = entry.filename.removeprefix("ARTINX-Soul/")
                if not (name.startswith(("rmuc_arena/", "frontend/dist/", "config/", "examples/"))
                        or name in {"LICENSE", "THIRD_PARTY_NOTICES.md", "uv.lock", "room.artinx",
                                    "scripts/server.crt", "scripts/cloud-address.txt", "scripts/play_client.py",
                                    "scripts/play_local.py", "scripts/play_cloud.py", "scripts/play_lan.py"}):
                    continue
                if (name.endswith((".key", ".exe", ".dll", ".pfx", ".pyc", ".log"))
                        or name.endswith(".artinx") and name != "room.artinx"):
                    raise ValueError(name)
                data = game.read(entry)
                if name != "room.artinx" and b"PRIVATE KEY-----" in data:
                    raise ValueError(name)
                put(z, "game/" + name, data)
                if name.startswith("frontend/dist/") or name in ("scripts/server.crt", "room.artinx"):
                    path = tmp / name
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_bytes(data)
            read_invitation(tmp / "room.artinx", tmp / "scripts/server.crt")
            assets = fingerprint(tmp / "frontend/dist")
            if assets != args.assets or len(bytes.fromhex(args.engine)) != 32:
                raise ValueError("Check live client identity")
            put(z, "game/mac-version.json", json.dumps(dict(assets=assets, engine=args.engine)).encode())
            for arch in ARCHES:
                runtime(z, args.inputs, lock, arch)
        with zipfile.ZipFile(pending) as z:
            if z.testzip() is not None:
                raise ValueError("Archive integrity check failed")
        pending.rename(dest)
    print(dest, dest.stat().st_size, hashlib.sha256(dest.read_bytes()).hexdigest())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--game", type=Path, required=True, help="Verified complete team ZIP")
    parser.add_argument("--inputs", type=Path, required=True, help="Python archives, wheels and Cargo target directory")
    parser.add_argument("--assets", required=True, help="Deployed frontend fingerprint")
    parser.add_argument("--engine", required=True, help="Deployed in-game engine hash")
    parser.add_argument("--output", type=Path, required=True)
    assemble(parser.parse_args())
