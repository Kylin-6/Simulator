# 3D 资产

场地只随项目分发 `frontend/public/assets/map-rmuc2027-terrain.glb`。单人、联机、观战和回放共用这份 STEP 实测模型。机器人阵容、资源站状态和旧记录里的模型地址均不参与选图。

`blender/build_assets.py` 读取 `config/rules.json`，生成机器人、基地、前哨站、双面能量机关和科技核心等独立模型。Blender 导出不修改场地。

```bash
blender --background --factory-startup --disable-autoexec --python assets/blender/build_assets.py
```

macOS 已安装 Blender 时也可以使用 `/Applications/Blender.app/Contents/MacOS/Blender`。

- 单位为米，机器人前方为 +X。Blender 的 Z 高度在 glTF 导出后成为 Three.js 的 Y。
- `Chassis`、`Turret`、`GunPitch`、`Wheel_*`、`Rotor_*` 和 `ArmorRotor` 是观战端控制的动画节点。
- `TeamPrimary`、`TeamGlow` 材质由前端根据红蓝阵营着色。
- 静态几何体按材质合并，保留动画节点，降低 draw call 数量。
- 2027 场地碰撞使用 `config/player_terrain_2027.json` 中的坡面、台阶和障碍物。地图与碰撞几何需要同步核对。
- 机器人和独立机构由本项目的 Blender 程序生成。

修改模型后重新导出，再运行 `bun run build`。修改地图规则还需重新编译 Rust；后端会拒绝使用规则指纹过期的二进制。

第四章的独立机构由 `blender/chapter4.py` 生成。历史回放保留记录中的规则和动作，显示时仍加载当前场地。

当前游戏的 12 个型号在 `config/rules.json` 的 `robot_designs` 中各自定义尺寸、质量、底盘、装甲和运动参数。型号编号与 `config/player_models_2027.json`、`player/catalog.json` 一致。玩家外观的 `base_model` 仅关联现役机体。305 保留 `robot-305-spec2026v4.glb`。旧型号及其工程和尺寸报告已移除，引用这些型号的回放不再支持原阵容。

增量构建可指定 `RMUC_ASSETS=robots,structures`，机器人可用 `RMUC_ROBOTS=305,2711` 筛选。省略变量时执行完整构建。

- 工程动画节点：`ArmSlew`、`ArmMastStage`、`ArmLift`、`ArmReach`、`ArmWristYaw/Pitch/Roll`、`GripperJaw_0/1`；关节目标与仿真的 `arm_joints` 一致。
- 双轮足：`LegRF/RB/LF/LB_Upper/Lower` 和 `Wheel_0/1`；五连杆几何保存在 GLB 的 `leg_geometry` extras 中，前端按腿长解算。
- 串联腿（305）：`LegR/L_Thigh`（髋关节处）、`LegR/L_Shank`（膝关节处）和 `Wheel_0/1`；`leg_geometry` 带 `type: serial`，前端按腿长和引擎的 `hip_angle` 解算，髋角可整周旋转。
- 能量机关：每队一个 `RuneFace`，共同轴线两侧各 0.35 m；`RuneRotor`、`RuneArm_0..4`、箭头/靶区/激活环材质分别驱动灯效。 有效命中后灯臂显示金色，普通撞击短暂白闪；激活后整面灯效保持阵营色常亮，至 `active_until` 结束。反馈使用比赛时间，暂停、倍速与回放定位保持一致。
- 科技核心：`CoreCarriage/Lift/Yaw/Pitch/Roll` 对应装配坐标系的位姿，`CoreUnit` 显示插入的能量单元。

尺寸校验属于采样姿态检查；碰撞体使用低复杂度组合形状。机器人部件与未标注场地细节是本项目的工程设计，未作为赛事完整 CAD 复刻。

## RMUC 2027

### HeavyConcept 六轴快换重装

在「策略库 → 机器人模型」点选内置的 HeavyConcept，可分段观看取矿、兑矿、快换和发射，支持暂停、旋转和缩放。对战时选用含 2711 的阵容，再在「机器人外观」中为对应一方的 2711 选用 HeavyConcept。手动驾驶时对准取矿台按住 I，在装配区按 I 选择等级。在己方工位停稳并按住 J 约 6 秒换装，补给区按 O 购弹，解锁后按鼠标左键发射。首发用于激活模块。

此模型沿用 2711 的碰撞体、抓取判定、装配进度和弹道。前端以机械臂末端位置解算六轴姿态，按工位和换装进度定位拆下的模块。模型库用简化工位演示并慢放弹丸。对局和回放使用实际比赛帧。

仓库已包含 `frontend/public/assets/robot-heavy-concept.glb`。需要重新导出时，在项目根目录运行 `node scripts/build_heavy_concept.mjs "原文件路径/HeavyConcept_Interactive_Simulator.html"`。脚本只接受已核对过的源文件版本，保留关节、锁扣、夹爪和摩擦轮，修正底盘四角立柱坐标与轮罩离地间隙。用 `bun test ./scripts/heavy_concept.test.cjs` 验证导出节点与动作。

### 赛季资产

Blender 生成 305、2711、2712、2761、2762、2763、2771 的标准模型，跳过独立制作的 CAD 模型。用 `RMUC_ASSETS=season2027` 或 `RMUC_ASSETS=robots2027` 单独构建，可用 `RMUC_ROBOTS=2711,2761` 筛选。

```bash
RMUC_ASSETS=season2027 blender --background --factory-startup --disable-autoexec --python assets/blender/build_assets.py
```

- 实测地面保留标线贴图。固定场地合批前移出可动的基地、前哨站和飞镖站。双方资源站分别读取裁判帧内的 `resource_units`，缺少一方数据时保留场地与另一方的资源块。
- 重装机器人 `robot-2711/2712-spec2027.glb`：底盘和机械臂节点与工程机器人相同（`ArmSlew`、`ArmMastStage`、`ArmLift`、`ArmReach`、`ArmWristYaw/Pitch/Roll`、`GripperJaw_0/1`，双臂另有 `Aux_` 前缀），升降行程 0.64 m。升降桅杆在车体前角（`arm.base_m`，距底盘中心 0.275 m），云台座 `Turret` 立在底盘中心的立柱上，与引擎的枪口轴心同轴；机械臂在任意升降高度都在云台与发射模块的偏航扫掠范围之外，只有枪管对准抬起机械臂所在的前角时才会相碰。`LauncherModule` 含完整的模块化 42 mm 发射机构，包括托架、俯仰支架、`GunPitch`（枪管、摩擦轮、42 mm 测速模块、弹仓和相机），尺寸约 0.385×0.30×0.26 m，未装配时由观战端隐藏。裸云台座（偏航环、定位销和接插件）不属于该节点，偏航电机固定在立柱顶板下方。不含发射模块时，收纳尺寸不超过 0.6 m。
- 重装机器人 2711/2712 的底盘速度参考值均为 2.5 m/s，输入功率仍由物理引擎独立限幅。两个重装型号都带 `turn_speed_loss_per_rad_s: 0.6`：转向时驱动合力按 `1/(1+0.6·|ω|)` 折减，所以边走边转要真的掉速（实测 50 W 直行 1.85 m/s、0.8 rad/s 转向 1.51 m/s、2.0 rad/s 转向 1.24 m/s，约 -33%），其他型号没有这个参数、行为不变。
- 哨兵 2771 按自身的底盘和装甲参数生成，玩家端使用 `rm27/robot-2771-spec2027.glb`。
- 空中系统 2761/2762/2763 的 `robot-27x-spec2027.glb` 只含机库：0.30×0.30×0.20 m，前方为 +X，原点在底面中心。顶部有 `drone_count` 个停机位，`DroneBay_<k>` 标记停机坪中心和顶面；后侧嵌有裁判灯条，前侧有状态灯和图传。根节点 extras 含 `drone_count`、`drone_size_m` 和 `drone_asset`。机库没有 `Chassis` 节点，因此保持静止。
- `drone-27x-spec2027.glb` 是单架四旋翼，外形边长等于 `drone.size_m`（0.141/0.095/0.120 m）。每个桨叶的上、下和四周都有封闭护罩，格栅孔为 10 mm。顶部有 7 灯导航环（`TeamGlow`）。原点在几何中心，前方为 +X，动画节点为 `Rotor_0..3`。
- `robot-27xx-envelope.json` 按 2027 规则的收纳和展开尺寸采样；重装机器人的收纳尺寸不计发射模块，超限项记录在 `issues` 中。
