# Arena 后端迁移第一阶段

分支 `migration/arena-rust` 从 `43a69cb` 建立。Windows 本机使用 GNU Rust release 构建。原工作目录中未提交的修改未纳入本次验证。

## 回放校验

构建后，可直接调用 Rust 引擎校验 v3、v4，不需要 Python 环境。以下命令在仓库根目录运行，`$replay` 为要核对的回放文件路径。

```powershell
cargo build --locked --release --manifest-path simulation/Cargo.toml
.\simulation\target\release\rmuc-sim.exe --verify-replay $replay
```

校验器先读取元数据、静态字段、动作和结果，再从同一个文件句柄逐帧读取、推进引擎并比较状态。动作列表仍随局长增长。只有运行时产生的 `policy_error` 事件从比较中排除。成功返回含 `verified_ticks`、`digest` 和 `winner` 的 JSON，校验失败返回非零退出码。v1、v2 返回 `null`，由 `rmuc_arena.replays.verify_replay` 交给旧实现。老版本引擎对新参数无输出时也走 Python 兼容路径。

## 内置 AI

2027 驾驶模式下，`trusted-local` 仅对 `GROUND_ADAPTERS` 中逐字节核对过的七个内置入口共享进程。它们调用相同的 `ground_policy.act`，不依赖进程随机数。若修改入口，摘要不再匹配时会按独立策略运行。修改公共控制逻辑后应复查它是否依赖全局可变状态或进程随机数。

每方的步兵和哨兵各自接收原有视野和消息，按机位保存状态，共用该方的一个串行管道。重装、其他策略和 Docker 仍独立运行。共享进程内慢决策会影响同队队列，进程异常退出会影响它负责的所有机位。当前决策算法仍为 Python。

## 本机对照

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
