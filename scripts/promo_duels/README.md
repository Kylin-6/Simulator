# 宣传片实战镜头

从项目根目录运行。使用本机 release 版 simulation/target/release/rmuc-sim.exe、前端模型、Node 项目依赖、Edge、Python 的 av、Pillow 和 imageio_ffmpeg。摄影依赖本地导演场景包 build/soul-crossplay/sprint/source/build/soul-crossplay/flux/stage，另一个同接口场景包可用环境变量 SOUL_BATTLE_STAGE 指定绝对路径。场景包和原始回放未纳入源码。

~~~powershell
node scripts/promo_duels/survey.cjs
node scripts/promo_duels/survey.cjs s783:168 s784:168 s785:168
node scripts/promo_duels/rank.mjs
node scripts/promo_duels/rank.mjs --mid
node scripts/promo_duels/align.cjs
node scripts/promo_duels/scan.mjs
node scripts/promo_duels/shoot.cjs proof all proof 5 768
node scripts/promo_duels/shoot.cjs take all out
python scripts/promo_duels/join.py
~~~

产物在 build/duels。首轮同阵容跑 781–788 各 48 秒，第二轮 783–785 各 168 秒。rank.mjs 以发射方向、静态场地射线和范围估计射击目标，用实际事件统计命中，按半秒窗口统计双方开火重叠。scan.mjs 检查时间、指定主体存活与离地、机器人位移和机位到画面中心的静态遮挡。动态遮挡及画面边缘需结合 out 下的抽帧图复核。

各段来自独立对局，段内四个机位按实速连续切换。781 从 14.75 秒开始，782 从 15.50 秒，783 从 56.75 秒，784 从 146.25 秒，785 从 88.30 秒，786 从 38.50 秒。785 在 96.30 秒切出，避开 96.35 秒的快速复活。

out/s781.mkv 至 out/s786.mkv 是 1920×1080、60 fps、各 480 帧的无声视频。对应的 .events.json 逐项记录引擎事件与本段时间，.cues.json 为稀疏音效点，三列依次为段内秒数、类别、镜头名。join.py 全解码检查时间戳、帧率及帧数，逐镜取 8 帧生成检查图。已存在的录像和合并视频会跳过，重拍时请先另存对应分镜和整段。

## 小能量机关专项

~~~powershell
node scripts/promo_duels/rune.cjs
node scripts/promo_duels/align.cjs --rune
node scripts/promo_duels/shoot.cjs proof all runeproof 5 896 --rune
node scripts/promo_duels/shoot.cjs take all out --rune
python scripts/promo_duels/join.py rune
~~~

种子 42，默认阵容，红 7（2771）在出生位使用引擎自瞄。脚本按亮臂更新锁定和扳机指令，弹道与判定由游戏引擎计算。其余机体未下发操作。out/rune.mkv 从本局 0.30 秒录到 8.30 秒，三镜共 480 帧。片内 0.90 秒启动，五次有效命中分别为 8、8、6、6、4 环。片内 5.941666667 秒触发 rune_activated，红方获得 25% 防御增益，持续 45 秒。最后一镜保留游戏观战提示。对应音效和事件见 out/rune.cues.json、out/rune.events.json。
