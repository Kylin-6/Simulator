# ARTINX-Soul 云端联机

## 拿到个人包

1. 在 Windows 上完整解压个人 ZIP，打开 `ARTINX-Soul` 文件夹，双击 **Play-Cloud.cmd**。保留启动窗口。浏览器未自动打开时，复制窗口里的本机地址。
2. 玩家填昵称、选机位并准备，由主持人开赛。观众不要入座，开赛后点「进入观战」。点画面使用幽灵镜头，鼠标转向，WASD 移动，E 上升，Q 下降，Shift 加速，R 复位，Esc 释放鼠标。
3. 短时断线时保留原页面等待重连。房间重开后重新启动。版本不符时向主持人领取同版游戏。单人或局域网仍使用 `Play-ARTINX-Soul.cmd`。

个人 ZIP 和其中的 `room.artinx` 都包含入场凭据，请勿转发。拿到公共基础包时，把自己的 `room.artinx` 放在 `Play-Cloud.cmd` 旁边或拖到该脚本上。模型、地图、音效从本机读取。游戏地址只传对局数据，云房不向玩家开放主持台。

## 打包

使用已安装项目依赖的 Windows Python 虚拟环境，先构建与服务器相同版本的前端和引擎。由部署方提供完整的 HTTPS 房间地址（IPv4、端口和结尾斜线）、公开的服务器 PEM 证书及私有邀请目录。请在仓库之外保管邀请，目录结构为 `Player-01/room.artinx` 至 `Player-12/room.artinx`。每份邀请包含房间准入行、一张独立客户端证书和配套私钥。

在仓库根目录中给以下 PowerShell 变量赋值后执行。输出目录必须是新目录。

```powershell
python scripts/package_cloud.py --dist frontend/dist --engine $engine --endpoint $endpoint --certificate $certificate --invitations $invitations --output $output
```

默认生成 12 份，可用 `--players` 指定实际数量。只把 `Players` 中对应的一个 ZIP 私发给一人。不同 ZIP 不绑定具体机位。公共 `ARTINX-Soul-Cloud.zip` 不含入场凭据，可用于更新持有邀请的玩家。请勿分发整个输出目录、签发密钥、服务器私钥或主持端文件。
