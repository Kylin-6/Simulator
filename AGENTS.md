# 项目文档导航

调整界面、软件视觉、交互文案、动效或三维灯光时，先查 [ARTINX 视觉与文案规范](docs/ARTINX_VIS.md)。近期改动和验证范围见[项目工作日志](docs/WORKLOG.md)。

## 本地试玩

- Windows 主工作目录为 `E:\ARTINX\Project\ARTINX_Soul`。修改游戏后，在这里执行 `bun scripts/prepare_play.cjs`，并通过 `Play-ARTINX-Soul.cmd --no-open --port 0` 核对实际启动版本。交付前完成构建，用户双击根目录的 `Play-ARTINX-Soul.cmd` 即可试玩。
- 测试使用隔离数据目录，结束后清理本次产生的临时文件。保留玩家存档、回放、发布包及本地构建工具。

## 正式发布

- 每次发布游戏版本时，同步发布包含当轮全部适用更新的 Android 完整安装包。按 [Android 构建和验收](docs/ANDROID.md) 递增版本号，沿用原签名，从相同发布源码全量重建前端、资源和离线 WASM。禁止复用旧 APK。
- 按[发布流程](website/README.md)把四个安装包、网页游戏和两份版本清单一起发布到 GitHub Releases。官网仅发布到 GitHub Pages，云房主机只部署联机服务。所有公开版均须以普通玩家身份建房、加入、退出并确认清场。实测下载摘要、版本提示、覆盖升级和离线开赛。保留旧包和玩家数据。有未验证项须明确说明。
