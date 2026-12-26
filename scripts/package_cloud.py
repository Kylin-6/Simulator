"""Create a credential-free Windows game and separate one-invitation archives."""
import argparse
from pathlib import Path
import re
import shutil
import ssl
import sys
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scripts.play_cloud import cloud_destination, credentials


def read_invitations(directory, certificate, players):
    # Never copy the invitation directory, its parent, or unrelated files.
    clients = {}
    fingerprints = set()
    for index in range(1, players + 1):
        label = f"Player-{index:02d}"
        path = directory / label / "room.artinx"
        if path.is_symlink() or path.resolve().parent.parent != directory.resolve():
            raise ValueError(f"Unexpected invitation path for {label}")
        data = path.read_bytes()
        certs = re.findall(rb"-----BEGIN CERTIFICATE-----.*?-----END CERTIFICATE-----", data, re.S)
        keys = re.findall(rb"-----BEGIN (?:RSA |EC )?PRIVATE KEY-----", data)
        if len(certs) != 1 or len(keys) != 1 or data.count(b"-----BEGIN ") != 2:
            raise ValueError(f"Expected one client certificate and key for {label}")
        identity = ssl.PEM_cert_to_DER_cert(certs[0].decode("ascii"))
        if identity in fingerprints:
            raise ValueError(f"Duplicate client certificate for {label}")
        credentials(certificate, path)
        fingerprints.add(identity)
        clients[label] = data
    return clients


def archives(game, clients):
    out = game.parent
    base = out / "ARTINX-Soul-Cloud.zip"
    with zipfile.ZipFile(base, "x", zipfile.ZIP_DEFLATED, compresslevel=4) as package:
        for path in sorted(game.rglob("*")):
            if not path.is_file():
                continue
            if (path.is_symlink() or not path.resolve().is_relative_to(game.resolve()) or
                    path.suffix.lower() in {".artinx", ".key", ".pfx", ".p12", ".log", ".pyc"}):
                raise ValueError(f"Unexpected package file {path.name}")
            if path.suffix.lower() in {".crt", ".pem", ".txt", ".py", ".json", ".cmd"}:
                if b"PRIVATE KEY-----" in path.read_bytes():
                    raise ValueError(f"Private credential found in {path.name}")
            package.write(path, path.relative_to(out))
    with zipfile.ZipFile(base) as package:
        if package.testzip() is not None:
            raise ValueError("Base ZIP integrity check failed")
        entries = package.namelist()
    personal = out / "Players"
    personal.mkdir()
    name = game.name + "/room.artinx"
    for label, data in clients.items():
        target = personal / (label + ".zip")
        shutil.copyfile(base, target)
        with zipfile.ZipFile(target, "a") as package:
            package.writestr(name, data)
        with zipfile.ZipFile(target) as package:
            if package.namelist() != [*entries, name] or package.read(name) != data:
                raise ValueError(f"Personal ZIP integrity check failed for {label}")


def main():
    from package_full import assemble
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", type=Path, default=ROOT / "frontend/dist")
    parser.add_argument("--engine", type=Path, required=True)
    parser.add_argument("--endpoint", required=True)
    parser.add_argument("--certificate", type=Path, required=True)
    parser.add_argument("--invitations", type=Path, required=True)
    parser.add_argument("--players", type=int, default=12)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    cloud_destination(args.endpoint)
    out = args.output.resolve()
    if out.exists() or args.players < 1:
        parser.error("Choose a fresh output directory and at least one player.")
    cert = args.certificate.read_bytes().strip()
    if not re.fullmatch(rb"-----BEGIN CERTIFICATE-----[A-Za-z0-9+/=\r\n]+-----END CERTIFICATE-----", cert):
        parser.error("Provide only the public server certificate in PEM format.")
    clients = read_invitations(args.invitations, args.certificate, args.players)
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent) as staging:
        game = Path(staging) / "release/ARTINX-Soul"
        assemble(args.dist.resolve(), args.engine.resolve(), game)
        for name in ("Play-Cloud.cmd", "scripts/play_cloud.py", "docs/CLOUD_CLIENT.md"):
            shutil.copyfile(ROOT / name, game / name)
        (game / "scripts/server.crt").write_bytes(cert + b"\n")
        (game / "scripts/cloud-address.txt").write_text(args.endpoint + "\n", encoding="ascii")
        (game / "联机说明.txt").write_text(
            "请把压缩包完整解压，双击 Play-Cloud.cmd 并保持窗口开启。\n"
            "玩家选择机位并准备。观众不占机位，开赛后点「进入观战」。\n"
            "单人或局域网请打开 Play-ARTINX-Soul.cmd。\n"
            "个人包和 room.artinx 含有专属邀请，请勿转发。公共包需要另领邀请。\n",
            encoding="utf-8-sig")
        archives(game, clients)
        game.parent.rename(out)
    print(out / "ARTINX-Soul-Cloud.zip")
    print(f"{len(clients)} private archives in {out / 'Players'}")


if __name__ == "__main__":
    main()
