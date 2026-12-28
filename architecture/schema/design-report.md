# 设计报告：WorldSpec 与通用 Schema 架构

日期：2026-12-06  
角色：Agent 01 — WorldSpec & Universal Schema Architect  
范围：引擎无关数据合同、Schema、验证器、兼容性分析、迁移建议、跨 Agent 接口规范  
不改动：`godot-client/`、Learning Design、Game Design、主元盆地设计、Asset Manifest

---

## 1. 执行摘要

本设计为“AI 开放世界学习游戏”建立了一套**单一根合同 + 分实体合同 + 公共定义**的数据架构。它把 17 类实体拆成 8 个可独立引用的 JSON Schema 文件，配一个零依赖验证器，并用现有《秩域·主元盆地》WorldSpec 做了真实回归。

关键结果：

- 现有 `WorldSpec-矩阵的秩.json`（148 KB，7 区域、5 建筑、3 室内、6 NPC、7 任务、9 活动、23 交互物、6 传送门、54 资产引用）在新 Schema 与验证器下 **0 error / 0 warning / PASS**。
- 示例世界《光域·叶绿体研究站》覆盖 17 类实体、`chapters`、`expansion`、`revision`、`dialogues`、`WorldState` 与 `WorldPatch`，同样 **0 error / 0 warning / PASS**。
- 没有修改 `godot-client`，没有改 Asset Manifest，没有重写主元盆地。
- v1 的 `scenePath`、`dialogueTree`、`navigation.*.scene`、`coordinateSystem.engine/renderer`、`buildNotes` 作为兼容字段保留，文档标记 deprecated；新内容改用 `sceneKey`、顶层 `dialogues`、`extensions.godot`。

一句话：**旧世界不用改，新世界有地方长，验证器能判卷，运行时只读一个入口。**

---

## 2. 项目约束与设计边界

### 2.1 已确认约束

- 每门课程一个独立世界，`worldId` 唯一；不同世界不能混 NPC、任务、地图、存档。
- 同一课程新增章节应扩展已有世界，不重新生成整张地图。
- 目标引擎 Godot 4.7.2、GDScript、Compatibility Renderer、Web/HTML5、固定正交等距相机。
- 现有垂直切片《秩域·主元盆地》正在由 Godot Runtime Agent 开发，不能干扰。
- 当前阶段以合同、Schema、验证规范为主，不修改运行时。

### 2.2 非目标

本设计**不做**：

- 不实现 Godot 场景加载、导航烘焙、任务运行时。
- 不重新设计《秩域·主元盆地》的地图、任务、NPC、资产。
- 不重写 Learning Design / Game Design 的教学目标与任务结构。
- 不把 Schema 绑到 Godot 节点树、`NodePath`、`res://` 路径。
- 不把 AI 生成的自然语言直接当运行时数据；所有可执行内容必须落到 ID 与字段。

---

## 3. 合同分层

```text
architecture/schema/
├── schema-common.json           # 24 个公共 $defs：ID、坐标、资产、条件、版本、溯源
├── world-spec-schema.json       # 世界根合同 + 坐标/尺度/章节/扩展/地标/出生点/导航/资产/预算/美术
├── region-spec-schema.json      # RegionSpec + TerrainSpec + PathSpec
├── building-spec-schema.json    # BuildingSpec + InteriorSpec + PortalSpec
├── npc-spec-schema.json         # NPCSpec + DialogueSpec
├── quest-spec-schema.json       # QuestSpec + Objective/Evidence/Reward
├── activity-spec-schema.json    # ActivitySpec + InteractionContract + InteractableSpec
├── assessment-spec-schema.json  # AssessmentSpec + LearningMapping + KnowledgePointCoverage
├── world-state-schema.json      # WorldState + LearningProgress + WorldPatch + SaveEnvelope
└── validate-world.mjs           # 零依赖验证器：结构 + 语义 + 存档 + 补丁
```

设计取舍：

1. **一个根合同，不是 17 个互不相干的文件。** 世界必须能一次加载、一次校验；分文件只是为了让实体合同可复用、可单独引用。
2. **公共定义集中。** `id`、`vec3`、`bounds`、`assetRef`、`condition`、`revision`、`provenance` 只写一次，避免各实体各写一套坐标/资产规则。
3. **实体用 `$defs` 而不是复制。** `TerrainSpec` 在 `region-spec-schema.json`，`PortalSpec` 在 `building-spec-schema.json`，根合同用相对 `$ref` 组合。
4. **引擎差异放 `extensions`。** 核心合同不出现 Godot 节点、场景路径、渲染器枚举。

---

## 4. 17 类实体覆盖

| # | 实体 | 合同位置 | 关键字段 | 运行时用途 |
|---|---|---|---|---|
| 1 | WorldSpec | `world-spec-schema.json` 根 | worldId、worldVersion、revision、chapters、expansion | 世界加载、存档归属、扩展 |
| 2 | RegionSpec | `region-spec-schema.json` 根 | bounds、connections、buildings、quests | 区域流式加载、地图、可达性 |
| 3 | TerrainSpec | `region-spec-schema.json#/$defs/TerrainSpec` | base、layers、ramps、cliffs | 地面、台地、坡道、导航 |
| 4 | PathSpec | `region-spec-schema.json#/$defs/PathSpec` | points、width、from/to | 道路、引导、导航 |
| 5 | BuildingSpec | `building-spec-schema.json` 根 | footprint、height、entrance、interiorId | 建筑外壳、入口、室内绑定 |
| 6 | InteriorSpec | `building-spec-schema.json#/$defs/InteriorSpec` | bounds、spawn、zones、layoutObjects | 室内场景、布局、交互 |
| 7 | NPCSpec | `npc-spec-schema.json` 根 | location、questIds、interactionRules、characterAssetId | NPC 放置、对话、任务 |
| 8 | DialogueSpec | `npc-spec-schema.json#/$defs/DialogueSpec` | startNodeId、nodes、choices | 对话树、分支、效果 |
| 9 | QuestSpec | `quest-spec-schema.json` 根 | objectives、activityIds、evidenceIds、prerequisites | 任务状态机、解锁 |
| 10 | ActivitySpec | `activity-spec-schema.json` 根 | type、regionId、interaction、assessmentId | 互动活动、判分入口 |
| 11 | AssessmentSpec | `assessment-spec-schema.json` 根 | validator、passCriteria、feedback、scoring | 评估、证据、反馈 |
| 12 | AssetReference | `world-spec-schema.json#/$defs/AssetReference` | assetId、usedIn、role | 资产清单、预算、加载 |
| 13 | SpawnPoint | `world-spec-schema.json#/$defs/SpawnPoint` | scene、position、facing | 开局、传送落点 |
| 14 | PortalSpec | `building-spec-schema.json#/$defs/PortalSpec` | from/to、exitPortalId | 室内外切换、双向回指 |
| 15 | NavigationSpec | `world-spec-schema.json#/$defs/NavigationSpec` | outdoor、interiors、pathfinding | 导航烘焙、NPC 寻路 |
| 16 | WorldState | `world-state-schema.json` 根 | player、quests、regions、learning、appliedPatches | 存档、读档、迁移 |
| 17 | LearningProgress | `world-state-schema.json#/$defs/LearningProgress` | objectives、knowledgePoints、summary | 掌握度、证据、学习汇总 |

---

## 5. 六个核心设计决策

### 5.1 世界独立性：worldId 是硬边界

- `worldId` 每门课程唯一，例如 `world.rank-basin`、`world.photosynthesis-001`、`linear-algebra-001`。
- 存档必须带 `worldId`；验证器 `STATE-001` 拒绝跨世界读档。
- NPC、任务、区域、活动、资产引用都以世界为单位；不存在“全局 NPC 池”。
- `courseId`、`chapterId` 是可选的二级归属，用于课程/章节聚合，但不替代 `worldId`。

### 5.2 世界扩展：base + patches，只加不删

- `expansion.mode` 支持 `single-file` 与 `base-plus-patches`。
- 新章节追加 `chapters[]` 条目，用补丁新增区域/建筑/NPC/任务/活动/对话/评估。
- 补丁操作只允许 `add / update / unlock / deprecate / replace`，没有 `delete`。
- `revision` 单调 +1；`baseRevision` 必须等于当前 revision，`targetRevision = baseRevision + 1`。
- 已有地图几何不重生成；新增区域通过 `connections`/`Portal` 接入。
- 旧 ID 永不复用；弃用用 `deprecate` + `replacedBy`。

### 5.3 坐标：米、Y-up、+Z 前、室内局部

- 世界单位米，Y-up，`+X` 东、`-Z` 北、`+Z` 南，右手系。
- 资产前向 `+Z`、原点底部中心、`minY=0`、缩放 1。
- 建筑 `footprint` 是世界坐标 AABB；`height` 推荐屋顶绝对高度。
- 室内 `bounds/spawn/zones/layoutObjects` 是局部坐标，原点在室内地面中心。
- 室内通过 Portal 锚定世界；运行时独立加载，不把整间室内搬到世界坐标。
- 只允许绕 Y 轴 yaw；`rotation.y = atan2(dir.x, dir.z)` 与 Godot 一致。

### 5.4 资产：只认 assetId

- 所有资产引用只允许 `assetId`，可写字符串或 `{assetId, role, transform}`。
- 禁止 `path/url/file/src`；验证器 `ASSET-003` 直接报错。
- `assetId` 必须存在于 Asset Manifest（`ASSET-001`），并建议在 `assetReferences` 登记（`ASSET-002`）。
- 缺失资产用 `missingAssets` 请求 + `procedural.*` 占位，不伪造路径。
- AI 不能“随手填一个模型路径”；路径解析是运行时/Manifest 的职责。

### 5.5 版本：四轴分离

| 轴 | 作用 | 例子 |
|---|---|---|
| `schemaVersion` | 合同代际 | `world-spec/2.0` |
| `worldVersion` | 内容版本 | `2.0.0` |
| `revision` | 补丁序号 | `2` |
| `stateVersion` | 存档结构 | `1.0.0` |

- 同一 major 内向后兼容；删除/改语义升 major。
- v1 字段保留为 deprecated，双读一个周期后再删。
- 存档迁移先备份、再迁移、再校验；不允许空存档覆盖。
- 补丁全有或全无；不部分应用。

### 5.6 验证：结构 + 语义 + 教学完整性

验证器分两层：

1. **JSON Schema 结构**：类型、必填、枚举、pattern、范围、数组、`oneOf/anyOf/allOf/not`、`$ref`、`additionalProperties`。
2. **语义**：ID 唯一/跨类型复用、坐标边界、资产 Manifest、场景连接、Portal 双向回指、建筑/室内互指、NPC 任务/对话/角色资产、任务依赖环、区域可达性、教学目标映射、知识点覆盖、区域/室内内容承载、计数、存档一致性、补丁操作合法性。

当前规则代码：`ID-001/002`、`COORD-001~008`、`ASSET-001~006`、`LINK-001~014`、`QUEST-001~004`、`TEACH-001/004~009`、`REACH-001~003`、`COUNT-001`、`STATE-001~009`、`PATCH-001~010`。

---

## 6. 兼容性验证结果

### 6.1 现有《秩域·主元盆地》

命令：

```bash
node architecture/schema/validate-world.mjs \
  "WorldDesign-矩阵的秩/WorldSpec-矩阵的秩.json" \
  --manifest "assets/manifest/asset-manifest.json"
```

结果：

```text
World: world.rank-basin  Schema: world-spec/1.0
错误: 0  警告: 0
实体: regions=7  interiors=3  buildings=5  paths=10  npcs=6  quests=7  activities=9  interactables=23  portals=6  landmarks=6  assetReferences=54  missingAssets=26  learningMappings=4  assessmentPlan=5
RESULT: PASS
```

结论：**现有地图数据不需要修改**。Schema 对 v1 的 `world.rank-basin`、对象 `worldScale.size`、`scenePath`、内联 `dialogueTree`、非场景 Path 端点、`locked-until-*` 状态、`sphere+rings` 占位形状、`interiorId: null`、`spawn: null` 都做了兼容。

### 6.2 示例世界《光域》

```text
World: world.photosynthesis-001  Schema: world-spec/2.0
错误: 0  警告: 0
实体: regions=2  interiors=1  buildings=1  paths=1  npcs=1  quests=1  activities=1  interactables=1  portals=2  landmarks=1  assetReferences=5  missingAssets=1  learningMappings=1  assessmentPlan=1
RESULT: PASS
```

示例覆盖：

- 17 类实体全部出现；
- `chapters`（base + planned）、`expansion`、`revision`、`compatibility`；
- 顶层 `dialogues`、`WorldState`、`WorldPatch`；
- 室内外 Portal 双向回指；
- 教学目标 → 活动 → 评估 → 证据 → 知识点覆盖完整链路。

### 6.3 示例补丁

```text
错误: 0  警告: 0
RESULT: PASS
```

补丁新增 `region.calvin-chamber`、`path.calvin-branch`、`act.02.calvin`、`quest.02.calvin`，更新 `chap.calvin-cycle` 状态；不删除、不覆盖、不重生成既有区域。

---

## 7. 交付物清单

| 文件 | 作用 |
|---|---|
| `schema-common.json` | 24 个公共定义 |
| `world-spec-schema.json` | 世界根合同 |
| `region-spec-schema.json` | 区域/地形/路径 |
| `building-spec-schema.json` | 建筑/室内/传送门 |
| `npc-spec-schema.json` | NPC/对话 |
| `quest-spec-schema.json` | 任务/目标/证据/奖励 |
| `activity-spec-schema.json` | 活动/交互/交互物 |
| `assessment-spec-schema.json` | 评估/学习映射/知识点覆盖 |
| `world-state-schema.json` | 存档/学习进度/补丁 |
| `validate-world.mjs` | 零依赖验证器 |
| `schema-versioning.md` | 版本、兼容、迁移、补丁协议 |
| `coordinate-standard.md` | 坐标、朝向、室内外转换 |
| `validation-rules.md` | 全部校验规则与 CLI |
| `field-reference.md` | 17 类实体字段速查 |
| `example-world.json` | 完整示例世界 |
| `example-world-state.json` | 示例存档 |
| `example-world-patch.json` | 示例增量补丁 |
| `compatibility-analysis.md` | 现有世界逐项兼容分析 |
| `migration-guide.md` | v1→v2 迁移步骤 |
| `agent-interface.md` | 其他 Agent 必须遵循的接口 |
| `design-report.md` | 本报告 |
| `README.md` | 目录索引与阅读顺序 |

---

## 8. 验收清单

- [x] `worldId` 唯一，存档跨世界被拒绝。
- [x] 同一课程可追加章节，不重生成整图。
- [x] 坐标单位/原点/轴向/朝向/缩放有明文规范。
- [x] 资产只认 `assetId`，路径字段被验证器拒绝。
- [x] `schemaVersion/worldVersion/revision/stateVersion` 四轴分离。
- [x] 补丁 `baseRevision + 1 = targetRevision`，只加不删。
- [x] 现有《秩域·主元盆地》0 error / 0 warning。
- [x] 示例世界 0 error / 0 warning。
- [x] 示例存档、示例补丁均 PASS。
- [x] 未修改 `godot-client`、Asset Manifest、Learning/Game Design。
- [x] 兼容性分析、迁移建议、跨 Agent 接口规范已输出。

---

## 9. 风险与边界

| 风险 | 影响 | 缓解 |
|---|---|---|
| AI 编造资产 ID | 运行时报缺失 | `ASSET-001` 硬失败；Manifest 同 commit |
| AI 编造任务依赖 | 任务死锁 | `QUEST-004` 环检测；`REACH-003` 可达性 |
| 室内外坐标混写 | 玩家卡墙/掉图 | `COORD-004`；Portal 锚定；文档 §4 |
| 新章节复制整图 | 存档分裂、维护爆炸 | `expansion` + `revision`；补丁只加不删 |
| v1 字段长期不迁 | 双读复杂度 | 弃用周期表；3.0 删除 |
| 运行时硬编码计数 | 新世界误报 | `WorldAdapter.gd` 的计数基线只适用于 rank-basin；新世界不要直接塞进 `godot-client` |
| 验证器不等于 QA | 导航/碰撞/性能仍可能坏 | 发布前跑 Runtime 垂直切片 + 性能预算实测 |

当前验证器**不覆盖**：导航实际连通、资产包围盒/碰撞/LOD、对话所有分支可达、评估判分逻辑、UI 溢出、并发写存档。详见 `validation-rules.md` §8。

---

## 10. 建议的下一步

1. **Runtime Agent**：保持 `WorldAdapter.gd` 为唯一读取入口；把 `scenePath` 读取改为 `sceneKey` 优先、`scenePath` 回退；不要改现有地图数据。
2. **World Design Agent**：新章节按 `agent-interface.md` 输出 `WorldPatch`，不要复制整份 WorldSpec。
3. **Learning Design Agent**：每个 `objectiveId` 必须能追到 `assessmentId` + `evidenceId` + `knowledgePointIds`；缺一个就会被 `TEACH-*` 抓。
4. **Game Design Agent**：`gameDesignTaskIds` 只写 ID，不写自由文本任务；活动与任务的对应关系由 `activityIds` 承担。
5. **Asset Agent**：只往 Manifest 增补已批准资产；缺失资产走 `missingAssets`，不要往 WorldSpec 写路径。
6. **CI**：把 `validate-world.mjs` 作为发布门；warning 要有 disposition，不允许静默通过。

---

## 11. 一句话结论

这套合同不追求“把所有游戏都建模”，只追求**一门课程一个世界、一章一次增量、一个 ID 一条引用、一次验证就能判卷**。现有主元盆地已经证明它不会破坏旧地图；光域示例证明它能承载新世界；补丁示例证明它能长大而不是重开。
