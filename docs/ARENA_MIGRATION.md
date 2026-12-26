# Arena 后端迁移

分支 `migration/arena-rust` 从 `43a69cb` 建立。Windows 本机使用 GNU Rust release 构建。原工作目录中未提交的修改未纳入本次验证。

## 第一阶段 · 回放校验和内置 AI

### 回放校验

构建后，可直接调用 Rust 引擎校验 v3、v4，不需要 Python 环境。以下命令在仓库根目录运行，`$replay` 为要核对的回放文件路径。

```powershell
cargo build --locked --release --manifest-path simulation/Cargo.toml
.\simulation\target\release\rmuc-sim.exe --verify-replay $replay
```

校验器先读取元数据、静态字段、动作和结果，再从同一个文件句柄逐帧读取、推进引擎并比较状态。动作列表仍随局长增长。只有运行时产生的 `policy_error` 事件从比较中排除。成功返回含 `verified_ticks`、`digest` 和 `winner` 的 JSON，校验失败返回非零退出码。v1、v2 返回 `null`，由 `rmuc_arena.replays.verify_replay` 交给旧实现。老版本引擎对新参数无输出时也走 Python 兼容路径。

### 内置 AI

2027 驾驶模式下，`trusted-local` 仅对 `GROUND_ADAPTERS` 中逐字节核对过的七个内置入口共享进程。它们调用相同的 `ground_policy.act`，不依赖进程随机数。若修改入口，摘要不再匹配时会按独立策略运行。修改公共控制逻辑后应复查它是否依赖全局可变状态或进程随机数。

每方的步兵和哨兵各自接收原有视野和消息，按机位保存状态，共用该方的一个串行管道。重装、其他策略和 Docker 仍独立运行。共享进程内慢决策会影响同队队列，进程异常退出会影响它负责的所有机位。当前决策算法仍为 Python。

### 本机对照

默认 2027 阵容，蓝方 7 号，`Battle.step()` 无实时限速，120 步，两次回放文件 SHA-256 一致。使用 psutil 统计进程树 USS，不含浏览器或桌面窗口。校验测试独立启动进程，约每 12 毫秒采样一次。每种模式仅测一次。

| 项目 | 原实现 | 迁移分支 |
| --- | ---: | ---: |
| AI 进程数（不计虚拟环境启动器） | 7 | 4 |
| 第 120 步后端独占内存 | 383.7 MiB | 263.8 MiB |
| 120 步耗时（不含创建对局） | 3.81 秒 | 4.12 秒 |
| 独立校验采样峰值 | 40.2 MiB | 8.9 MiB |
| 独立校验耗时 | 1.46 秒 | 0.96 秒 |

装好项目 Python 依赖并完成上述构建后，运行下列用例复核。自动对照使用 60 步，验证进程数、动作和摘要。没有验证整局帧率、跨机连接、macOS 或桌面包体积。

```powershell
python -m unittest tests.test_arena_migration tests.test_player_terrain tests.test_ground_policy.PlayerOpeningTests tests.test_driving.DrivingTests.test_reduced_teams_keep_pads_and_ai_recovers_after_slow_decision
python -m unittest tests.test_referee_training tests.test_adaptive_armor tests.test_lan.LanTests.test_mixed_sentries_fold_and_replay tests.test_lan.LanTests.test_shared_countdown_and_independent_controls tests.test_lan_host.DedicatedTests.test_training_boundary_result_and_replay tests.test_driving.DrivingTests.test_self_check_and_countdown_card tests.test_driving.DrivingTests.test_command_seat_drives_sentry_only_after_receipt_and_preserves_air_ai tests.test_driving.DrivingTests.test_no_ai_duel
```

## 第二阶段 · 场地导航和服务拆分

### 导航建图

`rmuc_arena/sdk.py` 继续提供公开的策略接口。[Rust 模块](../simulation/src/navigation.rs)负责静态图的节点连通性，检查旋转墙体、地形多边形、斜坡、路面剖面和底盘左右轮迹。按旧 SDK 的顺序遍历节点对，返回连边和 2 cm 网格的高度缓存。坐标用两个小端有符号 32 位整数打包，高度用 64 位浮点数。Python 继续计算路径代价、做 A* 搜索和动态避让。

2027 本地驾驶模式仅对 `NATIVE_NAVIGATION` 中的内置步兵、哨兵、重装入口启用。首次建图时，策略进程调用本局相同的 `rmuc-sim --navigation-graph`，子进程返回结果即退出。进程启动失败、运行超时或旧引擎返回缺少操作时，使用原 Python 建图实现。损坏的返回数据会报错。没有新增长期运行的进程。Docker、独立 SDK 和未列入的策略不接收引擎路径。

首次对照的默认图每侧 486 个节点，红方 5,634 条有向边，蓝方 5,636 条。两侧节点、连边及顺序一致。缓存的高度值最大差异为 1.67 × 10⁻¹⁶ 米，来自浮点计算。测试还比较了内置步兵的专用路网和从障碍边缘驶出的路径。

### 服务生命周期

原 `ArenaService` 拆分为 `GameResources` 和 `MatchSession`。资源对象持有预览、模型、策略目录和回放存储，`DriveRoom` 持有唯一的比赛时钟、机位和快照订阅。离线策略库在初始化时读取版本。保留 `app.state.arena` 以兼容旧的清理调用，实时状态从 `app.state.drive` 读取。引擎的 `arena` 字段、旧局记录、浏览器存储键和来源署名维持原样。

内置 AI 正常关局时先关闭标准输入，等待进程释放临时目录。Windows 的进程树终止命令超时后仍会尝试回收工作进程。

### 复测

在项目根目录完成 release 构建后运行。基准脚本只在启动脚本的 Python 环境已安装 psutil 时记录 USS。可以用 `--python` 选择安装了项目依赖的解释器。

```powershell
python scripts/benchmark_navigation.py --python .venv/Scripts/python.exe
python -m unittest tests.test_native_navigation tests.test_arena_migration tests.test_player_terrain tests.test_player_navigation tests.test_ground_policy.PlayerOpeningTests tests.test_driving tests.test_lan tests.test_lan_host tests.test_referee_training tests.test_adaptive_armor tests.test_lan_discovery tests.test_local_hosting tests.test_cloud_room
```

两种模式都使用第一阶段的 4 个 AI 进程，默认 2027 阵容，蓝方 7 号，关闭实时限速。每轮新建进程，从第一次 `Battle.step()` 开始计时，第 120 步采样后端进程树 USS。数据不包含创建对局、建图过程的瞬时内存峰值、浏览器或渲染开销。以下为每种模式三轮的中位数。

| 测量项 | Python 建图 | Rust 建图和紧凑缓存 |
| --- | ---: | ---: |
| 首步耗时 | 1.120 秒 | 0.348 秒 |
| 前 120 步耗时（含首步） | 4.653 秒 | 3.685 秒 |
| 第 120 步独占内存 | 263.3 MiB | 250.7 MiB |

Windows 本机六轮回放 SHA-256 均为 `bf65006d46eae895e3b7b93eec6f3020930e7defddd4e3dd430866dd7027c540`。首次并发运行回归和基准时发生建图超时、策略启动超时、Windows 进程退出超时。补充超时回退和正常退出后，单独运行上述 66 项测试通过，用时 146.386 秒。未复测并发压测，未验证整局帧率、跨平台表现或打包大小。
