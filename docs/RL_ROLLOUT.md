# 无渲染策略训练

在项目根目录构建原生模拟器，随后运行协议回归和吞吐测试。

```powershell
cargo build --manifest-path simulation/Cargo.toml --release --locked --bin rmuc-sim
cargo test --manifest-path simulation/Cargo.toml --release --locked --bin rmuc-sim -- rollout::
bun scripts/bench_rollout.mjs
```

以常驻子进程启动 `simulation/target/release/rmuc-sim.exe`。标准输入输出每行一个 JSON。下面每行都可以直接发送。普通对局用 `init` 重置，第一步传 `player_drive:true` 启用玩家驾驶物理。每个动作对应 50 ms 比赛时间，内部按 120 Hz 求解六次。策略需要每步根据反馈决策时，就只发一个动作。每 100 ms 决策一次时，可在 `steps` 中重复同一个动作两次。动作数组会按顺序完整执行，到终局自动截断。

```jsonl
{"op":"init","map":"rmuc2027","seed":42,"duration":420,"player_terrain":true}
{"op":"rollout","requests":[{"team":"red","slots":[4],"mechanics":true}],"steps":[{"player_drive":true,"red":{"4":{"move":[0.6,0.2],"aim":0.4}},"blue":{}}]}
```

`rollout` 返回 `tick`、实际推进的 `advanced`、`status`、`winner` 和查询顺序一致的 `observations`。观测沿用 `observation_without_court` 的视野规则，静态地图只从初始化快照读取。可选的 `events:true` 按步输出全局赛事事件，供训练端计算奖励和诊断用，包含对局全局信息，勿直接输入局部观测策略。环境不预设奖励函数。接口直接接收比赛动作，未开放绕过驱动控制器的原始电流指令。

## 关节反馈

`mechanics:true` 只为所选己方槽位追加机械数据。例如 `observations[0].mechanics["4"].carrier` 对应车体，`aircraft` 为同一槽位的飞行器数组。未创建机构的车不返回条目。每个装配报告休眠状态、闭环销轴最大位置偏差 `closure_error_m` 和 `joints` 数组。移动副只统计垂直于滑动轴的偏差。

|每行索引|含义|
|---|---|
|0、1|装配内刚体序号和零件名，以序号区分同名零件|
|2、3|类型 `hinge`、`slide`、`fixed` 和当前是否启用|
|4|求解后相对关节坐标，转角为弧度主值，滑动距离为米|
|5|沿关节轴的角速度 rad/s 或线速度 m/s|
|6|Rapier 电机求解器最后回写的冲量，转动副 N·m·s，移动副 N·s|
|7|估算挠度大小 m|

数组按主连接每个非根刚体一行。跨支链的闭环连接单独计入关节总数，避免重复报告同一刚体。停用或休眠时速度和冲量输出零。求解器冲量不能直接当作实测轴端扭矩，挠度、齿隙和惯量需要台架标定。

## 多环境

原生 `rollout_batch` 为各路保留独立物理世界。第一次发送或改变路数时，每一路都要给 `reset`，内容与单场初始化一致。后续只需在需要重置的那一路带上它。重置在本批次动作前执行，终局不会自动开下一局。响应为按输入顺序排列的 `rollout` 结果数组。多环境与单场状态分开。无效槽位格式或队名导致整批返回错误，其他路不会提前消耗动作。

```jsonl
{"op":"rollout_batch","lanes":[{"reset":{"map":"rmuc2027","duration":420,"seed":42,"player_terrain":true},"steps":[{"player_drive":true,"red":{},"blue":{}}],"requests":[{"team":"red","slots":[4]}]},{"reset":{"map":"rmuc2027","duration":420,"seed":43,"player_terrain":true},"steps":[{"player_drive":true,"red":{},"blue":{}}],"requests":[{"team":"blue","slots":[4]}]}]}
```

原生训练版单场在至少四个逻辑核、四个席位时并行处理机器人内部关节，随后按固定顺序处理场地接触。多场模式将线程分配给独立环境，各路保留自己的机械状态、接触缓存和时钟。Windows 播放器启用 `desktop-mechanisms`，在至少四个逻辑核上使用最多四个工作线程并行处理机构、外部接触检测、观测与快照。WebAssembly 保留串行路径。单场延迟优先用 `rollout`，采样总量优先用 `rollout_batch`。两者均不等待墙钟、不绘制画面，也不调用内置 AI 代替外部策略。基准使用每四步一次观测，包含进程通信、JSON 编解码和物理计算，排除策略网络推理。
