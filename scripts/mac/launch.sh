#!/bin/sh
set -eu
cd "$(dirname "$0")/game"
export RMUC_USER_DATA="$HOME/Library/Application Support/ARTINX-Soul/Game"
case "${0##*/}" in
    Play-ARTINX-Soul.command) set -- --open ;;
    Play-Cloud.command) set -- --cloud ;;
    Host-ARTINX-Soul.command) set -- --dedicated --open ;;
    Check.command) test -s frontend/dist/build.txt && test -x ./artinx-player && echo "ARTINX-Soul 游戏文件已就绪"; exit ;;
    *) exit 1 ;;
esac
exec ./artinx-player "$@"
