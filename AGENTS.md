# 项目文档导航

调整界面、软件视觉、交互文案、动效或三维灯光时，先查 [ARTINX 视觉与文案规范](docs/ARTINX_VIS.md)。近期改动和验证范围见[项目工作日志](docs/WORKLOG.md)。

## 本地试玩

- Windows 主工作目录为 `E:\ARTINX\Project\ARTINX_Soul`。修改游戏后，在这里执行 `bun scripts/prepare_play.cjs`，并通过 `Play-ARTINX-Soul.cmd --no-open --port 0` 核对实际启动版本。交付前完成构建，用户双击根目录的 `Play-ARTINX-Soul.cmd` 即可试玩。
- 测试使用隔离数据目录，结束后清理本次产生的临时文件。保留玩家存档、回放、发布包及本地构建工具。
