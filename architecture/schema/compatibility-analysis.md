# 兼容性分析

分析对象：`architecture\schema\tests\fixtures\WorldSpec-矩阵的秩.json`
合同版本：`world-spec/1.0`  
新 Schema：`architecture/schema/*.schema.json`（同时接受 `world-spec/1.0` 与 `2.0`）  
分析方式：只读解析 + 新验证器 + Asset Manifest 对照 + 字段逐项核对  
分析日期：2026-12-06

---

## 1. 结论

**现有《秩域·主元盆地》WorldSpec 与新的通用合同兼容，不需要修改地图数据。**

实测结果：

```text
World: world.rank-basin  Schema: world-spec/1.0
错误: 0  警告: 0
实体: regions=7  interiors=3  buildings=5  paths=10  npcs=6  quests=7  activities=9  interactables=23  portals=6  landmarks=6  assetReferences=54  missingAssets=26  learningMappings=4  assessmentPlan=5
RESULT: PASS
```

- 0 个结构错误：所有必填字段、类型、枚举、pattern、数组长度、`oneOf` 都通过。
- 0 个语义错误/警告：ID 唯一、坐标边界、资产 Manifest、场景连接、Portal 回指、建筑/室内互指、任务 DAG、教学映射、可达性、计数均通过。
- 没有修改 `WorldSpec-矩阵的秩.json`、`godot-client/`、`assets/manifest/asset-manifest.json`。

---

## 2. 现有世界事实

| 项 | 值 |
|---|---|
| `worldId` | `world.rank-basin` |
| `schemaVersion` | `world-spec/1.0` |
| `worldVersion` | `1.0.0` |
| `revision` | 缺失，按 `0` 处理 |
| 标题 | 秩域 · 主元盆地 |
| 世界 bounds | `x[-56,56] y[-1.2,12] z[-68,44]` |
| 区域 | 7 |
| 室内 | 3 |
| 建筑 | 5 |
| 路径 | 10 |
| NPC | 6 |
| 任务 | 7 |
| 活动 | 9 |
| 交互物 | 23 |
| 传送门 | 6 |
| 地标 | 6 |
| 资产引用 | 54 |
| 缺失资产 | 26 |
| 学习映射 | 4 |
| 评估 | 5 |

坐标约定：Godot 4、米、Y-up、`+Z` 前向、右手系、原点在主元广场中心地面。

---

## 3. 根字段兼容性

| 现有字段 | 新合同 | 兼容性 | 说明 |
|---|---|---|---|
| `schemaVersion` | `schemaVersion` | ✅ | 接受 `world-spec/1.0` |
| `worldId` | `worldId` | ✅ | `world.rank-basin` 符合宽松 pattern |
| `worldVersion` | `worldVersion` | ✅ | SemVer |
| `revision` | `revision` | ✅ 缺省 | 缺失按 0；补丁时再补 |
| `title/englishTitle/language` | 同名 | ✅ | 必填/可选匹配 |
| `worldTheme/worldPremise/...` | 同名 | ✅ | 叙事字段 |
| `targetAudience/tone` | 同名 | ✅ | 可选 |
| `coordinateSystem` | `CoordinateSystem` | ✅ | `engine`/`renderer` 作为兼容字段保留 |
| `worldScale` | `WorldScale` | ✅ | `size` 对象被 `oneOf` 接受 |
| `mapTopology` | `MapTopology` | ✅ | 可选对象 |
| `chapters` | 可选 | ✅ 缺省 | 单章节世界可省略 |
| `expansion` | 可选 | ✅ 缺省 | 单文件世界可省略 |
| `compatibility` | 可选 | ✅ 缺省 | 不强制 |
| `regions` | `RegionSpec[]` | ✅ | 7 个全部通过 |
| `terrain` | `TerrainSpec` | ✅ | base/layers/ramps/cliffs |
| `paths` | `PathSpec[]` | ✅ | 10 条全部通过 |
| `buildings` | `BuildingSpec[]` | ✅ | 5 座全部通过 |
| `interiors` | `InteriorSpec[]` | ✅ | 3 个全部通过 |
| `landmarks` | `LandmarkSpec[]` | ✅ | 6 个全部通过 |
| `npcs` | `NPCSpec[]` | ✅ | 6 个全部通过 |
| `dialogues` | 可选 | ✅ 缺省 | 现有用内联 `dialogueTree` |
| `quests` | `QuestSpec[]` | ✅ | 7 个全部通过 |
| `activities` | `ActivitySpec[]` | ✅ | 9 个全部通过 |
| `interactables` | `InteractableSpec[]` | ✅ | 23 个全部通过 |
| `spawnPoints` | 对象映射 | ✅ | 对象键为 spawn ID |
| `portals` | `PortalSpec[]` | ✅ | 6 个全部通过 |
| `navigation` | `NavigationSpec` | ✅ | `scene` 字段兼容 |
| `assetReferences` | `AssetReference[]` | ✅ | 54 条全部通过 |
| `missingAssets` | `MissingAsset[]` | ✅ | 26 条全部通过 |
| `learningMappings` | `LearningMapping[]` | ✅ | 4 条全部通过 |
| `knowledgePointCoverage` | 可选 | ✅ | 现有有 |
| `assessmentPlan` | `AssessmentSpec[]` | ✅ | 5 条全部通过 |
| `telemetry` | `TelemetryEvent[]` | ✅ | 现有有 |
| `performanceBudget` | `PerformanceBudget` | ✅ | 现有有 |
| `artDirection` | `ArtDirection` | ✅ | 现有有 |
| `buildNotes` | 可选 | ✅ | v1 兼容字段 |
| `provenance` | `provenance` | ✅ | 现有有 |
| `quality` | 可选 | ✅ 缺省 | 不强制 |
| `reconciliation` | 可选 | ✅ | 现有有 |
| `extensions` | 可选 | ✅ 缺省 | 不强制 |

---

## 4. 关键兼容点

### 4.1 `worldScale.size` 是对象

现有：

```json
"size": { "x": 112, "z": 112, "y": 13.2 }
```

新合同推荐数组 `[x,y,z]`，但 Schema 用 `oneOf` 同时接受对象与数组。验证器对对象不做 `vec3` 强制，因此现有数据不用改。

### 4.2 Path 端点不是纯场景

现有存在：

```text
path.core-stairs.from = path.pool-bridge
path.archive-pavilion.from = path.garden
path.archive-pavilion.to = building.archive-pavilion
```

新合同把 `from/to` 的合法锚点扩展为：`region.*`、`interior.*`、`path.*`、`building.*`、`landmark.*`。`LINK-014` 接受这些锚点。没有为了“统一场景引用”而把现有路径改坏。

### 4.3 建筑高度是“屋顶绝对高度”

现有建筑 `footprint.y` 与 `height` 有的按屋顶绝对高度、有的按跨度写。新合同两种都接受：

- `height === footprint.y[1]`（推荐，屋顶绝对高度）
- `height === footprint.y[1] - footprint.y[0]`（跨度）

`COORD-007` 只在两者都不匹配时 warning。现有 5 座建筑全部通过。

### 4.4 室内 `scenePath` 与 `sceneKey`

现有：

```json
"scenePath": "res://scenes/interiors/PivotGallery.tscn"
```

新合同：

- `sceneKey` 是推荐字段，如 `interior.pivot-gallery`；
- `scenePath` 保留为 deprecated，v1 仍合法；
- 运行时可以先读 `sceneKey`，没有则回退 `scenePath`。

### 4.5 NPC 内联 `dialogueTree`

现有 NPC 用：

```json
"interactionRules": {
  "dialogueTree": { ... }
}
```

新合同推荐顶层 `dialogues[]` + `dialogueId`，但 `dialogueTree` 保留，`LINK-009` 仍校验内联 `startNodeId`。现有 6 个 NPC 全部通过。

### 4.6 交互物状态是自由字符串

现有出现：

```text
locked-until-quest.01
locked-until-act.01
locked-until-quest.02
locked-until-quest.03
locked-until-4-evidence
empty
available
```

新合同不把 `state` 限死为枚举，允许 `locked-until-*` 这类条件态。运行时自行解释；验证器只检查字符串。

### 4.7 占位形状是组合字符串

现有 NPC 有：

```json
"placeholder": { "shape": "sphere+rings" }
```

新合同 `shape` 是自由字符串，不强制枚举。这样占位资产可以描述组合形状，不用为了过 Schema 改成语义更差的单值。

### 4.8 可空引用

现有允许：

- `interiors[].exitPortal` 在部分场景可空？当前均有；
- `portals[].to.spawn` 为 `null`；
- `buildings[].interiorId` 为 `null`；
- `activities[].assessmentId` 为 `null`；
- `interactables[].activityId` 为 `null`。

新合同对这些字段用 `oneOf [id, null]` 或 optional，避免 AI 为了填满字段编造 ID。

### 4.9 资产引用是字符串

现有 54 条 `assetReferences` 用：

```json
{ "assetId": "env.wall-01", ... }
```

建筑/室内/交互物的 `assetRefs` 用字符串数组：

```json
["env.wall-01", "env.floor-tile-01"]
```

新合同 `assetRef` 同时接受字符串与对象；字符串标记为 legacy。现有数据不用改。

### 4.10 导航 `scene` 字段

现有：

```json
"navigation": {
  "outdoor": { "scene": "res://scenes/world/Outdoor.tscn", ... },
  "interiors": [{ "scene": "res://scenes/interiors/PivotGallery.tscn", ... }]
}
```

新合同推荐 `sceneKey`，`scene` 保留为 deprecated。现有导航结构通过。

---

## 5. 曾修复的兼容性问题

新验证器第一版曾出现三类误报，均已修复；这些不是现有数据的问题：

| 问题 | 原因 | 修复 |
|---|---|---|
| `assetRef` 字符串被误报 | `oneOf` 分支失败错误污染 | 每个分支独立截断错误，只有恰好一个分支通过才通过 |
| `worldScale.size` 对象被误报 | 只接受 `vec3` 数组 | 改为 `oneOf` 数组/对象 |
| Path 端点指向路径/建筑被误报 | 只允许场景 | `LINK-014` 接受场景/路径/建筑/地标锚点 |
| `interiorId: null` / `spawn: null` 被误报 | 只允许 string | 改为 `oneOf [id, null]` |
| `interactable.state` 条件态被误报 | 枚举过窄 | 改为自由字符串 |
| `placeholder.shape: "sphere+rings"` 被误报 | 枚举过窄 | 改为自由字符串 |
| 建筑 `height` 跨度写法被误报 | 只按屋顶绝对高度 | 同时接受屋顶 Y 与跨度 |
| 可选 enrichment 活动无评估被警告 | 未看 `required:false` | 跳过非必修 enrichment 警告 |

这些修复都朝一个方向：**合同要兼容真实世界数据，而不是让真实数据迁就合同。**

---

## 6. 与 Godot 运行时的兼容

`godot-client/scripts/autoload/WorldAdapter.gd` 是唯一 WorldSpec 读取入口，固定读：

```text
res://data/world-spec.json
res://data/asset-manifest.json
```

它要求 29 个顶层字段：

```text
schemaVersion, worldId, worldVersion, title, worldTheme, worldPremise,
coordinateSystem, worldScale, regions, terrain, paths, buildings, interiors,
landmarks, npcs, quests, activities, interactables, spawnPoints, portals,
navigation, assetReferences, missingAssets, learningMappings, assessmentPlan,
telemetry, performanceBudget, artDirection, provenance
```

现有《秩域·主元盆地》全部具备；示例《光域》也全部具备。

运行时校验与合同校验的分工：

| 层 | 职责 | 不负责 |
|---|---|---|
| `WorldAdapter.gd` | 坏数据不进场景；ID 唯一；资产 Manifest 存在；学习映射区域存在 | 全量 JSON Schema；任务环；教学完整性；补丁 |
| `validate-world.mjs` | 全量结构 + 语义 + 存档 + 补丁 | 导航实际连通；碰撞/性能；判分逻辑 |

注意：`WorldAdapter.gd` 里有《秩域·主元盆地》的硬编码计数基线（7/5/3/6/7/9/23/6/54）。这是垂直切片的“规划基准提醒”，不是通用合同。**不要把示例世界《光域》直接放进 `godot-client/data/world-spec.json`**，否则会触发计数 warning；示例只用于验证合同。

---

## 7. 兼容性风险

| 风险 | 等级 | 说明 | 缓解 |
|---|---|---|---|
| 新字段被旧运行时忽略 | 低 | v2 的 `chapters/expansion/compatibility` 旧运行时不读 | 这些字段不参与 rank-basin 运行；旧运行时按 v1 字段工作 |
| `scenePath` 未来移除 | 中 | 3.0 若删除，现有 3 个室内要改 `sceneKey` | 弃用周期内双读；迁移指南给出改法 |
| 内联 `dialogueTree` 未来移除 | 中 | 6 个 NPC 需要迁到顶层 `dialogues` | 先双读，再迁移；不强制现在改 |
| 计数基线硬编码 | 中 | 新世界会被误报 | 新世界不要直接用 rank-basin 的 `WorldAdapter` 计数；或运行时把基线改成可选 |
| 路径端点语义宽松 | 低 | `from/to` 允许路径/建筑，可能掩盖断头路 | `REACH-*` 检查区域可达；路径连通性仍需 QA |

---

## 8. 是否需要迁移

**当前不需要。** 现有 `WorldSpec-矩阵的秩.json` 可以原样继续用。

只有在以下情况才需要迁移：

1. 要给 rank-basin 增加新章节，并使用 `base-plus-patches`；
2. 要把 `scenePath` / `dialogueTree` 从 deprecated 改为新写法；
3. 要输出 `world-spec/2.0` 给只认 v2 的工具链；
4. 要把存档纳入统一迁移流程。

迁移是加法，不是重写；具体步骤见 `migration-guide.md`。

---

## 9. 一句话结论

**现有主元盆地不是“勉强通过”，而是原样通过：7 区域、5 建筑、3 室内、6 NPC、7 任务、9 活动、23 交互物、6 传送门、54 资产引用，0 error / 0 warning。新合同没有为了统一格式破坏任何现有地图数据。**
