"""Offline check for a fully extracted Mac edition. No session or credential output."""
from pathlib import Path
import json
import platform
import sys

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
from rmuc_arena.engine import Match
from rmuc_arena.lan_assets import fingerprint
from rmuc_arena.server import create_app
from scripts.play_client import installed_cloud


def main():
    expected = json.loads((root / "mac-version.json").read_text("ascii"))
    print("运行环境", platform.machine(), sys.version.split()[0])
    if fingerprint(root / "frontend/dist") != expected["assets"]:
        raise SystemExit("场地资源与版本不匹配，请重新解压原始 ZIP。")
    print("场地、模型和界面校验通过")
    if not installed_cloud(root):
        raise SystemExit("缺少云房配置，请重新解压队内版本。")
    print("已读取队内通行证")
    with Match() as match:
        if match.snapshot()["engine_hash"] != expected["engine"]:
            raise SystemExit("引擎与规则版本不匹配。")
    print("本机仿真引擎正常。离线自检完成，未连接云房。")


if __name__ == "__main__":
    main()
