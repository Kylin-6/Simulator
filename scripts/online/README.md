# ARTINX-Soul 线上版试用

线上版只负责云房间。Windows 和 Mac 使用同一个 HTTPS 玩家入口。此轻量版可以加入和观战。创建房间或为手机托管需要桌面完整版，由完整版运行仿真和 AI。轻量版包含 Electron 和公共证书指纹，不携带 Python、团队私钥、模型和音频。开发机打包脚本仍使用 Python。

## 已有桌面完整版

关闭游戏后操作。以下入口补丁对应桌面 0.8.0，原版入口为 `resources/app/main.cjs`。不适用于用命令脚本启动的队内压缩包。

- Windows 运行 `ARTINX-Soul-Update.exe`，从打开的 Versions 目录进入已解压版本，选择里面的 `ARTINX-Soul.exe`。工具会校验入口和配置的摘要，备份配置，保留原来的 main.cjs。下次双击原图标可选「云房间 · 自动更新」或「原版主菜单」。恢复时关闭游戏，用同目录的 package.before-cloud.json 恢复 package.json。
- Mac 的旧版补丁仅供未签名测试副本使用。先备份原 App，解压 `ARTINX-Soul-Update.zip`，在访达中显示原 App 包内容，在 `Contents/Resources/app` 中保留原 main.cjs，复制 online 文件夹，再替换 package.json。恢复时使用备份。修改签名包会破坏签名。未在 Mac 真机运行。
- 新用户运行 `ARTINX-Soul-Online.exe` 或解压 `ARTINX-Soul-Online.app.zip`。Mac 版为 Intel 和 Apple 芯片通用包，未签名公证。可在登录前通过云房间菜单选择已有完整版的 `frontend/dist/assets` 文件夹。该选择只用于本次启动。

## 桌面版本提示

当前桌面线上版为 0.8.1。联网打开云房间时，每次启动自动检查一次。也可以在「云房间」菜单点击「检查桌面更新」。版本检查不需要输入密码。客户端校验服务器证书指纹和版本签名，按主版本、次版本、修订号逐项比较。服务器版本更高才询问是否更新。「否」关闭提示，「是」提示下载页面尚未开放。两者均不下载或安装程序。

已发出的旧程序没有版本检测功能，需先换用新版线上程序，或给原桌面完整版加一次入口补丁。Windows 补丁也支持此前已安装第一版入口的完整版，升级时旧入口保存在同级的 cloud-开头、.previous 结尾的目录中。

## 进入游戏

首次登录时检查清单。客户端按 SHA-256 复用缓存和旧版资产，缺少的文件从云房下载。全部校验通过后打开游戏。下载失败可以重试，已完成的文件保留，也可以选择本次按需加载。不同账号共用本机同一浏览器配置中的静态资源，密码和对局 API 不进入资源缓存。每次重新打开玩家页都要连接服务器。清除站点数据、系统回收空间或更换站点会导致重新下载。

更新覆盖云房页面、游戏脚本、样式、模型和音频。程序外壳、证书指纹、原版单机和局域网运行环境需要单独升级。

## 发布和复测

两条分支的 scripts/online 都指向同一套云房服务。服务器使用包含浏览器入口的主分支，部署时一起发布 scripts/cloud_web.py、scripts/cloud-start.js、scripts/cloud-cache.js、scripts/desktop-release.json、rmuc_arena/lan_assets.py 及配套 frontend/dist。使用新的发布目录，切换时重启服务以重新生成清单。浏览器和手机需要信任站点证书，桌面包要求服务器证书指纹和有效期匹配。

服务器只公开签名版本清单 `/api/room/desktop/release.json`。发布新桌面版本时同步更新 update.cjs、pack.py 和 Launcher.cs 的版本号，用原发布密钥签名后再发布清单。私钥只保存在部署机用户目录，不能随包发布。测试入口补丁中的 package.json 仍保留原完整版版本号。

打包配置 room.json 仅包含 origin 和 pin。origin 为不带尾斜杠的 HTTPS 玩家源，pin 为该站点叶证书的 SHA-256 指纹，使用 Node X509Certificate.fingerprint256 格式。打包前核对站点和证书。electron 目录使用桌面打包流程已校验的 v42.11.14 三份压缩包和 checksums.json。构建主机为 Windows，需安装 PyMuPDF 和 Pillow。

```powershell
node scripts/online/sign.cjs $signingKey scripts/desktop-release.json
node --test scripts/online/update.test.cjs
python scripts/online/pack.py $electron $room $out win
python scripts/online/pack.py $electron $room $out mac
python scripts/online/patch.py $room "$out/ARTINX-Soul-Update.zip"
& "$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe" /nologo /target:winexe /codepage:65001 /r:System.IO.Compression.dll "/resource:$out\ARTINX-Soul-Update.zip,Update.zip" "/out:$out\ARTINX-Soul-Update.exe" (Resolve-Path scripts/online/CloudEntry.cs).Path
```

验证使用隔离本机云房和独立配置。记录静态资源请求数，首次进入后重启复核，删除一份缓存后再进入。再使用旧版资源目录登录，核对只请求缺少的文件。手机模拟窗口与电脑独立登录，电脑创建蓝方 4 号，手机点击加入红方 4 号，双方准备后开赛。
