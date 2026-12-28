# 双课程生成示例

> 版本：1.0.0  
> 目的：用两个真实课程证明同一套流水线、同一套 Runtime 合同可以生成结构完全不同的世界；并证明新增章节只产生 Patch，不重写既有世界。

## 0. 结论先行

| 维度 | 示例 A：大学物理·经典力学 | 示例 B：线性代数·特征值与特征向量 |
|---|---|---|
| 模式 | 首次世界 | 增量章节 |
| 世界 | `world.force-field`（力场） | `world.rank-basin`（秩域，既有） |
| Grammar | `grammar.laboratory` + `biome.industrial-basin` | `grammar.academy` + `biome.abstract-void`（扩展边缘） |
| 输入 | 牛顿定律教材/讲义 | 特征值与特征向量教材 |
| LLM 调用 | 4–5 次 | 3 次 |
| Token | ~58k | ~45k |
| 输出 | `WorldSpec 1.0.0` + Bundle | `WorldPatch` + `WorldSpec 1.1.0` |
| Godot | 同一 `WorldAdapter` | 同一 `WorldAdapter` |
| 既有内容 | 无 | 《秩域》7 区域原样保留 |

两者在运行时的差异**只有数据值**，没有学科分支、没有专用脚本。

---

## 1. 示例 A：大学物理·经典力学（首次世界）

### 1.1 输入与幂等键

```json
{
  "course": "大学物理",
  "chapter": "经典力学：质点动力学",
  "sourceText": "牛顿运动定律章节：力与运动、受力图、第二定律、第三定律、系统建模",
  "audience": "undergraduate",
  "durationMinutes": 90,
  "language": "zh-CN",
  "mode": "first-world"
}
```

```text
sourceHash = sha256("牛顿运动定律章节：力与运动、受力图、第二定律、第三定律、系统建模")
           = ef39fb882c53a8f1560e5667ad8a8aaec33a215b8acdc9f190e16eb8335c5098
idempotencyKey = sha256(
  "course.university-physics|chap.ph.newton|ef39fb882c53a8f1560e5667ad8a8aaec33a215b8acdc9f190e16eb8335c5098|undergraduate|90|zh-CN|first-world|pipeline@1.0.0"
) = 16c876e911b3f5f56ecab65bb0b900bba6d5b269089ca770015ce5a28c72fd95
```

同一键再次提交，S0 直接返回已有 `WorldSpec`，0 次 LLM。

### 1.2 阶段执行表

| 阶段 | 执行者 | 产物 | 输入 token | 输出 token | 缓存 |
|---|---|---|---:|---:|---|
| S0 | Orchestrator | 请求、幂等键、预算 | 0 | 0 | L0 未命中 |
| S1 | Agent A | `LearningDesign` + `Plan` | 6,100 | 9,800 | L1 未命中 |
| S2 | Agent B | `GameDesignSpec` | 13,800 | 9,600 | L1 未命中 |
| S3 | 规则引擎 | `grammar.laboratory` + `biome.industrial-basin` | 1,400 | 200 | L1 未命中 |
| S4 | Agent C | `WorldPlan`（7 区域） | 9,600 | 2,900 | L1 未命中 |
| S5 | Layout Solver | `WorldLayout` | 0 | 0 | 确定性 |
| S6 | Binder | 任务/NPC 绑定 | 0 | 0 | 模板命中 |
| S7 | Agent D | 40 条资产绑定 + 12 条缺失 | 0 | 0 | 资产查询缓存 |
| S8 | Compiler | `WorldSpec 2.0` + `RuntimeView 1.0` | 0 | 0 | — |
| S9 | — | 首次无 Patch | 0 | 0 | — |
| S10 | Compiler | RuntimeBundle | 0 | 0 | — |
| G4 | Validator | 0 fatal / 2 minor | 0 | 0 | — |
| G6 | Godot | 冒烟通过 | 0 | 0 | — |
| V8 可选 | 小模型 | 语义抽查 | 4,100 | 400 | — |
| **合计** |  |  | **35,000** | **22,900** | **~58k** |

延迟：S1 42 s、S2 78 s、S3 8 s、S4 36 s、V8 12 s、其余 20 s，合计约 3 分 16 秒；含排队与重试余量，目标 4–5 分钟。

### 1.3 学习设计摘要

来源：`architecture/world-generation/fixtures/newton-laws/learning-design.json`（sha256 `b8dbdffa168a64c6524d5d56dfd5195cc686fd52a87d61551444a8e7fb930894`）。

| KP | 标题 | 类型 | 难度 |
|---|---|---|---:|
| `kp.force-motion-relation` | 力与运动状态变化的关系 | relation | 2 |
| `kp.net-force-fbd` | 受力图与合外力的求法 | procedure | 3 |
| `kp.newton-second-law` | 牛顿第二定律：合外力与加速度 | relation | 4 |
| `kp.interaction-pairs` | 相互作用力对与平衡力的区别 | relation | 4 |
| `kp.third-law` | 牛顿第三定律：等大反向、异体同时 | structure | 4 |
| `kp.system-modeling` | 选择系统与内外力分析 | procedure | 5 |

- 目标：`goal.1`（受力图 + 第二定律）、`goal.2`（系统 + 第三定律）。
- 误解：4 条（运动方向=合力方向、无外力就停下、作用反作用抵消、系统边界不影响结果）。
- 评估蓝图：2 个 performance-task（`ab.goal.1`、`ab.goal.2`）。

### 1.4 游戏设计摘要

- 2 个 mission：`mission.calibrate`（校准力与运动）、`mission.system`（系统与相互作用）。
- 5 个 level、6 个主线任务、8 个活动。
- 机制：观察、测量、预测-验证、分类配对、诊断、终审。
- 玩家角色：力场校准员（Calibration Engineer），不是学生、不是法师。

### 1.5 世界规划

主题：**力场 · 经典力学观测带**。一座退役的力学测试场，力箭头以光束显现；玩家沿主路重新校准四根定律柱。

`WorldPlan` 摘要：

| regionId | 名称 | 角色 | 承载 KP | 尺寸类 | 连接 |
|---|---|---|---|---|---|
| `region.calibration-gate` | 计量门厅 | entry | —（导入） | S | → 矢量广场 |
| `region.vector-plaza` | 矢量广场 | hub | —（定向） | M | → 受力台 / 惯性轨道 / 作用反作用厅 |
| `region.fbd-bench` | 受力分析台 | teaching | `kp.net-force-fbd`、`kp.newton-second-law` | M | ↔ 广场、惯性轨道（环路） |
| `region.inertia-track` | 惯性轨道 | teaching | `kp.force-motion-relation`、`kp.newton-second-law` | L | ↔ 广场、受力台、力场核心 |
| `region.action-reaction-hall` | 作用反作用厅 | teaching | `kp.interaction-pairs`、`kp.third-law` | M | ↔ 广场、系统塔 |
| `region.system-tower` | 系统实验塔 | teaching（含终审） | `kp.system-modeling` | M | ↔ 作用反作用厅、广场（支路） |
| `region.force-core` | 力场核心 | climax | 全部 6 个 KP | M | ← 惯性轨道 |

```text
                         [力场核心 / 终审]
                                │
                         [惯性轨道 / 预测]
                                │
      [受力分析台] ──────── [矢量广场] ──────── [作用反作用厅]
           │                    │                      │
           └────── 环路 ────────┘               [系统实验塔]
                                │
                         [计量门厅 / 出生]
```

### 1.6 空间与导航

| 项 | 值 |
|---|---|
| 世界 bounds | `x[-48,48]`、`z[-48,48]`、`y[0,12]` |
| 平面尺寸 | 96 × 96 m；可玩约 6,400 m² |
| 主路 | 7 m，入口 → 广场 → 惯性轨道 → 核心 |
| 支路 | 4–5 m，广场 → 受力台 / 作用反作用厅 / 系统塔 |
| 环路 | 3.5 m，受力台 ↔ 惯性轨道 |
| 步行时间 | 入口到核心约 25 s（按 walkSpeed 4.5 m/s；含门禁停留约 65 s）；全图主线约 4–5 min |
| 建筑 | 5 座：受力实验室、作用反作用厅、系统塔、计量亭、工具棚 |
| 室内 | 3 座：`interior.fbd-lab`、`interior.action-reaction`、`interior.system-tower` |

### 1.7 NPC、任务与评估

| NPC | 角色 | 位置 | 绑定 |
|---|---|---|---|
| `npc.luo` 洛 | guide | 计量门厅 | `quest.00` |
| `npc.ce` 测 | teacher | 受力分析台 | `quest.01`、`quest.02` |
| `npc.shu` 枢 | specialist | 系统实验塔 | `quest.04` |
| `npc.zero` 零 | companion | 矢量广场 / 核心 | 提示、终审 |

| 任务 | 名称 | 区域 | 评估 |
|---|---|---|---|
| `quest.00.calibration` | 计量门厅报到 | 计量门厅 | 对话/移动检查 |
| `quest.01.fbd-calibration` | 受力图校准 | 受力分析台 | `assess.fbd` |
| `quest.02.inertia-prediction` | 惯性轨道预测 | 惯性轨道 | `assess.inertia` |
| `quest.03.action-pairs` | 作用反作用配对 | 作用反作用厅 | `assess.pairs` |
| `quest.04.system-boundary` | 系统边界诊断 | 系统实验塔 | `assess.system` |
| `quest.05.force-core` | 力场核心终审 | 力场核心 | `assess.final` |

覆盖：6/6 KP、2/2 目标、4/4 误解；每个 KP 都有实体 + 交互 + 评估。

### 1.8 资产匹配

- 运行时资产引用：40 条。
- 复用现有资产：`eq.display-screen-01`、`int.holographic-projector-01`、`env.platform-01`、`env.wall-low-01`、`furn.workbench-01`、`env.pillar-02` 等；方尖碑用宽柱组合占位。
- 缺失 12 条：3 个角色模型、力箭头 VFX、轨道小车、电梯舱、实验室环境音、2 个 UI 图标等。
- 策略：角色用胶囊占位；力箭头用 `int.holographic-projector-01` + 程序化箭头；轨道小车用盒体 + 轮子组合；全部写入 `missingAssets[]`，不伪造 assetId。

### 1.9 验证结果

| 层 | 结果 |
|---|---|
| V0 Schema | pass |
| V1 引用 | pass |
| V2 空间 | pass（1 minor：`npc.shu` 距路径 6.4 m） |
| V3 教学 | pass（6/6 KP、2/2 目标、4/4 误解） |
| V4 任务 | pass（DAG 无环、无死锁） |
| V5 资产 | pass-with-warnings（12 条缺失，均有占位/请求） |
| V6 性能 | pass（估算 draw calls 186 / 三角面 96k） |
| V7 幂等 | pass |
| V8 语义 | pass（可选） |

`status = pass-with-warnings`；`fatal = 0`。

### 1.10 运行时 Bundle

| 项 | 值 |
|---|---|
| `world-spec.json` | 约 124 KB |
| `asset-manifest.json` | 40 条引用 |
| `style-profile.json` | 工业盆地调色 |
| 计数 | 7 区域 / 5 建筑 / 3 室内 / 4 NPC / 6 任务 / 8 活动 / 18 交互物 / 6 传送门 / 40 资产 |
| `WorldAdapter` | `errors = []`；`warnings = [count mismatch]` |

> 计数 warning 是预期的：`WorldAdapter` 内置《秩域》基线计数。物理世界不为了消 warning 硬凑 7 任务/23 交互物。

---

## 2. 示例 B：线性代数·特征值与特征向量（增量）

### 2.1 基线登记（不重写《秩域》）

| 项 | 值 |
|---|---|
| 文件 | `WorldDesign-矩阵的秩/WorldSpec-矩阵的秩.json` |
| sha256 | `2da170f8f685be7c8afc6a29332b96627f95a159f381140b498d306dea092094` |
| worldId | `world.rank-basin` |
| worldVersion | `1.0.0` |
| 模块 | `mod.la.rank`（7 区域 / 5 建筑 / 3 室内 / 6 NPC / 7 任务 / 9 活动 / 23 交互物 / 6 传送门 / 54 资产） |

登记动作只有一条：把文件哈希、模块哈希、对象计数写入 `CourseWorldManifest`。**不改坐标、不改任务、不改 NPC、不换资产。**

### 2.2 新章学习设计

| KP | 标题 | 类型 |
|---|---|---|
| `kp.eigen-definition` | 特征值与特征向量的定义 | concept |
| `kp.characteristic-polynomial` | 特征多项式与特征方程 | procedure |
| `kp.eigenspace` | 特征空间与几何重数 | structure |
| `kp.diagonalization` | 可对角化的条件 | procedure |
| `kp.eigen-application` | 特征分解的应用 | relation |

- 目标：`goal.e1`（求特征值/特征向量）、`goal.e2`（对角化并解释）。
- 误解：3 条（特征向量方向也会变、特征空间只是一个向量、有重特征值就不能对角化）。
- 课时：90 分钟；评估：3 个（1 个 gate-check + 1 个 performance-task + 1 个 final）。

### 2.3 Patch 摘要

```text
patchId:      patch.la.eigen.001
kind:         add-chapter
base:         1.0.0 / sha256:2da170f8...
target:       1.1.0 / saveRevision 4
dependencies: patch.la.rank.000
modules:      mod.core, mod.la.rank, mod.la.eigen, mod.link.rank-eigen
```

| 操作 | 对象 | 说明 |
|---|---|---|
| modify | `worldScale.bounds.x[1]` | 56 → 84，向东扩 28 m |
| modify | `region.observatory-terrace.connections` | 追加一条到谱塔的连接（唯一既有对象改动） |
| add | `region.spectral-tower` | 谱塔，教学区，x[58,82] z[-8,20] |
| add | `region.eigen-garden` | 特征花园，探索区，x[58,82] z[24,42] |
| add | `building.spectral-observatory` + `interior.spectral-chamber` | 谱塔室内 |
| add | `path.spectral-bridge` / `path.eigen-garden` | 观测台→谱塔、谱塔→特征花园 |
| add | `npc.pu` 谱 | 特征值专家 |
| add | 3 个任务 / 4 个活动 / 7 个交互物 / 3 个评估 / 2 个传送门 | 只挂新区域 |
| add | 6 条资产引用 + 2 条缺失请求 | 光谱棱镜、特征墙 |

> `worldScale.size` 与 `playableAreaSqM` 由 `bounds` 派生，编译器在应用补丁后重算，不作为独立 op。

未改：旧 7 区域的边界、任务、NPC、建筑、资产；旧 7 任务的状态与证据；旧 6 NPC 的位置与人格。

### 2.4 空间扩展

```text
                         [秩核心]（既有）
                            │
        [增广诊断院] ── [主元大道] ── [可逆性观测台] ══ [谱塔]（新）
                            │                          │
                       [主元广场]                 [特征花园]（新）
                            │
                      [南岸渡口]（既有）
```

- 新 bounds：`x[-56,84]`、`z[-68,44]`、`y[-1.2,12]`。
- 新桥：5 m 宽，从 `[50,6]` 到 `[58,6]`。
- 花园支路：4 m 宽，从谱塔南侧 `[70,20]` 到 `[70,24]`。
- 谱塔：24×28 m 区域（672 m²，S 区），建筑 18×16 m，室内 18×16 m。
- 特征花园：24×18 m 开放区，可选支线。
- 主路仍从南岸渡口到秩核心；新章节挂在东侧，不改变原主线。

### 2.5 进度保护

存档 `3 → 4` 迁移：

| 步骤 | 规则 |
|---|---|
| 解锁区域 | 若 `quest.04.invertibility` 完成 → `unlockedRegions += region.spectral-tower` |
| 开放任务 | 若 `quest.04` 完成 → `quest.06.spectral-gate = available` |
| 玩家位置 | 原区域未变 → 精确保留位置/朝向 |
| 学习进度 | 旧 7 个 KP 的 `mastery` 原样保留；新 5 个 KP 追加 |
| 已完成任务 | `quest.00`–`quest.05` 状态不变；证据不删 |
| 新门禁 | `open-if-prerequisite-met`：老玩家满足前置自动打开 |

### 2.6 验证结果

| 层 | 结果 |
|---|---|
| V0 Schema | pass |
| V1 引用 | pass |
| V2 空间 | pass（新桥连通、谱塔可达） |
| V3 教学 | pass（新 5/5 KP、2/2 目标、3/3 误解；旧覆盖不变） |
| V4 任务 | pass（新 DAG 无环；老任务不回退） |
| V5 资产 | pass-with-warnings（2 条缺失，占位） |
| V6 性能 | pass（预算内） |
| V7 幂等 | pass（Patch 重复 apply 为 no-op） |
| V8 语义 | pass |
| 进度防火墙 | pass（6 条硬规则全部满足） |

`status = pass-with-warnings`；`fatal = 0`；可原子应用。

### 2.7 回滚

```text
snapshot: snapshots/world.rank-basin/1.0.0/
strategy: inverse-patch
verify:   回滚后 RuntimeView 哈希 == 2da170f8...
smoke:    重新进入观测台，任务状态不变
```

回滚目标 < 60 秒；新 Bundle 保留，仅切换指针。

### 2.8 Token 与缓存

| 阶段 | 输入 | 输出 | 缓存 |
|---|---:|---:|---|
| S1 新章 A | 5,600 | 8,900 | LD 旧章不重跑 |
| S2 新章 B | 11,200 | 8,400 | 机制目录命中 |
| S3 Grammar | 0 | 0 | 100% 复用 academy/historic |
| S4 C 增量 | 8,400 | 2,600 | 样式/资产词汇 90% |
| S6/S7 | 0 | 0 | 模板/资产查询命中 |
| **合计** | **25,200** | **19,900** | **~45k** |

LLM 调用 3 次（A/B/C）；延迟约 3 分 10 秒；相比整世界重建（~120k）节省约 62%。

---

## 3. 同一 Runtime 证明

### 3.1 合同面：两个 Bundle 都满足同一组必填字段

| 必填顶层字段 | 秩域 v1.1 | 力场 v1.0 |
|---|---|---|
| `schemaVersion` | `world-spec/1.0` | `world-spec/1.0` |
| `worldId` | `world.rank-basin` | `world.force-field` |
| `worldVersion` | `1.1.0` | `1.0.0` |
| `title` / `worldTheme` / `worldPremise` | ✓ | ✓ |
| `coordinateSystem` | Y-up / 米 / 右手 | Y-up / 米 / 右手 |
| `worldScale` | ✓ | ✓ |
| `regions` / `terrain` / `paths` | 9 / ✓ / ✓ | 7 / ✓ / ✓ |
| `buildings` / `interiors` / `landmarks` | 6 / 4 / ✓ | 5 / 3 / ✓ |
| `npcs` / `quests` / `activities` / `interactables` | 7 / 10 / 13 / 30 | 4 / 6 / 8 / 18 |
| `spawnPoints` / `portals` / `navigation` | ✓ | ✓ |
| `assetReferences` / `missingAssets` | 60 / ✓ | 40 / ✓ |
| `learningMappings` / `assessmentPlan` | ✓ | ✓ |
| `telemetry` / `performanceBudget` / `artDirection` | ✓ | ✓ |
| `provenance` | ✓ | ✓ |

> 两个 Bundle 的 `schemaVersion` 都是 `world-spec/1.0`；2.0 是系统记录，不直接给当前 Godot。

### 3.2 消费面：`WorldAdapter` 只认字段，不认学科

| Runtime 消费点 | 用的字段 | 秩域 | 力场 |
|---|---|---|---|
| `WorldAdapter._index_all()` | `regions[]`、`buildings[]`、`interiors[]`、`npcs[]`、`quests[]`、`activities[]`、`interactables[]`、`portals[]`、`paths[]`、`landmarks[]` | ✓ | ✓ |
| `_validate()` 必填字段 | 29 个顶层字段 | ✓ | ✓ |
| `_validate()` 资产检查 | `assetReferences[].assetId` ∈ manifest | ✓ | ✓ |
| `_validate()` 教学映射 | `learningMappings[].worldRegionId`（或 `regionId`）∈ regions/interiors；1.0 基线用 `regionIds[]`，由 WGS V1-07 检查 | ✓（WGS 检查通过） | ✓ |
| `WorldManager` | `worldScale.bounds`、`regions[].bounds/polygon`、`spawnPoints` | ✓ | ✓ |
| `TerrainBuilder` | `paths[].points/width`、`terrain` | ✓ | ✓ |
| `BuildingLoader` | `buildings[]`、`interiors[]` | ✓ | ✓ |
| `NPCManager` | `npcs[].location` | ✓ | ✓ |
| `QuestManager` | `quests[]`、`activities[]`、`interactables[]` | ✓ | ✓ |
| `Minimap` | `paths[]`、`regions[]` | ✓ | ✓ |

没有任何一处读取 `subjectArea`、`courseId` 或「物理/线代」标志。学科差异只存在于数据值里。

### 3.3 差异面：只有数据，没有分支

| 维度 | 秩域 v1.1 | 力场 v1.0 | 是否影响 Runtime |
|---|---|---|---|
| 区域数 | 9 | 7 | 否，数组长度 |
| 建筑数 | 6 | 5 | 否，数组长度 |
| 室内数 | 4 | 3 | 否，数组长度 |
| NPC 数 | 7 | 4 | 否，数组长度 |
| 任务数 | 10 | 6 | 否，数组长度 |
| 资产数 | 60 | 40 | 否，manifest 条目 |
| 主题/调色 | 象牙/青绿/黄铜 | 灰钢/锈橙/青绿 | 否，`artDirection` 数据 |
| Grammar | academy | laboratory | 否，仅生成期使用 |

### 3.4 合同测试（规划）

对两个 Bundle 运行同一组检查：

```text
1. JSON 可解析，顶层是 object
2. 29 个必填字段全部存在
3. 每个对象数组元素有唯一 ID
4. 所有 regionId / buildingId / interiorId / npcId / questId / activityId / interactableId / portalId / pathId / landmarkId 引用可解析
5. assetReferences[].assetId 全部存在于 asset-manifest.json
6. learningMappings[].regionIds[]（或 1.0 单值 worldRegionId/regionId）存在于 regions/interiors
7. portals 成对（exitPortalId 互指）
8. spawnPoints 至少一个，且在可行走区域
9. 无 `subjectArea` / `courseId` / `physicsOnly` / `linearAlgebraOnly` 等学科专用字段
10. WorldAdapter._validate().errors == []
```

预期结果：

| 检查 | 秩域 | 力场 |
|---|---|---|
| 1–9 | pass | pass |
| 10 errors | `[]` | `[]` |
| 10 warnings | 计数与基线不同（advisory） | 计数与基线不同（advisory） |

### 3.5 冒烟测试（规划）

不修改 `godot-client`，用数据替换：

1. 复制客户端到临时目录。
2. 写入秩域 v1.1 Bundle → 启动 → 出生在南岸渡口 → 走到主元展厅 → 进入室内 → 保存/加载 → 退出。
3. 写入力场 v1.0 Bundle → 启动 → 出生在计量门厅 → 走到矢量广场 → 接受 `quest.01` → 进入受力实验室 → 保存/加载 → 退出。
4. 两次都不改任何 `.gd`/`.tscn`；只换 `data/world-spec.json` 与 `data/asset-manifest.json`。

**通过标准**：无脚本错误、无 `WorldAdapter` error、玩家可移动、任务可接受、室内可进出、存档可恢复。

### 3.6 已知限制

- `WorldAdapter` 的计数 warning 对两个世界都会出现；这是基线提示，不是合同错误。
- 当前客户端一次只加载一个 `world-spec.json`；切换课程世界是部署级数据替换，不是运行时热切换。
- 多世界同时驻留、跨世界流式加载需要未来 Runtime 能力；本架构不修改客户端，只预留 `worldId` / `worldVersion` / 模块索引。
- 物理世界缺少 3 个角色模型，使用占位；这不影响「同一 Runtime」证明，但影响最终美术。
- 新室内 `interior.spectral-chamber` 的 `.tscn` 不在本架构生成；冒烟前用现有室内场景占位，或把它列入缺失清单；不修改 `godot-client` 代码。

---

## 4. 成本对比

| 场景 | Naive token | WGS token | 节省 | LLM 调用 | 延迟 |
|---|---:|---:|---:|---:|---:|
| 首次世界（物理） | ~240k | ~58k | ~76% | 4–5 | 4–5 min |
| 新章节（线代特征值） | ~200k | ~45k | ~77% | 3 | 3–4 min |
| 新区域 | ~80k | ~15k | ~81% | 1 | 1–2 min |
| 修改区域 | ~40k | ~6k | ~85% | 0–1 | < 1 min |
| NPC 对话 | ~8k | ~1k | ~87% | 0–1 小 | < 1.5 s |
| 重新进入 | ~20k | 0 | 100% | 0 | < 1 s |

> 估算口径：1 token ≈ 3 bytes；Naive 指每次把完整资产库 + 完整教材 + 完整上游 JSON 塞进 Prompt。

---

## 5. 验收清单（逐条对应需求）

| 需求 | 位置 | 状态 |
|---|---|---|
| 8 份文档 | `architecture/world-generation/` 下 8 个 md + README | ✓ |
| 用户输入 → Godot 完整流程图 | `generation-pipeline.md` §5（Mermaid + 文本备用） | ✓ |
| A/B/C/D/Validator 职责 | `agent-responsibilities.md` §3–§7 | ✓ |
| 哪些用 LLM/程序/DB/规则/缓存 | `agent-responsibilities.md` §0–§1、§9 | ✓ |
| 10 项 Token 优化 | `token-optimization.md` §2–§11 | ✓ |
| 六种场景调用流程 | `incremental-generation.md` §5 | ✓ |
| World Grammar + Biome（8 种 Grammar / 7 种 Biome） | `world-template-system.md` §3–§4 | ✓ |
| 模板不变成固定地图 | `world-template-system.md` §8 | ✓ |
| WorldPatch 全字段 | `incremental-generation.md` §2 | ✓ |
| 增量不丢进度 | `incremental-generation.md` §6 | ✓ |
| 验证 + 有限重试 + 降级 | `generation-validation.md` §2–§6、`failure-recovery.md` §2–§3 | ✓ |
| 线性代数示例 | 本文 §2 | ✓ |
| 物理示例 | 本文 §1 | ✓ |
| 同一 Runtime 证明 | 本文 §3 | ✓ |
| 不修改 godot-client | `generation-pipeline.md` §1.3、§8、§11 | ✓ |
| 不重写 Learning/Game Design | `generation-pipeline.md` §4.1、§11 | ✓ |
| 不重新设计《秩域》 | 本文 §2.1；`incremental-generation.md` §1.4 | ✓ |
| 不生成 Godot 场景代码 | `generation-pipeline.md` §1.3、§12 | ✓ |
| 不为多 Agent 而拆分 | `agent-responsibilities.md` §1、§9 | ✓ |

---

## 6. 复现所需的最小产物

| 产物 | 用途 |
|---|---|
| `CourseWorldManifest`（物理/线代） | 世界身份与模块索引 |
| `LearningDesign`（物理/线代新章） | 教学输入 |
| `GameDesignSpec`（物理/线代新章） | 玩法输入 |
| `WorldPlan`（物理/线代新章） | 语义空间图 |
| `WorldSpec 2.0`（物理/线代） | 系统记录 |
| `RuntimeView 1.0`（物理/线代） | Godot 输入 |
| `WorldPatch`（线代特征值） | 增量证据 |
| `ValidationReport`（两份） | 质量证据 |
| `GenerationRecord`（两份） | token/耗时证据 |
| `runtime-contract` 检查结果 | 同 Runtime 证据 |

> 本文是架构与接口规划，不含真实 Godot 场景代码；上述产物为结构化 JSON，可由后续实现按本文合同产出。
