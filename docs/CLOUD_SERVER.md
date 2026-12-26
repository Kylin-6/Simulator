# ARTINX-Soul 云端训练房

一台 Linux 主机运行一间房。仿真、AI、命中、比分、机位和回放都在服务端。玩家使用与服务器同版的完整客户端，地图、模型、声音和画面在本机加载。[局域网开房](LAN.md)仍使用原来的启动器。

## 两个入口

| 用途 | 监听地址 | 权限 |
| --- | --- | --- |
| 玩家与观众 | `ARTINX_ROOM_IP` 指定的 IPv4，TCP 62717 | HTTPS 和 WSS。要求双向 TLS、房间口令和同源校验。只传房间和对局数据。 |
| 主持与裁判 | `127.0.0.1:62717` | 仅允许服务器本机回环连接。主持人通过 SSH 端口转发使用，不能入座或驾驶。 |

这套入口要求服务器网卡可以直接绑定玩家连接的 IPv4，证书中的 IP、客户端预设地址与之相同。不能使用通配地址。不要将回环管理端口转发至公网，不在前面挂反向代理。玩家接口不提供静态资源、完整回放、代码上传或主持权限。没有房间证书的浏览器直接访问公网地址会失败。

## 准备发布目录

从 `linux` 分支检出新的发布目录，使用普通构建账户，准备 Git、uv、Python 3.12、稳定版 Rust 和 C 链接器。该分支已含构建好的三个网页入口。若使用 `main`，在开发机先执行 `bun install --frozen-lockfile` 和 `bun run build`，再带上同一批 `frontend/dist`。请勿覆盖正在使用的目录。

```sh
git clone --single-branch --branch linux https://github.com/SnowStain/Simulator.git ARTINX-Soul-Cloud
cd ARTINX-Soul-Cloud
uv venv --python 3.12 venv
uv export --locked --no-dev --no-emit-project --output-file venv/requirements.txt
uv pip sync --python venv/bin/python --require-hashes venv/requirements.txt
cargo build --locked --release --jobs 1 --manifest-path simulation/Cargo.toml
venv/bin/python -B -m unittest tests.test_cloud_room
```

将完整目录放在服务用户可以读取的固定位置，例如 `/opt/artinx/releases/` 下按版本分别存放。虚拟环境应在最终路径创建。准备名为 `artinx` 的无特权用户和同名组，发布目录由管理账户维护。另建 `/var/lib/artinx/room` 供服务用户读写，回放保存在 `cup-data/replays/` 下。

## 证书和邀请

管理员单独管理下列文件，放在服务器的 `/etc/artinx/` 中。模板通过 systemd 的 `LoadCredential` 传入。限制源文件仅管理员可读。不要将这些文件或玩家邀请提交到 Git。

| 文件 | 用途 |
| --- | --- |
| `server.crt` 和 `server.key` | 服务端证书链和配套私钥。客户端只随附信任用的公开证书。 |
| `players.crt` | 用于验证玩家证书的签发机构公开证书。签发私钥留在管理端。 |
| `room` | 与团队通行证首行一致的 8 位随机数字邀请码。保留前导零。玩家还必须持有有效客户端证书。 |

全队使用同一份[完整联机包](CLOUD_CLIENT.md)，其中包含一份团队玩家邀请。只把 ZIP 发给队友。每次加入都建立独立会话，分别选择机位或观战。分享此包即授予玩家和观众入场权限，不包含云房主持或裁判权限。若更换服务端证书、房间口令或玩家签发机构，需同步更新联机包。服务重启会让旧的房间会话失效。

## 启动与更新

使用 [systemd 模板](../scripts/artinx-room.service.in)，把全部 `@RELEASE@` 替换为新发布目录的绝对路径，把 `@ROOM_IP@` 替换为本机对外 IPv4，保存为 `/etc/systemd/system/artinx-room.service`。在服务器上以管理权限核对后首次启动。

```sh
systemd-analyze verify /etc/systemd/system/artinx-room.service
systemctl daemon-reload
systemctl enable --now artinx-room.service
systemctl is-active artinx-room.service
curl --noproxy '*' --fail http://127.0.0.1:62717/api/host/state
```

主持电脑连接 SSH 时只绑定本机回环，例如在配置好 `SSH_DESTINATION` 为实际 SSH 目标后执行以下命令，保留窗口。

```sh
ssh -N -T -o ExitOnForwardFailure=yes -L 127.0.0.1:62717:127.0.0.1:62717 "$SSH_DESTINATION"
```

打开[本机主持台](http://127.0.0.1:62717/)。玩家入座并准备后，由主持人开赛。未入座的人可以在比赛中加入观战。管理端可以选择观众或裁判。服务器上能访问该回环端口的本地用户也能主持，请只给可信管理员系统登录权限。

更新时先构建新版本并保存旧服务配置。待房间回到备战且没有玩家，确认回放已保存，再切换模板中的发布目录，执行 `systemctl daemon-reload` 和 `systemctl restart artinx-room.service`。保留用户数据目录、证书、房间口令和旧发布目录。检查本机主持状态、匹配版本的客户端进房、开赛和回放。失败时恢复旧配置，重新加载并重启，玩家改用匹配的旧客户端。
