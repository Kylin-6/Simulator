# ARTINX-Soul 云端联机

## 队内联机

### 哪台电脑运行比赛

- 桌面完整版自己创建时，由本机运行仿真和 AI。创建前会提示本机负载和掉线影响。请保留启动窗口，避免电脑休眠。
- 手机浏览器和安卓云房间可以当房主。先让一位队友从桌面完整版进入云房间，点「开启托管」并确认。手机看到创建入口后，可以用玩家、裁判或观众身份创建，仍由手机房主决定何时开赛。托管电脑不占机位，也能一起玩。
- 托管仅授权一间房。等待期间可点「关闭托管」。房间释放后自动结束授权。没有托管电脑时，手机仍能加入和观战。电脑上的普通浏览器与线上轻量版仅支持加入和观战。
- 托管电脑网络中断后，检测到断线时暂停仿真，保留 30 秒重连时间。请保持程序运行。退出程序后无法恢复内存中的比赛。房主换人不会迁移仿真。完整回放保存在托管电脑的用户数据目录 `.arena_data/cloud-host/matches/replays/`。

### 进入房间

1. 浏览器打开主持人提供的 HTTPS 玩家地址，输入房间密码。使用队内完整版时，按下表完整解压并双击主菜单入口，选择「多人联机 → 云房间」，或直接打开云房入口，输入同一密码。密码区分大小写。客户端运行期间保留启动窗口。
2. 空闲时可点「以裁判创建」「以观众创建」，或选择玩家机位点「创建」。裁判和观众不占玩家机位，至少一名玩家入座且全员准备后由房主开赛。设 1 个裁判席、4 个观众席。主持房主可在有空位时切换观众与裁判。备战时房主可点「开放裁判席」让其他队员入席。有房时可加入机位或点「排队创建」。同时只能开一间，同时创建时后到者自动排队。全员准备后由房主点「开始比赛」。房主退席后下一位玩家接任。比赛结束或空房时依次给队首 45 秒创建，断线超过 45 秒释放排位。观战期间保留排位，加入现有机位自动退队。
3. 观战时选择「第一视角」和机位。地面车可看准星、弹量、热量、血量、底盘功率和超电，6 号位可以切换三侧机库云台并查看无人机状态。观众不能驾驶或下达指令。
4. 短时断线时保留原页面等待重连。房间重开后重新登录。版本不符时向主持人领取同版游戏。单人和局域网加入使用主菜单。

| 平台 | 完整包 | 主菜单 | 云房直达 |
| --- | --- | --- | --- |
| Windows | `ARTINX-Soul-Cloud.zip` | `Play-ARTINX-Soul.cmd` | `Play-Cloud.cmd` |
| macOS 12 及以上，Apple 芯片和 Intel | `ARTINX-Soul-Mac.zip` | `Play-ARTINX-Soul.command` | `Play-Cloud.command` |

Mac 请用访达解压至可写文件夹，保留 `game` 目录。可先运行 `Check.command` 离线核对资源和引擎。局域网专职主持使用 `Host-ARTINX-Soul.command`。当前包未经 Apple 开发者 ID 签名或公证。详见 [Mac 启动说明](../scripts/mac/README.md)。

**只把这份 ZIP 发给队友。** 包内的 `room.artinx` 包含团队客户端证书和私钥。打包时会移除旧邀请码，房间密码由主持人另行提供。每次登录建立独立会话。队内包使用本机资源，直接用浏览器登录时从服务器加载资源。

## 打包

使用已安装项目依赖的 Windows Python 虚拟环境，先构建与服务器相同版本的前端和引擎。由部署方提供完整的 HTTPS 房间地址（IPv4、端口和结尾斜线）、公开的服务器 PEM 证书及一份团队玩家邀请 `room.artinx`。邀请包含房间准入行、一张团队客户端证书和配套私钥。请在仓库之外保管邀请。

在仓库根目录中给以下 PowerShell 变量赋值后执行。输出目录必须是新目录。

```powershell
python scripts/package_cloud.py --dist frontend/dist --engine $engine --endpoint $endpoint --certificate $certificate --invitation $invitation --output $output
```

输出目录中只有 `ARTINX-Soul-Cloud.zip` 和同版的 `ARTINX-Soul` 文件夹。仅在队内传送原始 ZIP。请勿公开上传或重新压缩自己的游戏目录。若包外泄，请管理员更换房间准入凭据并向队员分发新包。

### Mac 完整包

从同版原始队内 ZIP 提取游戏文件和玩家邀请。使用同一 Git 版本的 Rust 源码和配置，以 macOS 12 为最低目标构建两套 release 引擎。将两个目标的 Cargo 输出放在输入目录的 `cargo/{aarch64,x86_64}-apple-darwin/release/rmuc-sim`，编译时用 `--remap-path-prefix` 排除个人目录。输入目录还需要 `python-aarch64.tar.gz`、`python-x86_64.tar.gz` 和 `wheels/`。运行时版本和校验值见 [打包脚本](../scripts/package_mac.py)，依赖包按同版 `uv.lock` 选择。分别提供已部署玩家资源指纹和对局快照中的 `engine_hash`。

```powershell
python scripts/package_mac.py --game $teamZip --inputs $inputs --assets $assets --engine $engineHash --output $macZip
```
