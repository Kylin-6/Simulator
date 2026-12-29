# 机器人方向遮蔽的重烘与验收

## 何时重烘

在机体、装甲、灯条和车底模块的展示模型定稿后，先完成 GLB 导出、资源版本更新和装配，再统一烘焙。生成器从 [玩家目录](../player/catalog.json) 的 `drive/models` 读取 `models` 和 `builtin_skins`，按机库的实际加载方式补入无人机。它执行 [prepareRobotScene](../frontend/src/customModels.ts)，使用分离摩擦轮、安装电机和合并固定件之后的几何。交付文件为 [robotOcclusion.bin](../frontend/src/robotOcclusion.bin)。

| 修改 | 处理 |
| --- | --- |
| 新增、替换机体，改变顶点位置、法线、三角索引、顶点顺序、局部比例、材质分组、固定件合并或活动件拆分 | 重烘方向遮蔽。即使接收面的顶点没变，同一 GLB 网格内其他固定材质面的改动也会影响遮挡 |
| 将 RFID 写入底盘或改造灯条外壳 | 合并到车架，或改变原来的固定遮挡面、装配、表面筛选时重烘。独立活动件之间由实时阴影处理。新材质要核对 [robotSurface](../frontend/src/robotFinish.ts) 是否覆盖 |
| 调整光源方向、强度、颜色、队色灯状态、反射系数，或仅改变关节姿态 | 几何、分件与表面筛选保持一致时沿用现有数据 |
| 改动采样半径、投射方向、遮挡权重、编码或解码约定 | 同步核对 [烘焙端](../scripts/robot_occlusion_worker.ts) 和 [显示端](../frontend/src/robotOcclusion.ts)，重新生成遮蔽 |

每个采样点在朝外半球按余弦加权，记录 95 mm 范围内的遮挡量和沿表面的遮挡方向。整块表面所有采样均为零时省略该数据段。位置、法线和索引组成几何键。新几何未命中时使用零遮蔽，仍保留实时投影。检查脚本能发现失效的旧数据段，无法单靠键值识别全新的独立零遮蔽表面或邻接关系变化，因此几何定稿后仍需按上表重烘。

## 一次合版

在 Windows 项目根目录运行。项目使用 Bun 1.3.14。缺少依赖时按 `bun.lock` 执行 `bun install --frozen-lockfile`。方向遮蔽使用项目已有的 Three.js、GLTFLoader、three-mesh-bvh、fflate 和 Bun Worker。远近索引另用 meshoptimizer。试玩构建沿用项目的 Rust 工具链。

```powershell
bun scripts/bake_robot_occlusion.ts
bun scripts/check_robot_occlusion.ts
bun test ./scripts/robot_detail.test.cjs ./scripts/robot_occlusion.test.cjs ./scripts/robot_finish.test.cjs ./scripts/match_batches.test.cjs --timeout 60000
bun scripts/prepare_play.cjs
.\Play-ARTINX-Soul.cmd --no-open --port 0
```

若本轮还更换了远近网格使用的顶点或索引，在上述核对前执行一次 `bun scripts/bake_robot_lod.ts`。它单独生成 `frontend/src/robotLod.bin`。只调整方向遮蔽采样无需重做索引。启动器和构建脚本都会写入 `frontend/dist`，同一工作目录的构建串行执行。

启动器输出本地地址后，在项目根目录的第二个 PowerShell 窗口运行下列命令，粘贴启动器实际打印的地址。

```powershell
$playerUrl = Read-Host 'ARTINX-Soul 本地地址'
bun scripts/check_robot_occlusion.ts $playerUrl
```

## 复核

- 检查脚本读取实际机体，在 0.25、45、0.25 的相机深度下切换远近网格。检查原始几何是否恢复、关节合批前后遮蔽缓冲是否稳定、队色灯是否独立。输出 `farSwaps` 是每份资源发生切换的网格数量。没有独立远景索引的资源允许为零。
- 传入地址后，脚本按源文件 SHA-256 在 `frontend/dist/release.json` 中定位文件，比较服务端清单、构建号、长度和 HTTP 正文。资源名由构建工具生成，每次以当轮 `player.key` 为准。增量更新后如有旧数据残留，脚本保留核对结果并返回非零退出码。全量重烘后应当看到 `unusedKeys` 为空，退出码为 0。
- 在隔离数据目录的试玩实例里打开机体档案，再进入比赛。浏览器网络面板核对该文件实际加载。通过 `window.soulDebug.scene` 核对 `JointBatch` 上的 `aOcclusion`，检查材质编译错误、轮组和连杆遮挡、装甲编号及灯条。检查同一视角拉远后再拉近，留意轮胎离地和着地时的阴影变化。
