# GitHub Pages 发布

[游戏官网](https://snowstain.github.io/Simulator/) · [浏览器单人训练](https://snowstain.github.io/Simulator/play/) · [发布工作流](https://github.com/SnowStain/Simulator/actions/workflows/pages.yml)

## 从 GitHub 网页发布

仓库的 **Settings → Pages → Build and deployment → Source** 选 **GitHub Actions**。只需设置一次。

- **只更新网页或重新部署**　把网页改动合入 main，在 Actions 里打开「发布网页版」，点 Run workflow，选择 main，再点 Run workflow。看到 deploy 成功后，从该次运行的 github-pages 链接打开官网。
- **发布新的游戏版本**　从同一份发布源码构建游戏和全新签名的 Android 完整安装包，递增安卓版本号。按[云房发布流程](README.md)核验四个公开文件，同步更新云房、下载页和安卓版本接口。GitHub 的 Releases → Draft a new release 里选择对应提交，标签为小写 v 加桌面版本号，例如 v0.8.3。一次上传四个公开文件，核对摘要再点 Publish release。正式版发布会触发同一工作流。预发布版和草稿不会更新官网。

| 下载项 | GitHub Release 附件 |
| --- | --- |
| Windows 单人和局域网 | `ARTINX-Soul.zip` |
| Windows 云房 | `ARTINX-Soul-Online.exe` |
| macOS 云房 | `ARTINX-Soul-Online.app.zip` |
| Android | `ARTINX-Soul-mobile.<versionCode>.apk`，使用 [android-release.json](../scripts/android-release.json) 的数值 |

附件来自公开下载区。队内完整版、邀请文件、证书、口令、存档和测试目录均不上传。构建时校验 Release 状态、版本、文件名、大小、下载地址和 SHA-256 字段。页面显示的摘要取自 GitHub 返回的附件记录。发布者仍需和本地签名成品逐项核对。

## 构建和验证

在项目根目录执行，使用 Node.js 22.12 或更高的 22.x、Bun 1.3.14、Git 与 Rust stable。

```sh
bun install --frozen-lockfile
rustup target add wasm32-unknown-unknown
bun run build:pages
node scripts/website_smoke.cjs
python -m http.server 65424 --bind 127.0.0.1 --directory build/pages
```

检查单人训练时，在另一个终端运行 `node scripts/web_play_smoke.cjs http://127.0.0.1:65424/play/`。Windows 默认使用 Edge，其他系统需要安装 Playwright Chromium。支持将测试地址替换为公开地址。可用 `bun website/pages.tsx <Release-API-JSON文件路径>` 单独生成首页。此 JSON 须来自 GitHub 的正式版 Release 接口。

`build/pages/` 只包含官网和 `play/` 下的静态游戏。游戏使用 Web Worker 与项目已有的 Rust WebAssembly 引擎，单人训练不依赖本地服务或登录，不记录回放。手机请横屏。云房间由独立的服务器提供，密码和联机数据不会交给 GitHub Pages。
