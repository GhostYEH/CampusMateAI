# 字段说明

本文件是 17 类合同的字段速查表。**Schema 是权威**；本表用于评审、写作和跨 Agent 对齐。`REQ` 表示必填，`—` 表示可选。

约定：

- `id`：点分命名空间字符串，如 `region.central-plaza`；全局唯一，不复用。
- `vec2`：`[x,z]` 或 `{x,z}`；`vec3`：`[x,y,z]` 或 `{x,y,z}`。
- `bounds`：`{x:[min,max], y:[min,max], z:[min,max]}`。
- `assetId`：只能用 Asset Manifest 里的 ID，不得写路径。
- `condition`：`{type, ...}`；`effect`：`{type, ...}`。
- `revision`：`{introducedIn, deprecatedIn?, replacedBy?, stability?}`。

---

## 1. 公共定义（schema-common.json）

| 字段/定义 | 类型 | 说明 |
|---|---|---|
| `id` | string | 点分 ID；`^[a-z][a-z0-9-]*(?:\.[a-z0-9][a-z0-9-]*)+$` |
| `worldId` | string | 世界唯一 ID；接受 `world.rank-basin` 与 `linear-algebra-001` |
| `version` | string | SemVer，如 `2.0.0` |
| `schemaVersion` | string | `world-spec/1.0` 或 `world-spec/2.0` |
| `worldStateSchemaVersion` | string | `world-state/1.0` 或 `world-state/2.0` |
| `language` | string | BCP-47，如 `zh-CN` |
| `vec2` | array/object | `[x,z]` 或 `{x,z}` |
| `vec3` | array/object | `[x,y,z]` 或 `{x,y,z}` |
| `unitVec3` | array | 长度为 1 的向量；用于 `facing` |
| `bounds` | object | XZ + Y 的 AABB |
| `bounds3` | object | `footprint` 用，语义同 bounds |
| `color` | string | `#RRGGBB` |
| `assetId` | string | Asset Manifest 的 `id`；禁止路径/URL |
| `assetRef` | string/object | 字符串是 legacy；对象 `{assetId, role?, transform?}` |
| `transform` | object | `position/rotationY/scale`；只允许 Y 旋转 |
| `facing` | string/array | `north/south/east/west` 或单位向量 |
| `condition` | object | `type` + 参数；如 `quest-completed`、`evidence-collected` |
| `effect` | object | `type` + 参数；如 `set-flag`、`unlock-region` |
| `revision` | object | 引入/弃用/替代/稳定性 |
| `provenance` | object | 生成者、版本、时间、输入、置信度 |
| `quality` | object | 验证状态、错误、警告、时间、规则版本 |
| `extensions` | object | 引擎/实验扩展；按 namespace 隔离 |
| `mapLabel` | vec2 | 小地图标签位置（XZ） |
| `percentage` | number | `0..1` |

---

## 2. WorldSpec（world-spec-schema.json）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `$schema` | string | — | Schema URL；仅作文档提示 |
| `schemaVersion` | string | REQ | 合同代际 |
| `worldId` | string | REQ | 世界唯一 ID；每门课程一个 |
| `courseId` | id | — | 课程 ID，如 `course.linear-algebra` |
| `chapterId` | id | — | 默认章节 ID |
| `worldVersion` | SemVer | REQ | 内容版本 |
| `revision` | integer | — | 内容修订号，默认 0 |
| `updatedAt` | date-time | — | 最后更新时间 |
| `title` | string | REQ | 世界标题 |
| `englishTitle` | string | — | 英文标题 |
| `language` | string | REQ | 默认语言 |
| `worldTheme` | string | — | 视觉/空间主题 |
| `worldPremise` | string | — | 世界前提/叙事背景 |
| `worldIdentity` | string | — | 一句话世界身份 |
| `mainStory` | string | — | 主线故事 |
| `playerRole` | string | — | 玩家角色 |
| `mainConflict` | string | — | 主冲突 |
| `learningMotivation` | string | — | 学习动机如何嵌入世界 |
| `tone` | string | — | 情绪基调 |
| `targetAudience` | string | — | 目标学习者 |
| `coordinateSystem` | object | REQ | 坐标约定，见 §2.1 |
| `worldScale` | object | REQ | 世界尺度，见 §2.2 |
| `mapTopology` | object | — | 地图拓扑说明 |
| `chapters` | array | — | 章节清单，见 §2.3 |
| `expansion` | object | — | 扩展策略，见 §2.4 |
| `compatibility` | object | — | 兼容声明 |
| `regions` | RegionSpec[] | REQ | 室外区域 |
| `terrain` | TerrainSpec | REQ | 地形，见 §3 |
| `paths` | PathSpec[] | REQ | 道路，见 §3 |
| `buildings` | BuildingSpec[] | REQ | 建筑，见 §4 |
| `interiors` | InteriorSpec[] | REQ | 室内，见 §4 |
| `landmarks` | LandmarkSpec[] | REQ | 地标，见 §2.5 |
| `npcs` | NPCSpec[] | REQ | NPC，见 §5 |
| `dialogues` | DialogueSpec[] | — | 顶层对话；新内容优先 |
| `quests` | QuestSpec[] | REQ | 任务，见 §6 |
| `activities` | ActivitySpec[] | REQ | 活动，见 §7 |
| `interactables` | InteractableSpec[] | REQ | 交互物，见 §7.2 |
| `spawnPoints` | object | REQ | 键为 spawn ID，见 §2.6 |
| `portals` | PortalSpec[] | REQ | 传送门，见 §4.3 |
| `navigation` | NavigationSpec | REQ | 导航，见 §2.7 |
| `assetReferences` | AssetReference[] | REQ | 资产引用清单，见 §8 |
| `missingAssets` | MissingAsset[] | REQ | 缺失资产请求 |
| `learningMappings` | LearningMapping[] | REQ | 教学目标映射，见 §9 |
| `knowledgePointCoverage` | KnowledgePointCoverage[] | — | 知识点覆盖 |
| `assessmentPlan` | AssessmentSpec[] | REQ | 评估计划，见 §9 |
| `telemetry` | TelemetryEvent[] | REQ | 遥测事件声明 |
| `performanceBudget` | object | REQ | 性能预算 |
| `artDirection` | object | REQ | 美术方向 |
| `buildNotes` | object | — | 构建备注；v1 兼容 |
| `provenance` | object | REQ | 生成溯源 |
| `quality` | object | — | 验证状态 |
| `reconciliation` | array | — | 设计/资产对账记录 |
| `extensions` | object | — | 引擎扩展 |

### 2.1 CoordinateSystem

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `units` | `"meter"` | REQ | 单位 |
| `upAxis` | `"Y"` | REQ | 上轴 |
| `forwardAxis` | `"+Z"` | REQ | 内容前向 |
| `handedness` | string | REQ | `right-handed` / `right-handed (Godot)` |
| `origin` | string | REQ | 原点描述 |
| `axes` | object | REQ | `x/y/z` 方向说明 |
| `assetConvention` | string | REQ | 资产前向/原点/缩放 |
| `rotationUnit` | `"degree"` | — | 角度单位 |
| `yawPositive` | string | — | 默认逆时针；Godot 兼容 |
| `engine` | string | — | deprecated；v1 兼容 |
| `renderer` | string | — | deprecated；v1 兼容 |

### 2.2 WorldScale

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `bounds` | bounds | REQ | 世界硬边界 |
| `size` | vec3/object | — | 世界尺寸；对象是 legacy |
| `playableAreaSqM` | number | — | 可玩面积 |
| `outdoorRegionCount` | integer | — | 室外区域计数 |
| `interiorCount` | integer | — | 室内计数 |
| `buildingCount` | integer | — | 建筑计数 |
| `targetPlaytimeMinutes` | number | — | 目标时长 |
| `walkSpeed` / `runSpeed` | number | — | 移动速度 m/s |
| `fastTravel` | boolean | — | 是否允许快速旅行 |
| `rationale` | string | — | 尺度理由 |

### 2.3 ChapterManifest

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `chapterId` | id | REQ | 章节 ID |
| `title` | string | REQ | 章节标题 |
| `status` | string | REQ | `planned/draft/released/archived` |
| `isBase` | boolean | — | 是否基础章节 |
| `order` | integer | — | 顺序 |
| `addedInRevision` | integer | — | 在哪个 revision 加入 |
| `summary` | string | — | 摘要 |
| `learningDesignRef` | string | — | Learning Design 引用 |
| `gameDesignRef` | string | — | Game Design 引用 |
| `unlocks` | id[] | — | 解锁实体 |

### 2.4 ExpansionPolicy

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `mode` | string | REQ | `single-file` / `base-plus-patches` |
| `baseRevision` | integer | — | 基础 revision |
| `patchIds` | id[] | — | 补丁顺序 |
| `policy` | string | — | `append-only` |
| `notes` | string | — | 说明 |

### 2.5 LandmarkSpec

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `landmarkId` | id | REQ | 地标 ID |
| `name` | string | REQ | 名称 |
| `kind` | string | REQ | `arch/tower/statue/...` |
| `position` | vec3 | REQ | 世界位置 |
| `footprint` | bounds3 | REQ | 占地 |
| `mapIcon` | string | — | 小地图图标 |
| `assetRefs` | assetRef[] | — | 资产 |
| `chapterId` | id | — | 章节 |
| `revision` | object | — | 修订 |

### 2.6 SpawnPoint

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `scene` | id | REQ | `region.*` 或 `interior.*` |
| `position` | vec3 | REQ | 区域世界坐标 / 室内局部坐标 |
| `facing` | facing | — | 朝向 |
| `spawnType` | string | — | `player-start/portal-target/...` |
| `description` | string | — | 说明 |
| `chapterId` | id | — | 章节 |

`spawnPoints` 是对象映射，键为 spawn ID，例如 `"spawn.player.start"`。这是 canonical 写法，不是数组。

### 2.7 NavigationSpec

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `outdoor` | NavMeshSpec | REQ | 室外导航 |
| `interiors` | InteriorNavSpec[] | — | 室内导航 |
| `pathfinding` | object | — | 运行时寻路配置 |

`NavMeshSpec`：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `navId` | id | REQ | 导航 ID |
| `sceneKey` | string | — | 场景键 |
| `scene` | string | — | deprecated；v1 兼容 |
| `bounds` | bounds | REQ | 烘焙范围 |
| `cellSize` / `cellHeight` | number | — | 体素 |
| `agentRadius` / `agentHeight` / `stepHeight` | number | — | 代理参数 |
| `maxSlopeDeg` | number | — | 最大坡度 |
| `walkable` | id[] | — | 可走地形/路径 |
| `blocked` | id[] | — | 阻挡实体 |
| `bridges` | object[] | — | 连接 |
| `bakeMode` | string | — | `editor-offline/runtime` |

---

## 3. RegionSpec / TerrainSpec / PathSpec（region-spec-schema.json）

### 3.1 RegionSpec

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `regionId` | id | REQ | 区域 ID |
| `name` | string | REQ | 名称 |
| `englishName` | string | — | 英文名 |
| `type` | string | REQ | `hub/story/laboratory/...` |
| `chapterId` | id | — | 所属章节 |
| `mapColor` | color | — | 小地图颜色 |
| `mapLabel` | vec2 | — | 标签位置 |
| `theme` | string | — | 视觉主题 |
| `teachingPurpose` | string | — | 教学用途 |
| `gamePurpose` | string | — | 玩法用途 |
| `bounds` | bounds | REQ | 区域 AABB |
| `polygon` | vec2[] | — | XZ 多边形 |
| `buildings` | id[] | — | 建筑 ID |
| `npcs` | id[] | — | NPC ID |
| `interactables` | id[] | — | 交互物 ID |
| `quests` | id[] | — | 任务 ID |
| `entryCondition` / `exitCondition` | string | — | 进入/离开条件 |
| `unlockCondition` | condition | — | 解锁条件 |
| `connections` | RegionConnection[] | — | 连接 |
| `revision` | object | — | 修订 |

`RegionConnection`：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `to` | id | REQ | 目标场景 |
| `via` | id | REQ | `path.*` 或 `portal.*` |
| `type` | string | REQ | `walk/portal/...` |
| `direction` | string | — | `bidirectional/one-way` |
| `lengthMeters` | number | — | 长度 |
| `condition` | condition | — | 通行条件 |

### 3.2 TerrainSpec

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `base` | TerrainBase | REQ | 基础地面 |
| `layers` | TerrainLayer[] | — | 台地/楼层 |
| `ramps` | TerrainRamp[] | — | 坡道 |
| `cliffs` | TerrainCliff[] | — | 崖壁 |
| `heightmap` | HeightmapRef | — | 高度图 |
| `revision` | object | — | 修订 |

`TerrainBase`：`id` REQ、`name` REQ、`y` REQ、`material`、`color`。
`TerrainLayer`：`id` REQ、`name` REQ、`y` REQ、`bounds` REQ、`surface`、`color`。
`TerrainRamp`：`id` REQ、`fromY` REQ、`toY` REQ、`bounds` REQ、`width`、`material`。
`TerrainCliff`：`id` REQ、`bounds` REQ、`material`。
`HeightmapRef`：`assetId` REQ、`minY`、`maxY`、`resolution`。

### 3.3 PathSpec

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `pathId` | id | REQ | 路径 ID |
| `name` | string | REQ | 名称 |
| `kind` | string | REQ | `main/secondary/indoor/...` |
| `width` | number | REQ | 宽度（米） |
| `points` | vec2[] | REQ | XZ 点列 |
| `from` | id | REQ | 起点锚点 |
| `to` | id | REQ | 终点锚点 |
| `surface` | string | — | 材质 |
| `bidirectional` | boolean | — | 是否双向 |
| `traversal` | string | — | `walk/run/...` |
| `maxSlopeDeg` | number | — | 最大坡度 |
| `revision` | object | — | 修订 |

`from/to` 允许 `region.*`、`interior.*`、`path.*`、`building.*`、`landmark.*`，以兼容 v1。

---

## 4. BuildingSpec / InteriorSpec / PortalSpec（building-spec-schema.json）

### 4.1 BuildingSpec

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `buildingId` | id | REQ | 建筑 ID |
| `name` | string | REQ | 名称 |
| `theme` | string | — | 主题 |
| `footprint` | bounds3 | REQ | 世界坐标占地 |
| `height` | number | REQ | 屋顶绝对高度（推荐）或总高 |
| `entrance` | object | — | 入口 |
| `interiorId` | id/null | — | 对应室内 |
| `mapColor` | color | — | 小地图颜色 |
| `assetRefs` | assetRef[] | — | 资产 |
| `floors` | integer | — | 楼层数 |
| `collision` | string | — | `shell/none/...` |
| `chapterId` | id | — | 章节 |
| `revision` | object | — | 修订 |

`entrance`：`position` vec3、`facing` facing、`width` number、`height` number。

### 4.2 InteriorSpec

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `interiorId` | id | REQ | 室内 ID |
| `name` | string | REQ | 名称 |
| `parentBuilding` | id | REQ | 父建筑 |
| `sceneKey` | string | — | 引擎无关场景键 |
| `scenePath` | string | — | deprecated；v1 场景路径 |
| `bounds` | bounds | REQ | 室内局部 AABB |
| `spawn` | vec3 | REQ | 室内出生点（局部） |
| `exitPortal` | id | REQ | 出口传送门 |
| `localOrigin` | object | — | 局部原点说明 |
| `worldAnchor` | object | — | 世界锚点 |
| `zones` | InteriorZone[] | — | 分区 |
| `layoutObjects` | LayoutObject[] | — | 布局对象 |
| `npcs` | id[] | — | NPC |
| `interactables` | id[] | — | 交互物 |
| `quests` | id[] | — | 任务 |
| `assetRefs` | assetRef[] | — | 资产 |
| `revision` | object | — | 修订 |

`InteriorZone`：`zoneId` REQ、`name` REQ、`bounds` REQ、`type`、`description`。
`LayoutObject`：`id` REQ、`label` REQ、`kind` REQ、`rect`（4 数）、`position` vec2、`assetId`、`npcId`、`interactableId`、`rotationDeg`。

### 4.3 PortalSpec

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `portalId` | id | REQ | 传送门 ID |
| `name` | string | REQ | 名称 |
| `from` | PortalEndpoint | REQ | 起点 |
| `to` | PortalEndpoint | REQ | 终点 |
| `trigger` | string | REQ | `interact/enter/auto` |
| `interactionText` | string | — | 交互提示 |
| `fadeSeconds` | number | — | 淡入淡出 |
| `exitPortalId` | id | — | 回指门 |
| `condition` | condition | — | 使用条件 |
| `revision` | object | — | 修订 |

`PortalEndpoint`：`scene` REQ、`position` REQ、`spawn`（spawn ID 或 null）、`facing`。

---

## 5. NPCSpec / DialogueSpec（npc-spec-schema.json）

### 5.1 NPCSpec

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `npcId` | id | REQ | NPC ID |
| `name` | string | REQ | 名称 |
| `englishName` | string | — | 英文名 |
| `role` | string | REQ | `teacher/guide/...` |
| `title` | string | — | 头衔 |
| `chapterId` | id | — | 章节 |
| `location` | object | REQ | `scene/position/facing` |
| `relatedObjectives` | id[] | — | 关联目标 |
| `dialogueTopics` | string[] | — | 对话主题 |
| `questIds` | id[] | — | 关联任务 |
| `interactionRules` | object | — | 交互规则 |
| `characterAssetId` | assetId | — | 角色资产；可用 `procedural.*` |
| `characterAssetStatus` | string | — | `approved/placeholder/missing` |
| `requestedCharacterAssetId` | assetId | — | 缺失请求 ID |
| `placeholder` | object | — | 占位形状/高度/颜色 |
| `dialogue` | DialogueSpec | — | 内联对话（legacy） |
| `schedule` | NPCScheduleEntry[] | — | 日程 |
| `barks` | string[] | — | 环境台词 |
| `revision` | object | — | 修订 |

`interactionRules`：`interact`、`range`、`repeatable`、`firstTalkAuto`、`dialogueId`、`dialogueTree`（deprecated）、`hintLevels`、`socratic`、`errorDiagnosis`。

### 5.2 DialogueSpec

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `dialogueId` | id | REQ | 对话 ID |
| `npcId` | id | — | 所属 NPC |
| `startNodeId` | id | REQ | 起始节点 |
| `nodes` | DialogueNode[] | REQ | 节点 |
| `localization` | object | — | 多语言 |
| `revision` | object | — | 修订 |

`DialogueNode`：`nodeId` REQ、`text` REQ、`speaker`、`next`、`choices`、`conditions`、`effects`、`voiceId`。
`DialogueChoice`：`choiceId` REQ、`text` REQ、`next`、`conditions`、`effects`、`hint`。

---

## 6. QuestSpec（quest-spec-schema.json）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `questId` | id | REQ | 任务 ID |
| `title` | string | REQ | 标题 |
| `type` | string | REQ | `main/side/tutorial/...` |
| `chapterId` | id | — | 章节 |
| `giver` | id | — | 发布者 NPC |
| `regionId` | id | — | 所在区域 |
| `prerequisites` | array | — | 前置（ID 或 condition 对象） |
| `prerequisiteQuestIds` | id[] | — | 前置任务 ID |
| `objectiveIds` | id[] | — | 目标 ID |
| `objectives` | ObjectiveSpec[] | — | 目标详情 |
| `activityIds` | id[] | — | 活动 |
| `evidenceIds` | id[] | — | 证据 |
| `evidence` | EvidenceSpec[] | — | 证据详情 |
| `completion` | string | — | 完成条件描述 |
| `rewards` | RewardSpec | — | 奖励 |
| `mapBadge` | vec2 | — | 小地图徽章位置 |
| `unlockCondition` | condition | — | 解锁条件 |
| `failCondition` | condition | — | 失败条件 |
| `repeatable` | boolean | — | 是否可重复 |
| `order` | integer | — | 顺序 |
| `revision` | object | — | 修订 |

`ObjectiveSpec`：`objectiveId` REQ、`title` REQ、`description`、`type`、`knowledgePointIds`、`activityIds`、`assessmentId`、`required`、`order`。
`EvidenceSpec`：`evidenceId` REQ、`title` REQ、`type` REQ、`producedByActivityId`、`assessmentId`、`required`、`artifactSchema`、`description`。
`RewardSpec`：`unlockRegions`、`unlockQuests`、`items`、`completeWorld`。

---

## 7. ActivitySpec / InteractableSpec（activity-spec-schema.json）

### 7.1 ActivitySpec

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `activityId` | id | REQ | 活动 ID |
| `title` | string | REQ | 标题 |
| `type` | string | REQ | `classification/simulation/dialogue/...` |
| `mode` | string | — | `challenge/exploration/...` |
| `chapterId` | id | — | 章节 |
| `regionId` | id | REQ | 区域或室内 |
| `npcId` | id | — | 关联 NPC |
| `interactableId` | id | — | 交互物 |
| `objectiveIds` | id[] | — | 目标 |
| `knowledgePointIds` | id[] | — | 知识点 |
| `gameDesignTaskIds` | id[] | — | Game Design 任务 ID |
| `required` | boolean | — | 是否必修 |
| `interaction` | InteractionContract | — | 交互合同 |
| `assessmentId` | id/null | — | 评估 |
| `execution` | ExecutionStatus | — | 执行状态 |
| `note` | string | — | 备注 |
| `revision` | object | — | 修订 |

`InteractionContract`：`type` REQ、`actions`、`validator`、`inputSchema`、`params`、`maxAttempts`、`timeLimitSeconds`、`hintLadder`、`successFeedback`、`failureFeedback`。
`ExecutionStatus`：`status` REQ（`available/planned/disabled`）、`validatorId`、`runtime`、`lastCheckedAt`。

### 7.2 InteractableSpec

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `interactableId` | id | REQ | 交互物 ID |
| `name` | string | REQ | 名称 |
| `kind` | string | REQ | `console/door/...` |
| `location` | object | REQ | `scene/position/facing` |
| `assetRefs` | assetRef[] | — | 资产 |
| `interaction` | string | — | 交互动作 |
| `activityId` | id/null | — | 关联活动 |
| `state` | string | — | 自由字符串；`available/locked-until-*` |
| `prompt` | string | — | 提示 |
| `highlight` | boolean | — | 高亮 |
| `revision` | object | — | 修订 |

---

## 8. AssetReference / MissingAsset（world-spec-schema.json）

### 8.1 AssetReference

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `assetId` | assetId | REQ | Manifest ID |
| `name` | string | REQ | 名称 |
| `category` | string | REQ | `environment/furniture/character/...` |
| `usedIn` | id[] | REQ | 场景/建筑/地标 |
| `role` | string | — | 用途 |
| `estimatedCount` | integer | — | 预计数量 |
| `placementRule` | string | — | 摆放规则 |
| `revision` | object | — | 修订 |

### 8.2 MissingAsset

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `requestId` | id | REQ | 请求 ID |
| `type` | string | REQ | `character/building/prop/...` |
| `priority` | string | REQ | `P0/P1/P2` |
| `reason` | string | REQ | 为什么缺 |
| `fallback` | string | REQ | 当前占位 |
| `spec` | object | — | 尺寸/风格/骨骼/动画 |
| `status` | string | — | `requested/approved/rejected` |

---

## 9. AssessmentSpec / LearningMapping / KnowledgePointCoverage（assessment-spec-schema.json）

### 9.1 AssessmentSpec

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `assessmentId` | id | REQ | 评估 ID |
| `objectiveId` | id | REQ | 目标 |
| `evidenceId` | id | REQ | 证据 |
| `validator` | string | REQ | 判分器 ID，如 `biology.photon-sort` |
| `required` | boolean | REQ | 是否必修 |
| `passCriteria` | string[] | REQ | 通过标准 |
| `feedback` | object | REQ | `success/failure/partial` |
| `weight` | number | — | 权重 |
| `scoring` | object | — | `maxScore/passingScore/attempts` |
| `rubric` | array | — | 评分细则 |
| `chapterId` | id | — | 章节 |
| `revision` | object | — | 修订 |

### 9.2 LearningMapping

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `objectiveId` | id | REQ | 目标 |
| `objectiveSummary` | string | REQ | 目标摘要 |
| `knowledgePointIds` | id[] | REQ | 知识点 |
| `assessmentId` | id | REQ | 评估 |
| `evidenceId` | id | REQ | 证据 |
| `questIds` | id[] | — | 任务 |
| `activityIds` | id[] | — | 活动 |
| `regionIds` | id[] | — | 区域/室内 |
| `npcIds` | id[] | — | NPC |
| `interactableIds` | id[] | — | 交互物 |
| `gameDesignTaskIds` | id[] | — | Game Design 任务 |
| `evidenceDescription` | string | — | 证据描述 |
| `chapterId` | id | — | 章节 |
| `revision` | object | — | 修订 |

### 9.3 KnowledgePointCoverage

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `knowledgePointId` | id | REQ | 知识点 |
| `activityIds` | id[] | REQ | 活动 |
| `assessmentId` | id | REQ | 评估 |
| `regionIds` | id[] | — | 区域/室内 |
| `npcIds` | id[] | — | NPC |
| `chapterId` | id | — | 章节 |
| `revision` | object | — | 修订 |

---

## 10. WorldState / LearningProgress（world-state-schema.json）

### 10.1 WorldState 根

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `$schema` | string | — | Schema URL |
| `schemaVersion` | string | REQ | `world-state/1.0` 或 `/2.0` |
| `worldId` | string | REQ | 必须与世界一致 |
| `worldVersion` | SemVer | REQ | 存档对应内容版本 |
| `worldRevision` | integer | REQ | 存档对应 revision |
| `stateVersion` | SemVer | REQ | 存档结构版本 |
| `saveId` | string | REQ | 存档 ID |
| `createdAt` / `updatedAt` | date-time | REQ | 创建/更新时间 |
| `player` | PlayerState | REQ | 玩家 |
| `quests` | map | REQ | 任务 ID → QuestState |
| `regions` | map | REQ | 区域 ID → RegionState |
| `activities` | map | REQ | 活动 ID → ActivityState |
| `assessments` | map | REQ | 评估 ID → AssessmentState |
| `evidence` | map | REQ | 证据 ID → EvidenceState |
| `flags` | object | REQ | 世界标志 |
| `learning` | LearningProgress | REQ | 学习进度 |
| `appliedPatches` | PatchApplication[] | REQ | 已应用补丁 |
| `extensions` | object | — | 扩展 |

`PlayerState`：`spawnPointId`、`scene` REQ、`position` REQ、`facing`、`inventory`、`badges`、`playtimeSeconds`。
`QuestState`：`status` REQ、`objectiveStates`、`startedAt`、`completedAt`、`attempts`。
`RegionState`：`unlocked` REQ、`visited` REQ、`visitCount`、`firstVisitedAt`、`lastVisitedAt`。
`ActivityState`：`status` REQ、`attempts`、`bestScore`、`lastAttemptAt`、`evidenceIds`。
`AssessmentState`：`status` REQ、`score`、`maxScore`、`attempts`、`evidenceIds`、`feedback`。
`EvidenceState`：`collected` REQ、`valid`、`artifactId`、`collectedAt`。
`PatchApplication`：`patchId` REQ、`revision` REQ、`appliedAt` REQ、`checksum`。

### 10.2 LearningProgress

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `courseId` | id | — | 课程 |
| `chapterId` | id | — | 章节 |
| `objectives` | ObjectiveProgress[] | REQ | 目标进度 |
| `knowledgePoints` | map | — | 知识点进度 |
| `summary` | LearningSummary | REQ | 汇总 |
| `lastUpdatedAt` | date-time | — | 更新时间 |

`ObjectiveProgress`：`objectiveId` REQ、`status` REQ、`mastery`、`knowledgePoints`、`evidenceIds`、`attempts`、`lastPracticedAt`。
`KnowledgePointProgress`：`knowledgePointId` REQ、`status` REQ、`mastery`、`attempts`、`evidenceIds`、`lastPracticedAt`。
`LearningSummary`：`objectivesTotal`、`objectivesPassed`、`knowledgePointsTotal`、`knowledgePointsMastered`、`overallMastery`、`timeOnTaskSeconds`。

---

## 11. WorldPatch（world-state-schema.json#/$defs/WorldPatch）

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `$schema` | string | — | Schema URL |
| `patchId` | id | REQ | 补丁 ID |
| `worldId` | string | REQ | 目标世界 |
| `chapterId` | id | — | 章节 |
| `baseRevision` | integer | REQ | 基线 revision |
| `targetRevision` | integer | REQ | 目标 revision，必须 +1 |
| `schemaVersion` | string | REQ | 合同代际 |
| `description` | string | — | 说明 |
| `operations` | PatchOperation[] | REQ | 操作 |
| `provenance` | object | REQ | 溯源 |
| `quality` | object | — | 质量 |
| `extensions` | object | — | 扩展 |

`PatchOperation`：`op` REQ（`add/update/unlock/deprecate/replace`）、`entityType` REQ、`entityId` REQ、`value`、`path`、`condition`、`replacedBy`、`reason`。

`entityType` 支持：`region / path / building / interior / landmark / npc / dialogue / quest / activity / interactable / assessment / assetReference / portal / spawnPoint / terrain / navigation / chapter / learningMapping`。

---

## 12. 字段设计原则

1. **ID 引用，不嵌路径。** 场景用 `sceneKey`/ID，资产用 `assetId`；运行时要路径自己去 Manifest 解析。
2. **坐标只写一种语义。** `position` 的坐标系由 `scene` 决定；室内局部，区域世界。
3. **可选字段不默认成必填。** 新字段先 optional，跑一轮再收紧；收紧就是 major。
4. **派生字段可空。** `assessmentId`、`interiorId`、`spawn` 允许 null；不要让 AI 为了填满字段编造 ID。
5. **扩展放 `extensions`。** 引擎私有、实验性、平台特定字段不进核心合同。
6. **一个事实只写一处。** 任务目标写在 `quests[].objectives`，评估引用 `objectiveId`；不要在活动里复制整段目标文本。
7. **所有文本可本地化。** 面向玩家的 `title/text/prompt/feedback` 用稳定 ID + 文本；多语言放 `localization` 或 `extensions`。
