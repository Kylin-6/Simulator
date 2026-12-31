# ARTINX战队｜ARTINX-Soul模拟器公开测试

## 公开测试宣传片归档

宣传片按发布顺序独立编号。每期在项目根目录的 `宣传/<宣传片版本>/` 保存成片、B 站标题、封面和简介。片头、文件名和投稿标题使用同一宣传片编号，实测数据和新旧画面对比沿用对应的客户端版本。

| 宣传片 | 游戏版本 | 时长 | 本地成片 |
| --- | --- | --- | --- |
| V1.0.0 | 0.8.8 | 05:00 | `宣传/V1.0.0/ARTINX-Soul 公开测试 V1.0.0.mp4` |
| V1.1.0 | 0.9.1 | 03:19 | `宣传/V1.1.0/ARTINX-Soul 公开测试 V1.1.0.mp4` |

以下是首期各剪辑版本的制作记录。旧工程、原始录屏和中间版本已清理，文中的旧路径与命令仅供查阅。投稿文件只保存在本机，未纳入 Git。

## 剪辑与验收

成片 1920 × 1080，恒定 60 fps，H.264、BT.709、AAC 48 kHz 立体声。视频和音频轨长均为 300 秒。原片起始 32 秒及末尾 26 秒沿用相同画面和时长，重新编码配乐和音效。单臂重装使用原游戏内镜头。保留片头车库双车接触时的短暂抬轮。中段剔除前车遮挡、贴墙空驶、台阶边缘悬轮、装配时机构脱开、飞镖从基地侧面落下等镜头。堡垒段来自独立对局，驻守的 600 帧按原速连续保留。

09 版电子音色从项目内用户提供的对战音轨转录制作。配乐从 00:25.2 到 00:32 给开赛原声留空，正片有裁判倒计时和开赛口令。混音综合响度 −15.0 LUFS，真峰值 −1.8 dBTP。六次集锦切入按 140 BPM 的 18 拍加短停顿编排，音效按拍摄窗口内事件选择。主赛镜头保留原速，音乐对齐段落切点，未对局内动作做逐拍变速。

|成片起点|种子|内容|红蓝发射数|红蓝命中数|双方均开火的半秒区间|
|---|---|---|---|---|---|
|02:01.15|781|前哨夹击|83 / 96|10 / 18|14 / 16|
|02:09.15|783|侧翼交火|68 / 54|24 / 9|12 / 16|
|02:17.15|786|哨兵接战|72 / 44|27 / 5|12 / 16|
|02:25.15|784|高地拦截|60 / 74|11 / 6|9 / 16|
|02:33.15|785|围攻重装|32 / 26|7 / 6|6 / 16|
|02:41.15|782|近身反击|105 / 86|11 / 10|16 / 16|

表内数据按每段 8 秒内全场引擎事件统计，含镜头外的机器人。实战取自同阵容八个新种子的筛选，六段共 24 个机位。按回放位置和场地几何检查主体存活、离地、跳位及静态遮挡，另对新镜头抽查 192 帧。

03:47.6 开始演示 Windows 房主红 7 和 Android 模拟器 APK 队友红 3 同队、八个 AI 补位。04:28.65 切换至第二场，同样的席位。双端为脚本操作，按原始录屏局钟校准展示。素材为可变帧率，第一场 PC 录制 1121 帧、约 42.25 秒，安卓 1024 帧、约 42.31 秒，含重复画面。成片 60 fps 不代表真机帧率或网络性能。平台展示不代表本次在 macOS、Web 或实体安卓设备上重新实测。

已完整解码 18,000 帧检查时间戳及空白。按 135 个剪辑单元在约 5%、48%、94% 位置抽取 405 帧目检，近静止区间为倒计时和终局结算。第 17760、17880、17999 帧（从零算起）均解出 https://snowstain.github.io/Simulator/ 。动态遮挡和模型交叠由抽帧复核，未逐帧人工排除。音频经完整解码、响度、峰值、口令波形核对，未做全片人工听审。

## 本地复现

在项目根目录运行，依赖本机已有的剪辑素材、NVIDIA 编码器、Python 的 PyAV、SciPy、NumPy、OpenCV、Pillow、imageio-ffmpeg 和项目字体。大体积素材未纳入 Git。需要保留 `build/ARTINXSoul-Crossfire`、`build/soul-crossplay` 的导演场景、图文布局模块、take15、battles 剪辑表和独立音效，另需 `build/mobile-pace/film32`、`build/soul-matchcut/foley`。新拍摄见 [拍摄步骤](../scripts/promo_duels/README.md)。重新运行会覆盖本版输出，需先另存需要保留的版本。

~~~powershell
python scripts/promo_full_score.py
python scripts/promo_master.py open finish end
python scripts/promo_players.py
python scripts/promo_release.py duels mix deliver
python scripts/promo_verify.py
~~~

`build/recut/proof300` 保存全片镜头表、抽帧图、响度报告和二维码结果。旧片逐镜审阅表见 `build/shotreview/check.md`。

## 五分钟双曲版

沿用前版的主赛、跨端录制、片头和片尾缓存。02:01.15 起依次展示双臂装配四级矿、无人机、飞镖、小能量机关，每段 480 帧。后接四场交火。无人机和飞镖按回放离线渲染，飞镖只展示出架和飞行。联机使用 Windows 房主与 Android 模拟器，其余八个位置由 AI 控制。

先按 scripts/promo_duels/README.md 准备对局与小能量机关，再按下列顺序处理。两首用户提供的 MP3 仅供本地剪辑，可通过 PROMO_OPENING 和 PROMO_MUSIC 指向原文件。输出目录使用绝对路径，保留前版。

~~~powershell
$env:PROMO_OUTPUT='D:/ARTINXSoul-OpenTest-Moments'
node scripts/promo_duels/dual.cjs take all out
python scripts/promo_duels/dual_join.py
node scripts/promo_duels/air.cjs take
python scripts/promo_duels/air_check.py
python scripts/promo_continuous.py
python scripts/promo_gameplay.py return showcase mix deliver
python scripts/promo_verify.py gameplay
~~~

默认只从原对战录音中提取口令，之前的电子变奏不进入双曲版。Timecop1983《Moments in Time》从片头起连续走时，口令期间压到静音。03:47.60 电脑建房时切至 Rynn《Good Times》原曲最后 72.4 秒，保持原速直到片尾。联机换歌预览覆盖 03:38–04:08。核查输出在 build/recut/gameplay_proof。

## 官网规则片头与联机转场版

使用 [RoboMaster 官方资料中心](https://bbs.robomaster.com/wiki/20204847/1969149?source=7) 的 RMUC 2027 中文规则手册，下载后核对 config/rules.json 中的 SHA-256。核对截图中标题和附件位置后再渲染。手册镜头选用封面及第 31、55、59 页。桌面用打包脚本指定的 favicon.svg，加载过程用项目 Loading 组件分段渲染。加载进度和时间按剪辑编排。00:17.20 正式标题出现时起《Moments in Time》。03:43.40 依次出现两个联机问题与英文回应。03:47.60 建房画面与《Good Times》同步淡入。建房、加入、平台说明均标注安卓端仍在优化中。

~~~powershell
$env:PROMO_STORY='D:/ARTINXSoul-story'
$env:STORY_OUTPUT='D:/ARTINXSoul-Online-088'
node scripts/promo_rules.cjs
node scripts/promo_loader.cjs
python scripts/promo_story.py render
python scripts/promo_online.py players finish
python scripts/promo_fx.py first last
python scripts/promo_story.py assemble
python scripts/promo_verify.py story
~~~

依赖前版主赛、四个专项、开赛人声和本地实录缓存。联机画面取自 0.8.8 的 Windows 房间与安卓模拟器内 mobile.33，脚本操作。lan 下首局用于建房、安卓菜单和赛前自检，lan/D 下同局双端素材用于双屏准备、倒计时和驾驶。D/sync.json 记录屏幕局钟的跳秒位置。按原时间戳选取实帧，没有用插帧模拟游戏性能。开赛后安卓端前十秒录屏每秒约 11 个变化帧，电脑还击段约 48 帧。安卓端自瞄锁定前哨时弹量为零，实际射击来自电脑端。云房间仅展示入口。

画面以帧为单位对齐。斜切、旋转、缩放、圆形遮罩在切点前后几帧内完成，单独保留双击图标、六边形展开、加载和文字转场。验收脚本保留设计内的渐黑记录，检查其他位置的暗帧、全片时间戳、音频和片尾二维码。成片与音乐仅保存在本地。
