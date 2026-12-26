"""Open the packaged training room using local assets and one personal invitation."""
import argparse
import asyncio
from pathlib import Path
import socket
import ssl
import sys
import webbrowser

import uvicorn
from fastapi import HTTPException

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scripts.play_client import JoinRoom, cloud_destination, create_player


def credentials(certificate: Path, invitation: Path):
    if not invitation.is_file():
        raise ValueError("未找到个人邀请。请解压自己的联机包，或把 room.artinx 拖到 Play-Cloud.cmd。")
    with invitation.open("rb") as stream:
        header = stream.readline(96).strip()
    tag, _, code = header.partition(b" ")
    if tag != b"ARTINX-ROOM-1" or not 1 <= len(code) <= 64 or not all(33 <= c <= 126 for c in code):
        raise ValueError("邀请文件无法识别，请重新领取。")
    # Use only the room's public trust anchor, never the system-wide CA list.
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    tls.minimum_version = ssl.TLSVersion.TLSv1_2
    tls.load_verify_locations(cafile=str(certificate))
    tls.load_cert_chain(str(invitation), password=b"")
    return tls, code.decode("ascii")


async def run(invitation: Path, no_open: bool):
    assets = ROOT / "frontend/dist"
    if not (assets / "index.html").is_file():
        raise ValueError("游戏资源缺失，请先完整解压联机包。")
    endpoint = (ROOT / "scripts/cloud-address.txt").read_text("ascii").strip()
    cloud_destination(endpoint)
    tls, code = credentials(ROOT / "scripts/server.crt", invitation)
    print("正在连接训练房并校验本机资源…", flush=True)
    app = create_player(assets, context=tls, cloud_endpoint=endpoint)
    await app.state.join(JoinRoom(url=endpoint, code=code))
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        listener.listen()
        url = f"http://127.0.0.1:{listener.getsockname()[1]}/"
        server = uvicorn.Server(uvicorn.Config(
            app, log_level="warning", access_log=False, proxy_headers=False,
            ws_per_message_deflate=False, ws_max_size=16384, ws_max_queue=4))
        task = asyncio.create_task(server.serve(sockets=[listener]))
        while not server.started and not task.done():
            await asyncio.sleep(.05)
        if server.started:
            print(url, flush=True)
            if not no_open:
                print("请保留此窗口。若没有自动打开游戏，请在浏览器中打开上方本机地址。按 Ctrl+C 结束连接。")
                await asyncio.to_thread(webbrowser.open, url)
        await task


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("invitation", nargs="?", type=Path, default=ROOT / "room.artinx")
    parser.add_argument("--no-open", action="store_true")
    args = parser.parse_args()
    try:
        asyncio.run(run(args.invitation, args.no_open))
    except HTTPException as error:
        print("房间拒绝了邀请，请向主持人领取最新联机包。" if error.status_code == 403 else error.detail)
        raise SystemExit(1)
    except OSError:
        print("无法读取联机文件或建立连接。请检查完整解压、邀请文件、电脑时间和网络。")
        raise SystemExit(1)
    except ValueError as error:
        print(error)
        raise SystemExit(1)
    except KeyboardInterrupt:
        print("已断开训练房连接。")
