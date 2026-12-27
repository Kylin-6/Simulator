# Android 安装、操作与构建

## 装到手机上

1. 只需把 [ARTINX-Soul.apk](../build/android/ARTINX-Soul.apk) 传到安卓手机。在文件管理器中点 APK，按系统提示允许该来源安装应用，然后点「安装」。安装完成后可关闭这个来源的安装权限。
2. 从桌面打开 ARTINX-Soul，横持手机。包名为 `org.artinx.soul`，最低系统版本为 Android 8.0（API 26），需要支持 WebGL 2 和 WebAssembly 的新版 Android System WebView 以及 OpenGL ES 3.0。最低版本是安装条件，未逐一验证各系统与硬件组合。
3. 安装 `0.8.3-mobile.9`（版本号 9）时，可在同一签名的 `mobile.1` 至 `mobile.8` 上直接选择更新，无需卸载或清除游戏数据。主界面显示的是基础游戏版本，安卓安装版本可在系统应用信息中查看。
4. 手机可直接选「单人训练」。双方各有五个机位，点红方或蓝方再选机位。要换型号或调整对手机位，点「编辑阵容与外观」。首次加载机库和比赛场地需要读取机体、赛场和材质，请等画面就绪。点击「跳过展示」可直接进入自检。

## 怎么操作

- **地面驾驶**　左侧摇杆移动，松开制动。右手在空白区域滑动转向，按住「开火」可同时拖动瞄准。每个触控按钮单独捕获手指。保持移动和射击时，可用其他手指加速或切换姿态。暂停菜单可调云台滑动灵敏度。「自瞄」「加速」独立点按切换，按钮显示开关状态。自瞄开启后，滑动仍然自由瞄准，按住开火才追踪，松开即解除追踪并保留开关。点「购弹」补弹。更多操作里有远程补给和机型专属功能。
- **机体切换**　3、4 号可选南京理工主动悬挂步兵 2734 和华东理工 ORIGIN 串联腿平衡步兵 2735。「降姿」后点「复位」恢复。2735 双轮平衡时可跳跃、大跳，按住「登阶」抵住台阶，更多操作里可切换起跳线。7 号可选东北大学 TDT 四轴越隧哨兵 2774，点「折展」切换姿态。
- **战况与退出**　长按「战况」查看，松开收起。点右上角暂停图标可继续、观战或退出驾驶。退出后可再来一局、调整阵容或回首页。联网时打开驾驶菜单不会暂停全房间。
- **6 号指挥手**　滑动转动云台，点「换侧」轮切视角。打开「指挥」，选机号或全队，再点进攻、侦察或反导。菜单可滚动查看更多指令。
- **云房间**　点「多人联机」→「云房间」，输入房间密码。可以用玩家、裁判或观众身份创建房间，已有房间时可以加入、观战或排队。
- **局域网联机**　按[桌面主持说明](../README.md#局域网联机)在电脑或 Linux 主机上开房。手机接入相同局域网，点「多人联机」，填写主持端显示的玩家 IPv4 地址和端口，点「连接」。选机位、准备，由房主开始比赛。结束后先离开机位，再按系统返回键回到单人入口。只连接可信房间，普通 HTTP 房间使用明文通信。局域网模式通过地址加入，不提供开房和自动发现。

## 离线训练和联机的区别

[安卓壳](../android/src/MainActivity.java)从 APK 内加载页面、模型、规则数据和 [WASM 模块](../android/engine/src/lib.rs)，不需要常驻电脑服务或网络。离线模式沿用工程中的 Rust 比赛引擎，使用独立 [Worker](../frontend/src/mobile/engine.worker.ts) 推进比赛，配套[本地训练逻辑](../frontend/src/mobile/training.ts)控制 AI 和辅助瞄准。训练模式使用固定种子。每个 AI 机位在本局保留独立的[任务进度](../frontend/src/mobile/missions.ts)和[路线](../frontend/src/mobile/routes.ts)。默认阵容的重装先取矿再去装配区，平衡步兵走台阶上高地，折叠步兵在洞前对齐后折叠、通过、展开并争夺对方中央卡。洞口长期有车占用时重新选路。受损弱化后回补给区。占卡、取矿、等待装配解锁、阵亡等待复活都会短暂停留。选择 6 号指挥手便于同时观察两边的地面 AI。桌面端策略、完整情报处理、本地回放记录及导出未移植。多人房间使用服务器裁判、策略和回放。主机需保持在线。

## 在 Windows 构建

沿用项目的 Bun、Node.js、Python 和 Rust 工具链。本次使用 JDK 21、Android SDK Platform 36 和 Build-Tools 36.0.0。运行前将 `JAVA_HOME` 指向 JDK 目录，`ANDROID_HOME` 指向 Android SDK 根目录，确保 JDK 的 `bin` 在 PATH 中。

```powershell
bun install --frozen-lockfile
uv sync --locked
rustup target add wasm32-unknown-unknown
python android/build_apk.py
```

构建脚本先编译桌面仿真与手机用 WASM，执行 TypeScript 检查并单独构建玩家前端。再用临时数据目录提取训练所需的配置，编译安卓壳，执行对齐、签名、签名验证和 ZIP 完整性检查。输出在 `build/android`，包含 APK 和同名 `.sha256`。生成物不随 Git 提交，克隆源码后需本地构建。无需上传或发布。

首次打包会在当前用户的 `.android/artinx-soul` 中生成本机签名资料。同一设备覆盖安装后续版本时要保留原签名。请私下备份该目录，勿随 APK 分发。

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
