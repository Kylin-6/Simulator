# ARTINX-Soul 介绍与下载

公网入口为 [游戏介绍](https://111.170.46.186:62719/soul/) 和 [下载区](https://111.170.46.186:62719/soul/#download)。与云房共用 HTTPS 证书。当前证书由项目自行签发，未配置受信任证书的浏览器会告警。

页面引用游戏的 Mark、Signature、Wordmark 和 Orbit。机体只展示南京理工大学主动悬挂步兵、华东理工大学 ORIGIN 串联腿平衡步兵、东北大学 TDT 四轴越隧哨兵。每台机体都显示学校及「GPT6.3 Astra 识图生成」。实录图使用当前工作区 build/phone 下的 drive.png、offline.png 和 rooms.png。

在项目根目录执行以下命令。先按 scripts/online/README.md 打包，输出放在 build/relaunch/online。Android 包使用与线上版本相同的签名。仅打包线上版，不要上传队内完整版及其证书。

```powershell
New-Item -ItemType Directory -Force build/site
node website/render.cjs
bun website/build.tsx "build/relaunch/online/ARTINX-Soul-mobile.9.apk" "build/relaunch/online"
```

发布目录为云房服务的 frontend/website，仅部署 simulation/src/player/cloud.rs 中明确列出的页面、脚本、样式、图片、第三方声明 notices.txt 和 files.json。上传前逐项核对 files.json 的 SHA-256。文件本体放在 /opt/artinx/downloads 下，文件名由摘要前 14 位、短横线和原文件名组成。服务启动时读取清单，换版时保留前一发布目录和旧文件，待切换完成后检查网站、三个下载链接的 HTTP Range 响应及云房登录。

安卓 App 从云房入口访问 /api/room/android/release.json，按 AndroidManifest.xml 中 package、versionCode、versionName 发布版本信息。桌面和 Android 的「是」按钮仍只显示提示，未绑定下载或安装。
