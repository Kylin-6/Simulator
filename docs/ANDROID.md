# Android 安装、操作与构建

## 装到手机上

1. 只需把 [ARTINX-Soul.apk](../build/android/ARTINX-Soul.apk) 传到安卓手机。在文件管理器中点 APK，按系统提示允许该来源安装应用，然后点「安装」。安装完成后可关闭这个来源的安装权限。
2. 从桌面打开 ARTINX-Soul，横持手机。包名为 `org.artinx.soul`，最低系统版本为 Android 8.0（API 26），需要支持 WebGL 2 和 WebAssembly 的新版 Android System WebView 以及 OpenGL ES 3.0。最低版本是安装条件，未逐一验证各系统与硬件组合。
3. [联机测试包 0.8.9-mobile.40](../build/android/lan-0.8.9-mobile.40/ARTINX-Soul-mobile.40.apk)（版本号 40）沿用原签名。该包用于复现本地测试，已有更新版本的设备请保留新版。主界面显示基础游戏版本，安卓安装版本可在系统应用信息中查看。公开下载版本以官网为准。
4. 点「开始游戏」，选择 RMUC 5V5 或 RMUL 3V3。3V3 可驾驶 1 号重装和 3 号步兵，7 号哨兵自动行动。5V5 双方各有五个机位，点红方或蓝方再选机位。在中央换型号，点队友右侧的调节图标或对手机位可调整阵容。首次加载机库和比赛场地需要读取机体、赛场和材质，请等画面就绪。点击「跳过展示」可直接进入自检。

## 画质和联机

手机首次运行默认使用均衡画质、完整机器人细节和丰富战斗特效。已保存的选项会保留。升级后如仍显示流畅或精简，可在「游戏设置」的「画质」页调整。

均衡和高画质按屏幕像素密度绘制比赛，高画质另开抗锯齿。驾驶中不再根据帧率调低分辨率或跳过绘制。手动选择流畅仍可降低分辨率。比赛规则导致的基地受损图传衰减照常生效。

设置中的「机器人细节」控制机体内构和线束，「战斗特效」控制烟尘、火花和动态光。两项可以分别调整，下场比赛生效。精简模式保留机械动作、装甲灯、弹道和命中提示。

进入联机大厅后，点「实时 Ping」查看本机、房主、各玩家、裁判和观众到服务器的往返延迟。服务器每秒发起一次独立的 WebSocket 探测，客户端立即回送。统计包含客户端处理时间。抖动取近 30 秒相邻采样差的绝对值均值，峰值取同一时间段的最高值。4 秒没有有效结果时显示超时。未入座的访客只查看自己的测量和已入席的成员。

驾驶时显示实时 Ping，打开菜单或出现异常时显示更多数据。Ping 平稳但快照等待时间升高时，检查对局快照传输和处理。指令延迟取输入通道的确认时间，确认超时与快照重连分别计数。Ping 超时只重连测速通道。

联机双方都更新后，手机和电脑都能接收首帧和后续变化量。遇到旧版房主或数据基线失配时仍可使用完整快照。正常驾驶时，连续 1200 毫秒没有收到比赛快照会重新连接。联机输入回执等待 900 毫秒，比赛快照已明确采样的同一序号可提前确认。服务端仍按七个仿真步检查指令时效。压缩快照在往返延迟 150 至 240 毫秒时保留最多两份在途数据，超过 240 毫秒降为一份。

手机驾驶保留音效方向和播报，关闭场馆卷积混响。游戏内录制音轨在开始录制时创建。

局域网输入连接每次建立后先发完整指令。房主校验并确认支持短格式后，后续输入省略重复的房间和机位信息，常规移动还会省略字段名和重复的朝向。每条指令保留序号、仿真步和当前动作。房主会重新核对玩家身份、机位和输入时效。特殊动作保留原有动作对象。旧房主、重连首包和普通 HTTP 请求继续使用完整格式。云房需更新房主和网页才能启用这项优化。

新客户端订阅驾驶快照时用 `binary_delta: 1` 声明支持二进制增量。房主以该连接上一次实际发送的阵营可见数据为基准，对机器人、前哨站、能量机关、弹丸和雷达递归记录变化，独立压缩每一份。数字按双精度传输。首帧和基准重置使用完整 JSON。解压失败时重新连接，退回文本增量。统计带宽时分别看快照通道和驾驶输入通道，注明采样时长。

## Windows 模拟器复测

本轮用 Android SDK 的 Android 16 x86_64 模拟器，1280×720、240 dpi、60 Hz。测试机使用 Ryzen 9 8940HX 和 RTX 5070 Ti Laptop。在已配置 SDK 路径和测试 AVD 的 PowerShell 里执行以下命令。将 `SoulCapture` 和空闲端口替换为实际值，等系统启动完成后再安装。只读模式退出后不保存本次安装和游戏数据。

```powershell
Start-Process emulator.exe -WindowStyle Hidden -ArgumentList '-avd SoulCapture -port 5576 -no-window -no-audio -no-snapshot -no-boot-anim -read-only -gpu host -feature Vulkan -feature VulkanBatchedDescriptorSetUpdate -feature AsyncComposeSupport -cores 8 -memory 4096'
adb -s emulator-5576 install -r build/android/lan-0.8.9-mobile.40/ARTINX-Soul-mobile.40.apk
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/android_emulator.ps1 -Serial emulator-5576
```

手动试玩时去掉 `-no-window` 并用普通窗口启动模拟器。已有模拟器可直接执行最后一行，序列号以 `adb devices` 为准。脚本支持 `-Adb` 指定路径，`-Restart` 会结束现有游戏进程。实测系统识别 6 核。脚本在启动期间仅为游戏选择 ANGLE，随后删除这两项临时配置。若已有驱动偏好，则保留原值并停止。检查输出中的 `angleInUse = 1`。在相同 CPU、明确指定端口的模拟器上，脚本将其调度到逻辑 CPU 16–31，优先级设为 AboveNormal。保持脚本运行，退出游戏进程或按 Ctrl+C 后恢复调度。直接点图标冷启动不会启用这些设置。

在隔离测试设备上用 `adb logcat -s chromium:I` 查看 `SOUL_DRAW`。每五秒统计一次实际提交的 3D 帧，包含帧数、耗时、平均帧率、95 分位帧间隔和超过 100 毫秒的次数。与 SurfaceFlinger 呈现统计分别核对。单机、联机、录屏分别实测，模拟器结果不能代表真机。

进入驾驶后运行 `python -B scripts/android_fps.py -s <设备序列号> --seconds 60`。可用 `--adb` 指定 adb 路径。脚本跳过跨越采样起点的第一个绘制窗口。分别检查提交（`draw`）和呈现（`present`）的五秒最低帧率 `minWindowFps`、低于 45 帧的窗口数 `windowsBelow45`、不超过 30 帧的窗口数 `windowsAtOrBelow30` 以及呈现帧间隔 `present.p95Ms`。两组计时起点独立。系统未提供该应用的呈现时间时，只报告绘制数据。

两组数据的 `fiveSecondFps` 按采样顺序列出每个完整窗口的帧率。应用图层的 `maxMs` 记录最长呈现间隔，方便区分连续低帧和偶发卡顿。

真机 WebView 未导出控制台日志时，可加 `--present-only` 单独统计应用图层的呈现时间。界面刷新也会更新该图层。呈现次数不能证明每次都有新的 3D 画面、服务器状态或已生效的驾驶指令。云房间加载服务器提供的页面。要验收下行快照和输入恢复逻辑，必须同时核对房主程序和前端版本。

### 跨端联机对照

HTTP 局域网房间由 APK 提供页面、模型和贴图，房主处理联机请求。HTTPS 云房则由服务器提供页面。比较卡顿时要分别核对安卓安装版本和房主版本。

在项目根目录执行 `bun scripts/prepare_play.cjs` 后，可用以下命令在 Windows 上复测同一份前端的触屏和桌面布局。每次建立独立的本地房间，红方 3 号驾驶，其余 9 个机位由 AI 接管。脚本使用高画质、完整机体和丰富特效，检查 WebGL 抗锯齿并模拟移动和转向。

```powershell
$edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
node scripts/lan_fps.cjs $edge touch 60
node scripts/lan_fps.cjs $edge desktop 60
```

持续时间按 5 秒的整数倍指定，至少 10 秒。看 `minWindowFps` 和 `windowsBelow45` 判断稳定性，再查 `maxMs`、`over100ms` 和 `staleInputs`。脚本只统计主相机向画布完成的绘制调用。两组都跑在电脑浏览器中，触屏布局的结果不能代替手机实测。

## 版本更新

- [官方下载页](https://snowstain.github.io/Simulator/#download)提供与本次发布配套的安卓安装包。mobile.10 及更早版本请先手动下载新版并覆盖安装一次。旧版更新地址已迁移。请保留应用数据。
- 从 mobile.11 起，应用启动时在后台从 GitHub Releases 检查版本。检查失败不影响离线游戏，进入云房时还会重试。只在机库主菜单或云房登录页面显示更新提示。选择「下载 APK」，在系统文件选择器中指定位置。应用通过 GitHub Releases 下载，核对 SHA-256、包名和版本号后写入所选文件。用文件管理器打开保存的安装包，在系统中确认更新。
- 更新下载页和版本接口不会修改已经安装在手机上的离线内容。重新打开应用检查新版本，完成安装后再进入离线训练。

## 怎么操作

- **地面驾驶**　左侧摇杆移动，松开制动。右手在空白区域滑动转向，按住「开火」可同时拖动瞄准。每个触控按钮单独捕获手指。保持移动和射击时，可用其他手指加速。暂停菜单可调云台滑动灵敏度。「自瞄」「加速」独立点按切换，按钮显示开关状态。自瞄开启后，滑动仍然自由瞄准，按住开火才追踪，松开即解除追踪并保留开关。点「购弹」补弹。更多操作里有远程补给和机型专属功能。
- **RMUC 哨兵姿态**　7 号驾驶位按住「姿态」展开[半透明轮盘](sentry-posture-touch.png)。向上半圈滑动选择进攻、防御或移动，向下半圈滑动选择对应的强化姿态。松手确认，滑回中心再松手取消。选姿态时左手仍可推摇杆，右手滑动不会转动云台或开火。
- **机体切换**　3、4 号可选南京理工主动悬挂步兵 2734 和华东理工 ORIGIN 串联腿平衡步兵 2735。「降姿」后点「复位」恢复。2735 双轮平衡时可跳跃、大跳，按住「登阶」抵住台阶，更多操作里可切换起跳线。7 号可选东北大学 TDT 四轴越隧哨兵 2774，点「折展」切换姿态。北理工哨兵 2776 点「降台」收起，点「升台」复位。
- **重装取矿与兑矿**　在己方矿区对准取矿口，停稳并按住「取矿」。到装配区点「装配」选级，等核心就位后按面板提示操作，最后点「确认装配」。点「返回驾驶」可调整车位，再点「装配」继续。取矿和兑矿都从 VT03 看出去。双臂重装可在矿区点「更多」里的「归还」退回一枚。
- **取矿与兑矿进度**　RMUC 重装驾驶员在准星下方看本车进度，点「装配」后在操作台内继续看。俯视、跟随和自由视角下，进度条显示在重装血条上方。其他车的第一人称和观战、回放的第一人称均不显示。
- **重装发射**　在工位按住「安装」，装好后点「吊射」切换瞄具。双臂重装的发射机构解锁后，点「起身」保持展开，按住「开火」才发射。松开停火，空仓也保持展开。点「收起」复位。取矿、打开装配面板或暂停时取消保持起身。
- **战况与设置**　长按「战况」查看，松开收起。点暂停图标可调整云台滑动灵敏度、音量、背景音量，切换准心和小地图，也可继续、观战或退出驾驶。小屏可上下滑动菜单。联网时打开驾驶菜单不会暂停全房间。
- **AI 指挥手**　6 号位设为 AI 时，机库自动派出无人机进攻。比赛第 30 秒、第 240 秒各获得一次开闸机会，闸门完全打开后依次发射飞镖，首轮保留两枚。真人指挥、待机和关闭机位不自动下令。
- **6 号指挥手**　滑动转动云台，点「换侧」轮切视角。打开「指挥」，选机号或全队，再点进攻、侦察或反导。菜单可滚动查看更多指令。
- **比赛回放**　手机离线主菜单保留本次打开离线页面后的最近一场单人比赛。回放可切换视角、选择机位、暂停、重播或调速。离开离线页面后记录清除。
- **房间测速**　展开「实时 Ping」可查看房主和各席位到服务器的往返时间、抖动与峰值。驾驶中打开设置可查看指令延迟和快照重连次数。
- **云房间**　点「多人联机」→「创建房间」→「进入云房间」，输入房间密码。可以用玩家、裁判或观众身份创建房间，已有房间时可以加入、观战或排队。
- **局域网联机**　按[桌面主持说明](../README.md#局域网联机)在电脑或 Linux 主机上开房。手机接入相同局域网，点「多人联机」，填写主持端显示的玩家 IPv4 地址和端口，点「连接」。选机位、准备，由房主开始比赛。结束后先离开机位，再按系统返回键回到单人入口。只连接可信房间，普通 HTTP 房间使用明文通信。局域网模式通过地址加入，不提供开房和自动发现。

## 离线训练和联机的区别

[安卓壳](../android/src/MainActivity.java)从 APK 内加载页面、模型、规则数据和 [WASM 模块](../android/engine/src/lib.rs)，不需要常驻电脑服务或网络。离线模式沿用工程中的 Rust 比赛引擎，使用独立 [Worker](../frontend/src/mobile/engine.worker.ts) 推进比赛，配套[本地训练逻辑](../frontend/src/mobile/training.ts)控制 AI 和辅助瞄准。训练模式使用固定种子。每个 AI 机位在本局保留独立的[任务进度](../frontend/src/mobile/missions.ts)和[路线](../frontend/src/mobile/routes.ts)。默认阵容的重装先取矿再去装配区，平衡步兵走台阶上高地，折叠步兵在洞前对齐后折叠、通过、展开并争夺对方中央卡。洞口长期有车占用时重新选路。受损弱化后回补给区。占卡、取矿、等待装配解锁、阵亡等待复活都会短暂停留。选择 6 号指挥手便于同时观察两边的地面 AI。雷达信息波与桌面端共用 Rust 采样和阵营过滤，长按「战况」可查看。玩家和 AI 在发射前按当前热量检查单发预算。装配等级按规则时间解锁，重装提前到达时先让出工位。离线 AI 独立控制，回放存档及导出未移植。多人房间使用服务器裁判、策略和回放。主机需保持在线。

## 在 Windows 构建

沿用项目的 Bun、Node.js、Python 和 Rust 工具链。本次使用 JDK 21、Android SDK Platform 36 和 Build-Tools 36.0.0。运行前将 `JAVA_HOME` 指向 JDK 目录，`ANDROID_HOME` 指向 Android SDK 根目录，确保 JDK 的 `bin` 在 PATH 中。

```powershell
bun install --frozen-lockfile
bun run build
rustup target add wasm32-unknown-unknown
python -B android/build_apk.py
python -B android/build_apk.py --verify-release build/android/ARTINX-Soul.apk
```

每次正式发布先递增 `android/AndroidManifest.xml` 的 versionCode，版本名使用基础游戏版本加 `-mobile.` 和新版本号。同步 `scripts/android-release.json` 的 package、versionCode 和 versionName，保留原包名和原签名。保存上一版 APK、校验值及签名材料，勿把签名材料放入发布包。

构建脚本编译 WASM、检查 TypeScript、构建安卓前端并导入车型与规则，再编译安卓壳、对齐、签名和验证。APK 和校验文件输出到 `build/android`。原签名材料保存在当前用户的 `.android/artinx-soul`，缺失时恢复原件，构建脚本不会新建密钥。正式包内的 `assets/android-build.json` 记录版本和输入文件摘要。只复用前端的调试包没有该标记。

[发布流程](../website/README.md)要求传入全量构建的 APK，检查清单、源码摘要、离线 WASM、车型目录及与桌面版共用的资源。同步发布时核对原版覆盖安装、离线选车与开赛，检查下载区实际 APK 与 [GitHub 最新安卓清单](https://github.com/SnowStain/Simulator/releases/latest/download/android-release.json) 的文件名、大小和 SHA-256。发布附件用 `--verify-release` 加 `--release-manifest` 生成，包含 apk 对象。仓库的三字段版本文件仅作构建输入。客户端首次查到新版本时提示，由使用者决定是否下载并安装。

## 开发验证

在项目根目录运行 `bun run build` 和 `bun run test:js`。完成 APK 构建后，可以在一个终端启动仅本机可用的页面服务，在另一终端运行触控流程。该服务只用于开发测试，手机无需启动。

```powershell
python -m http.server 65424 --bind 127.0.0.1 --directory build/android/web
```

```powershell
node scripts/mobile_smoke.cjs http://127.0.0.1:65424 "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
```

检查两套阵容的开局、穿洞、占卡和三级装配，可运行以下命令。前两条通过浏览器载入已构建的 `localMatch`、Worker 与 WASM，各运行 150 秒。第三条让两边的 305 实际开到洞口制动，再分别放行 2733 和 A234，检查穿越备用洞、展开和到达目标。

```powershell
node scripts/mobile_routes.cjs http://127.0.0.1:65424 "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" build/android/web default
node scripts/mobile_routes.cjs http://127.0.0.1:65424 "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" build/android/web dual
bun scripts/mobile_traffic.ts build/android/web
```

直接验证安装包时，把 APK 内 `assets/` 解压到独立目录，将 HTTP 服务根目录和上述三条命令中的 `build/android/web` 一起改为该目录。对照旧版 `mobile.1` 时，将首条路线命令最后的 `default` 改为 `baseline`，检查前 40 秒的旧版拥堵。

测试读取浏览器实际发给引擎的命令和 Rust 返回的状态，并将截图及轨迹保存到 `build/mobile-check`。安卓系统安装、启动与断网验证需另用真机或模拟器执行。
