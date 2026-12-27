#!/bin/sh
# One self-contained game for Apple Silicon and Intel. No installer or network bootstrap.
set -eu
PATH=/usr/bin:/bin:/usr/sbin:/sbin
export PATH
cd -P "$(dirname "$0")/game"
case "$(uname -m)" in
    arm64) platform=arm64 ;;
    x86_64) platform=x86_64 ;;
    *) echo "需要 Apple 芯片或 Intel 64 位 Mac。"; exit 1 ;;
esac
runtime="$PWD/runtime/$platform"
python="$runtime/bin/python3.12"
export RMUC_RESOURCE_ROOT="$PWD"
export RMUC_SIM_BINARY="$runtime/bin/rmuc-sim"
export RMUC_STRATEGY_UPDATES=0
export RMUC_USER_DATA="$PWD/.arena_data"
if [ ! -x "$python" ] || [ ! -x "$RMUC_SIM_BINARY" ]; then
    echo "没有找到可执行的 Mac 运行环境，请用访达重新完整解压原始 ZIP。"
    exit 1
fi
echo "ARTINX-Soul · macOS · $platform"
echo "游戏期间保留此窗口。退出时按 Control+C。"
case "${0##*/}" in
    Play-ARTINX-Soul.command) set -- scripts/play_local.py --open ;;
    Play-Cloud.command) set -- scripts/play_cloud.py ;;
    Host-ARTINX-Soul.command) set -- scripts/play_lan.py --dedicated --open ;;
    Check.command) set -- scripts/mac_check.py ;;
    *) echo "请保留启动文件原名。"; exit 1 ;;
esac
exec "$python" -I -B -X utf8 "$@"
