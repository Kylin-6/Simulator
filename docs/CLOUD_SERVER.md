# ARTINX-Soul 云端训练房

云服务负责登录、静态资源、版本检查、排队、分配托管电脑和转发消息。桌面完整版通过现有双向 TLS 入口主动连接，机位、仿真、AI、裁判和回放都在托管电脑。手机可使用队友主动开启的单局托管。托管电脑不需要公网地址或额外开放端口。[局域网开房](LAN.md)沿用原来的启动器。

同步更新云服务、桌面完整版和网页资源。桌面端和云端都要包含 `rmuc_arena/cloud_relay.py`，桌面端还需要 `rmuc_arena/desktop_relay.py`、本机引擎及内置策略。手机页面用 `bunx vite build --config frontend/vite.config.ts --mode phone` 生成到 `frontend/phone`，与 `frontend/dist` 一起发布。云端只从配置读取机体和规则表，不启动仿真和 AI 进程。下方 Rust 构建供本机运行集成测试时使用。

仅向可信队友分发托管权限。托管电脑能读取对局输入并决定比赛结果。云端用独立标识转发会话，不向托管电脑发送其他用户的登录凭据。各席位的画面和输入独立转发，电脑上行带宽会随人数增加。

## 登录与观战

| 用途 | 入口 | 权限 |
| --- | --- | --- |
| 浏览器玩家与观众 | `https://<服务器 IPv4>:62719/` | 输入房间密码，登录后按需加载资源。 |
| 主持与裁判 | `https://<服务器 IPv4>:62719/host` | 限定管理来源地址，账号密码登录，不需要 SSH。可复制玩家地址。 |
| 队内客户端 | TCP 62717 | 保留双向 TLS，客户端证书用于连接。玩家和观众都要手动输入房间密码。 |
| 本机维护 | `127.0.0.1:62717` | 保留回环主持台，只供受信任的本机管理员使用。 |

队员在玩家入口自助开房、排队和开赛，见[队内联机](CLOUD_CLIENT.md)。同一服务仅运行一个房间，保持单进程。管理页默认观众，显示服务器整体 CPU、内存、机位和观战占用。机位包含断线保留的玩家。管理观战不占观战席。在「观众 → 打开战场画面 → 第一视角」选择机位或切换全屏。切到「裁判」后可在正式比赛中操作。

管理与玩家会话独立，有效期 8 小时，服务重启后重新登录。请限制管理来源，尤其是管理员与玩家使用相同密码时。同一公网 IP 下的设备共用来源限制。浏览器需要信任与服务器 IP 匹配的证书。禁止公开回环维护端口。公网不提供完整回放或代码上传。

## 准备发布目录

从 `linux` 分支检出新的发布目录，使用普通构建账户，准备 Git、uv、Python 3.12、稳定版 Rust 和 C 链接器。检查构建包含 `index.html`、`client.html`、`host.html` 和 `assets/referee.html`。使用源码时，在开发机先执行 `bun install --frozen-lockfile` 和 `bun run build`，再带上同一批 `frontend/dist`。请勿覆盖正在使用的目录。

```sh
git clone --single-branch --branch linux https://github.com/SnowStain/Simulator.git ARTINX-Soul-Cloud
cd ARTINX-Soul-Cloud
uv venv --python 3.12 venv
uv export --locked --extra cloud --no-dev --no-emit-project --output-file venv/requirements.txt
uv pip sync --python venv/bin/python --require-hashes venv/requirements.txt
cargo build --locked --release --jobs 1 --manifest-path simulation/Cargo.toml
venv/bin/python -B -m unittest tests.test_cloud_room
```

将完整目录放在服务用户可以读取的固定位置，例如 `/opt/artinx/releases/` 下按版本分别存放。虚拟环境应在最终路径创建。准备名为 `artinx` 的无特权用户和同名组，发布目录由管理账户维护。另建 `/var/lib/artinx/room` 供服务用户读写，新对局回放保存在托管电脑用户数据目录的 `.arena_data/cloud-host/matches/replays/` 下。

## 证书和邀请

管理员单独管理下列文件，放在服务器的 `/etc/artinx/` 中。模板通过 systemd 的 `LoadCredential` 传入。限制源文件仅管理员可读。不要将这些文件或玩家邀请提交到 Git。

| 文件 | 用途 |
| --- | --- |
| `server.crt` 和 `server.key` | 服务端证书链和配套私钥。客户端只随附信任用的公开证书。 |
| `players.crt` | 用于验证玩家证书的签发机构公开证书。签发私钥留在管理端。 |
| `room` | 一行玩家密码。浏览器与客户端按原样提交，区分大小写。 |
| `host` | 两行，第一行是管理员账号，第二行是密码。 |

全队使用同一份[完整联机包](CLOUD_CLIENT.md)。房间密码不写进包里。证书、玩家签发机构、引擎或前端发生变化时，同步更新联机包。

## 启动与更新

使用 [systemd 模板](../scripts/artinx-room.service.in)。把 `@RELEASE@` 替换为发布目录的绝对路径、`@ROOM_IP@` 换成网卡上的对外 IPv4、`@HOST_NETWORKS@` 换成逗号分隔的管理来源 IPv4 网段。单个地址用 /32。保存为 `/etc/systemd/system/artinx-room.service`，在系统防火墙和云安全组中放行 TCP 62717 与 62719。

```sh
systemd-analyze verify /etc/systemd/system/artinx-room.service
systemctl daemon-reload
systemctl enable --now artinx-room.service
systemctl is-active artinx-room.service
curl --noproxy '*' --fail http://127.0.0.1:62717/api/host/state
```

更新时先构建新版本并保存旧服务配置。待房间回到备战且没有玩家，确认回放已保存，再切换模板中的发布目录，执行 `systemctl daemon-reload` 和 `systemctl restart artinx-room.service`。保留用户数据目录、证书、房间口令和旧发布目录。检查本机主持状态、匹配版本的客户端进房、开赛和回放。失败时恢复旧配置，重新加载并重启，玩家改用匹配的旧客户端。
