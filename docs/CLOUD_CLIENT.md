# ARTINX-Soul 云端联机

## 公开版与开发目录

[公开下载](https://snowstain.github.io/Simulator/#download)的 Windows 完整版从 0.8.4 起支持在「多人联机」中输入房间密码进入云房间。无需队内邀请。登录后，在空房选机位即可创建房间。已有房间可加入、排队或观战。队内邀请仍走原有的双向 TLS。管理后台需要独立认证。

玩家入口会比对云房与本地的前端构建。如果主工作目录的开发进度领先于正式服，保留同一版本的解压目录，如 build/public-0.8.4/ARTINX-Soul/frontend/dist。开发入口只在连接云房时校验这份资源，逐个读取页面和资源并重算构建摘要。摘要必须与服务器完全相同。单人和局域网继续使用当前构建。正式玩家遇到版本不符请下载对应的完整包。

## 队内联机

1. 所有队员使用同一个 `ARTINX-Soul-Cloud.zip`。在 Windows 上完整解压，打开 `ARTINX-Soul` 文件夹，双击 **Play-ARTINX-Soul.cmd**。选择「多人联机」，点击「云房间」并输入房间密码。也可双击 **Play-Cloud.cmd** 直接进入。保留启动窗口。浏览器未自动打开时，复制窗口里的本机地址。
2. 玩家填昵称、选机位并准备，由主持人开赛。观众不要入座，开赛后点「进入观战」。点画面使用幽灵镜头，鼠标转向，WASD 移动，E 上升，Q 下降，Shift 加速，R 复位，Esc 释放鼠标。
3. 短时断线时保留原页面等待重连。房间重开后重新启动。版本不符时向主持人领取同版游戏。单人或局域网仍使用 `Play-ARTINX-Soul.cmd`。

**只把这份 ZIP 发给队友。** 包内的 `room.artinx` 是团队通行证。普通玩家和观众还需输入房间密码。每人入房时建立独立会话，分别选择机位。包内不含云房主持或裁判凭据。模型、地图、音效从本机读取，云房只传对局数据。

## 打包

使用已安装项目依赖的 Windows Python 虚拟环境，先构建与服务器相同版本的前端和引擎。由部署方提供完整的 HTTPS 房间地址（IPv4、端口和结尾斜线）、公开的服务器 PEM 证书及一份团队玩家邀请 `room.artinx`。发布包中的邀请包含协议版本行、一张团队客户端证书和配套私钥。房间密码另行提供。请在仓库之外保管邀请。

打包工具使用开发环境，游戏启动和联机直接运行 Rust。先运行 `bun run setup`，将 `$engine` 设为 `player/target/release/artinx-player.exe`，在仓库根目录中给其余 PowerShell 变量赋值后执行。输出目录必须是新目录。

```powershell
python scripts/package_cloud.py --dist frontend/dist --engine $engine --endpoint $endpoint --certificate $certificate --invitation $invitation --output $output
```

输出目录中只有 `ARTINX-Soul-Cloud.zip` 和同版的 `ARTINX-Soul` 文件夹。仅在队内传送原始 ZIP。请勿公开上传或重新压缩自己的游戏目录。若包外泄，请管理员更换房间准入凭据并向队员分发新包。
