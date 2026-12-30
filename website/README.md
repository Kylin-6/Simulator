# ARTINX-Soul 正式发布

[游戏官网](https://snowstain.github.io/Simulator/) · [下载客户端](https://snowstain.github.io/Simulator/#download) · [最新发布](https://github.com/SnowStain/Simulator/releases/latest) · [云房部署](../docs/CLOUD_SERVER.md)

官网仅使用 GitHub Pages。云房主机只提供身份验证、联机服务和对局资源，旧官网路径只做固定跳转。不要向云房主机部署官网、下载包或检更清单。历史 website/build.tsx 不再用于发布。

## 同版本构建

1. 递增桌面与安卓版本号，保留包名、应用签名和桌面清单签名密钥。备份上一版。使用同一份源码构建本地试玩版、云房 Linux 程序、手机页面和 [桌面线上版](../scripts/online/README.md)。
2. 按 [Android 构建](../docs/ANDROID.md) 全量重建。令 $out 指向新建的发布目录，用下面的命令准备 Windows 完整版和安卓安装包。核验脚本对比本次源码、版本、车型清单、共用资源和离线引擎，生成含 apk 文件名、大小与摘要的检更清单。

```powershell
python scripts/package_full.py --dist frontend/dist --engine player/target/release/artinx-player.exe --output "$out/ARTINX-Soul"
python -B scripts/package_setup.py "$out/ARTINX-Soul.zip"
python -B android/build_apk.py
$mobile = Get-Content scripts/android-release.json -Raw | ConvertFrom-Json
$apk = "$out/ARTINX-Soul-mobile.$($mobile.versionCode).apk"
Copy-Item -LiteralPath build/android/ARTINX-Soul.apk -Destination $apk
python -B android/build_apk.py --verify-release $apk --release-manifest "$out/android-release.json"
```

3. 在正式项目的 website/PAGES.md 中核对网页包与部署工作流。将两份线上包、签名后的 desktop-release.json 和网页游戏包放入同一发布目录。不要上传队内包、邀请文件、口令、密钥、用户数据或本地测试目录。
4. 在 GitHub 新建草稿，标签为小写 v 加桌面版本号。仅上传 ARTINX-Soul.zip、ARTINX-Soul-Setup.exe、ARTINX-Soul-Online.exe、ARTINX-Soul-Online.app.zip、ARTINX-Soul-mobile.版本号.apk、desktop-release.json、android-release.json、ARTINX-Soul-Web.tar.gz 八个文件。按本地文件核对大小和 SHA-256 后发布为最新正式版。公开清单与 APK 必须同时发布。
5. 回读公开链接和清单，核对 GitHub Pages 下载区与版本。确认发布包能启动，云房空闲后切换服务。用普通密码逐端验证创建、加入、离开和注销。检查单人开赛、局域网、安卓原包覆盖升级与离线资源。保留旧包和回滚配置。

## Windows 安装程序

在 Windows x64 上准备 .NET Framework 4、Python 3.11、PyMuPDF 和 Pillow。首次打包前在项目根目录准备 Inno Setup 和中文翻译。

```powershell
npm install --prefix build/setup-tools --ignore-scripts --no-audit --no-fund innosetup@6.4.1
curl.exe -fL https://raw.githubusercontent.com/jrsoftware/issrc/refs/heads/main/Files/Languages/ChineseSimplified.isl -o build/setup-tools/ChineseSimplified.isl
```

只传入本次构建的公开完整版 ZIP。安装程序输出到 ZIP 同目录，保留原包内容，增加带图标的 ARTINX-Soul.exe。按当前 Windows 用户安装，可选桌面快捷方式。启动器打开默认浏览器，重复启动可重新打开同一个服务。关闭最后一个游戏页约 4 秒后自动退出，也可以右击系统托盘图标退出。操作过页面后，关闭、刷新或离开时由浏览器提示确认。切换标签页和最小化不会触发退出。安装版沿用旧桌面版的 %APPDATA%\ARTINX-Soul\Game，免安装版仍使用自己的 .soul_data。两者不会自动合并回放。安装或卸载前先退出游戏。

## 旧版升级

0.8.3 及更早公开完整版需要下载新版并解压到新目录。旧版线上程序和 mobile.10 及更早版本请先从 GitHub 手动更新一次。0.8.4 起，线上客户端和 Android 启动时从 GitHub 检查版本，安装仍由玩家确认。手机安装包中的离线游戏不会在比赛途中被替换。
