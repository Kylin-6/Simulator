"""Create one complete Windows game with a shared team player invitation."""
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


def read_invitation(path, certificate):
    # Accept just a room header, one client certificate and its matching key.
    if path.is_symlink():
        raise ValueError("Supply the team invitation file directly.")
    data = path.read_bytes()
    body = data.partition(b"\n")[2]
    pem = re.compile(rb"-----BEGIN (CERTIFICATE|(?:RSA |EC )?PRIVATE KEY)-----"
                     rb"[A-Za-z0-9+/=\r\n]+-----END \1-----")
    parts = list(pem.finditer(body))
    certs = [p.group() for p in parts if p[1] == b"CERTIFICATE"]
    if len(parts) != 2 or len(certs) != 1 or pem.sub(b"", body).strip():
        raise ValueError("Expected only a team client certificate and its private key.")
    if ssl.PEM_cert_to_DER_cert(certs[0].decode("ascii")) == ssl.PEM_cert_to_DER_cert(certificate.read_text("ascii")):
        raise ValueError("Never package a server credential.")
    credentials(certificate, path)
    # Keep the certificate and key, never redistribute a legacy room code.
    return b"ARTINX-ROOM-2\n" + body


def archive(game, invitation):
    out = game.parent
    base = out / "ARTINX-Soul-Cloud.zip"
    name = game.name + "/room.artinx"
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
        with (game / "room.artinx").open("xb") as stream:
            stream.write(invitation)
        package.writestr(name, invitation)
    with zipfile.ZipFile(base) as package:
        if package.testzip() is not None or package.read(name) != invitation:
            raise ValueError("Cloud ZIP integrity check failed")


def main():
    from package_full import assemble
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", type=Path, default=ROOT / "frontend/dist")
    parser.add_argument("--engine", type=Path, required=True)
    parser.add_argument("--endpoint", required=True)
    parser.add_argument("--certificate", type=Path, required=True)
    parser.add_argument("--invitation", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    cloud_destination(args.endpoint)
    out = args.output.resolve()
    if out.exists():
        parser.error("Choose a fresh output directory.")
    cert = args.certificate.read_bytes().strip()
    if not re.fullmatch(rb"-----BEGIN CERTIFICATE-----[A-Za-z0-9+/=\r\n]+-----END CERTIFICATE-----", cert):
        parser.error("Provide only the public server certificate in PEM format.")
    invitation = read_invitation(args.invitation, args.certificate)
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out.parent) as staging:
        game = Path(staging) / "release/ARTINX-Soul"
        assemble(args.dist.resolve(), args.engine.resolve(), game)
        for name in ("Play-Cloud.cmd", "scripts/play_cloud.py", "docs/CLOUD_CLIENT.md"):
            shutil.copyfile(ROOT / name, game / name)
        (game / "scripts/server.crt").write_bytes(cert + b"\n")
        (game / "scripts/cloud-address.txt").write_text(args.endpoint + "\n", encoding="ascii")
        (game / "联机说明.txt").write_text(
            "完整解压后双击 Play-ARTINX-Soul.cmd，选择「多人联机」，点击云房间并输入房间密码。\n"
            "也可双击 Play-Cloud.cmd 直达云房。游戏期间请保持窗口开启。\n"
            "空闲时以裁判、观众或玩家创建房间，全员准备后房主开赛。已有房间时可加入或排队创建，观战保留排位。\n"
            "单人或局域网请打开 Play-ARTINX-Soul.cmd。\n"
            "所有队员使用相同的包，密码请向主持人领取。只把此包发给队友。\n",
            encoding="utf-8-sig")
        archive(game, invitation)
        game.parent.rename(out)
    print(out / "ARTINX-Soul-Cloud.zip")


if __name__ == "__main__":
    main()
