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

## 第三阶段 · 2027 玩家模式内置 AI

`migration/arena-rust` 的 `trusted-local` 玩家对局使用单个 `rmuc-sim`。Rust 按引擎 tick 调度机位、采样各自视野、保留跨帧指令，处理步兵和哨兵的任务、补给、瞄准与姿态，以及实测地图寻路、过障、重规划和指挥标点巡逻。开局、关局和重置时，策略状态和路网随对局创建和释放。

机库飞行继续使用引擎原有实现。2711 和 2712 的专用取矿、装配和战斗脚本经 SHA-256 校验后在 Python 宿主内执行，每个机位独立保存 SDK 和状态。重装的接近路线建图复用当前模拟器。Python 仍处理玩家输入、外部策略的超时隔离、通信和回放记录。外部策略、非玩家比赛及 Docker 保留原有执行方式。

### 本机对照

使用上一阶段 `521be1c` 的 Python 代码和 release 引擎对照。默认 5v5，蓝方 7 号，种子 42，每版三轮交替运行。每轮启动新进程并校验回放。表中为中位数。初始化统计 Battle 构造耗时，前 120 步耗时包含首步。P95 和超时次数只统计第 2 到 120 步。USS 为第 120 步时整棵后端进程树的独占内存，不含浏览器、渲染或瞬时峰值。

| 指标 | 上一阶段 | 此次 |
| --- | ---: | ---: |
| Python 策略子进程 | 4 | 0 |
| 初始化 | 2.439 s | 0.325 s |
| 首步 | 424 ms | 294 ms |
| 前 120 步 | 3.948 s | 2.275 s |
| 单步 P95 | 48.9 ms | 29.4 ms |
| 超过 50 ms | 5 次 | 2 次 |
| USS | 251.3 MiB | 71.8 MiB |

六轮最终物理摘要相同。不同数学库的角度计算存在末位差异，回放逐份按记录的指令验证。Windows release 程序从 5,999,581 增至 6,374,868 字节。首步仍有建图开销，短测结果不代表整场比赛、客户端帧率或安装包大小。

```powershell
cargo build --locked --release --manifest-path simulation/Cargo.toml
python scripts/benchmark_navigation.py --python .venv/Scripts/python.exe --baseline-root <上一阶段源码目录> --baseline-engine <上一阶段模拟器路径>
```

省略两个基线参数时，脚本在当前版本中禁用内置机位的原生适配，作为逐机位独立工作进程对照。

正式版回归在上一阶段的测试清单中加入 `tests.test_sentry_navigation`，并运行完整的 `tests.test_ground_policy`。84 项中 82 项首次通过。独立建图测试的红蓝两个子项收到空结果，旧策略对照在启动工作进程时超时。未修改程序和断言，两项单独复测均通过。复测的启动拦截覆盖建局、60 步预决策与执行、关局，确认内置机位只启动一次 `rmuc-sim`。

## 第四阶段 · 重装、实时控制和首帧建图

2027 玩家场地使用 `trusted-local` 且所有 AI 机位均通过内置策略摘要校验时，2711、2712 和其余内置机位共用一个 `rmuc-sim` 进程。重装取件、翻转、安装、双发射机构控制和战斗决策均在 Rust 内执行。自定义策略继续使用原有隔离路径。

Rust 按 10 Hz 决策、20 Hz 执行避障与控制。普通玩家每步只需一次 `builtin_step` 请求，模拟器返回帧和实际生效的回放指令，随后利用剩余时间准备下一次决策，并通知宿主采样输入。Python 仍负责房间、玩家输入、指挥标记、暂停和回放存储。指挥席需要额外读取规划结果。

建局时限制并行线程数，预建导航图并缓存高度采样，2712 复用取件导航图。建图耗时计入建局。基准脚本沿用第三阶段的运行方式，基线为 `757a6a9` 的源码及对应 release 程序。

### 本机对照

Windows 默认 5v5 阵容，蓝方 7 号位，直接调用 Battle，不按墙钟限速。两版交替各跑三次，取各项中位数。

| 指标 | 第三阶段 | 第四阶段 |
| --- | ---: | ---: |
| 建局 | 260 ms | 198 ms |
| 首步 | 283 ms | 20 ms |
| 建局至首步完成 | 540 ms | 218 ms |
| 120 步执行 | 2.039 s | 1.472 s |
| 后续 119 步 P95 | 26.21 ms | 20.03 ms |
| 进程树 USS | 73.0 MiB | 63.9 MiB |

第四阶段建图中位数为 49.4 ms。首次运行建局至首步完成分别为 881 ms 和 702 ms。上述数据不包含客户端渲染。六份回放逐份校验通过，两版指令存在浮点差异，跨版本摘要不同。

正式版 85 项回归全部通过，另通过 Rust 台阶边缘回归。玩家场地红方 2711、蓝方 2712 对局跑满 8400 步，双方均完成换装，无无效指令和策略诊断。2711 完成三级翻转后可在下台阶时边走边对齐，避免原地等待。未启用玩家场地的旧 Battle 调用仍观察到三级翻转对位失败。Windows release 模拟器由 6,374,868 增至 6,613,458 字节。

## 第五阶段 · 独立运行和联机

Windows 发布版共用 `artinx-player.exe`。同一进程托管前端文件、HTTP、WebSocket、机位、控制采样、仿真、回放与高光索引。程序使用 `player/catalog.json` 内嵌的 2027 车型、皮肤、性能和经济数据。调整这些数据时需与旧接口进行对照，并重新构建。自编 Python 策略及旧版解释器仍可用于开发和测试，不放入发布包。

- 用 `bun run setup` 构建服务端和前端。Windows GNU 可用 MinGW-w64 或将 `ARTINX_ZIG` 指向 Zig 0.13.0。资源指纹写入 `frontend/dist/build.txt`。
- 用 `bun run start` 或 `Play-ARTINX-Soul.cmd` 启动。专职主持可从主菜单选网卡，或通过 `Host-ARTINX-Soul.cmd --host <本机局域网 IPv4>` 启动。玩家和主持台使用独立监听地址。
- Linux 联机包提供 Rust 源码和前端。执行 `sh scripts/serve_lan.sh` 后直接启动 Rust 服务。云房用 `artinx-player --room`，读取 systemd 凭据目录，校验客户端证书和八位邀请码。玩家只能通过安装包中预设的云房地址使用邀请。
- 新存档保存在 `.arena_data/native` 或 `RMUC_USER_DATA` 下的 `native` 子目录。Rust 只读加载同一数据目录下的 `cup-data/arena.sqlite3`，旧回放和视频分别从 `cup-data/replays` 和 `cup-data/videos` 读取。搬家时保留整个 `cup-data` 目录。旧记录只在本机可见，不能在游戏内删除。回放仍使用 v4，保存实际指令，并用帧偏移索引截取高光。
- 运行 `bun run test:history` 验证新旧存档合并、旧库损坏、搬家、分段播放和联机隔离。
- 原 Python 服务、打包工具、Blender 脚本和测试保留在开发仓库。构建回放校验器后运行 `bun run test:player`，也可用 `node scripts/test_native_player.cjs <解压后的游戏目录>` 验证成品。用 `node scripts/test_native_cloud.cjs <本机私网 IPv4> <OpenSSL 可执行文件路径>` 验证临时证书下的云房。

```powershell
python scripts/package_full.py --engine player/target/release/artinx-player.exe --output build/ARTINX-Soul
python scripts/package_lan.py --windows-exe player/target/release/artinx-player.exe
```

本机验证覆盖 Windows 单人、双机位联机、跨阵营信息过滤、控制序号、暂停恢复、高光切片、回放校验、专职主持台、云房双向 TLS 与实时快照。Edge 无头测试完成编队、驾驶、退出、回放播放和导出。游戏包、主持包、Linux 部署包与临时证书云房包均检查过文件清单。未在 Linux 实机或公网环境部署，未测弱网与十人并发。第四阶段性能数字属于当时的模拟器基准。
