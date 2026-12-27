"""Bundle a matched game and two native macOS runtimes in one Finder ZIP."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import stat
import struct
import zipfile



ROOT = Path(__file__).resolve().parents[1]
TITLE = "ARTINX-Soul-Mac/"
ARCHES = {"aarch64": ("arm64", 0x0100000C), "x86_64": ("x86_64", 0x01000007)}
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


def assemble():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("team", type=Path, help="Private Windows Cloud ZIP from this build")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    dest = args.output / "ARTINX-Soul-Mac.zip"
    builds = []
    for arch, (_, cpu) in ARCHES.items():
        path = ROOT / "player/target" / f"{arch}-apple-darwin" / "release/artinx-player"
        data = path.read_bytes()
        check_arch(data, cpu, path)
        builds.append((cpu, data))
    header = struct.pack(">II", 0xCAFEBABE, 2)
    body = bytearray()
    for cpu, data in builds:
        offset = (len(body) + 16383) & ~16383 if body else 16384
        body.extend(bytes(offset - len(body)))
        header += struct.pack(">IIIII", cpu, struct.unpack_from("<I", data, 8)[0], offset, len(data), 14)
        body.extend(data)
    body[:len(header)] = header
    with zipfile.ZipFile(dest, "x") as z, zipfile.ZipFile(args.team) as team:
        for cmd in COMMANDS:
            put(z, cmd, (ROOT/"scripts/mac/launch.sh").read_bytes(), True)
        put(z, "game/artinx-player", body, True)
        assert team.read("ARTINX-Soul/frontend/dist/build.txt") == (ROOT/"frontend/dist/build.txt").read_bytes()
        for item in team.namelist():
            name = item.removeprefix("ARTINX-Soul/")
            if name.startswith("frontend/dist/") or name in ("scripts/cloud-address.txt", "scripts/server.crt",
                    "room.artinx", "LICENSE", "THIRD_PARTY_NOTICES.md", "docs/CLOUD_CLIENT.md"):
                put(z, "game/"+name, team.read(item))
    print(dest, hashlib.sha256(dest.read_bytes()).hexdigest())


if __name__ == "__main__":
    assemble()
