# ARTINX-Soul 云房部署

一台 Linux 主机运行一间训练房。Rust 程序 `artinx-player --room` 在同一个进程中提供仿真、AI、主持与玩家服务。游戏页、在线客户端和队内完整版要使用同一个前端构建。

| 地址 | 服务 |
| --- | --- |
| 服务器 IPv4 的 62719 端口 | 浏览器和手机使用 HTTPS 与 WSS。下载页位于 `/soul/`。玩家输入房间密码，管理页另有账号和来源网段限制。 |
| 服务器 IPv4 的 62717 端口 | 队内完整版通过双向 TLS 连接。另需输入房间密码。 |
| 127.0.0.1 的 62717 端口 | 主持与裁判的本地管理接口。仅用于服务器本机，不对外转发。 |

## 构建与发布目录

从同一份 main 源码执行 `bun install --frozen-lockfile`、`bun run build` 和 `bun run build:phone`。服务器程序用 `cargo build --locked --release --manifest-path player/Cargo.toml` 在 Linux 上构建。网站见[介绍与下载](../website/README.md)。将以下内容放进新的发布目录。

- 根目录放可执行文件 `artinx-player`、`LICENSE` 和 `THIRD_PARTY_NOTICES.md`。
- `frontend/dist` 放完整桌面构建，包括同一次生成的 build.txt 和 release.json。手机构建放在 `frontend/phone`。
- 将网站构建输出放入 `frontend/website`。只发布下载页使用的文件。按 files.json 核对三个公开安装包，下载文件存放在 `/opt/artinx/downloads/`，文件名为 SHA-256 前 14 位、连字符和原文件名。队内包和邀请文件不得放入公开下载区。
- `scripts` 放 cloud-start.js、cloud-cache.js、android-release.json 和签名后的 desktop-release.json。

## 运行和验证

按 [systemd 模板](../scripts/artinx-room.service.in) 配置发布目录、服务端 IPv4 和允许管理的 IPv4 CIDR 网段。多个网段用逗号隔开。保留原有凭据文件的权限和路径。server.key、server.crt、players.crt、room 和 host 由 systemd 注入。room 存放玩家密码，host 分两行存放管理账号和密码。密钥、邀请文件和口令不进入源码或公开包。

切换前核对本机 `/api/host/state` 中的比赛、机位、观战和错误状态。等房间空闲再切换。保留原服务配置以备回退。重启后检查下载页、安装包分段下载、桌面和安卓版本清单、玩家登录、资源哈希和队内双向 TLS。回退时恢复原配置并重新加载和启动服务。
