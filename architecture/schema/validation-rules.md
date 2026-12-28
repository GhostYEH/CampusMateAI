# 数据验证规范

本规范定义 `validate-world.mjs` 的两层校验、全部语义规则、退出码、CI 接入方式和当前不覆盖的边界。目标是让“AI 生成的世界”在进入运行时之前就能被机械地判卷，而不是靠人眼看完 148 KB JSON。

---

## 1. 验证器定位

```text
WorldSpec / WorldState / WorldPatch
        │
        ├─ 第一层：JSON Schema 2020-12 子集
        │     类型、必填、枚举、pattern、数值范围、数组长度、oneOf/anyOf/allOf/not、$ref、additionalProperties
        │
        └─ 第二层：语义规则
              ID 唯一性、坐标、资产、场景连接、传送门回指、任务环、NPC 引用、教学映射、可达性、计数、存档、补丁
```

- 结构层回答“形状对不对”。
- 语义层回答“引用对不对、走得通不通、教得完不完整”。
- 两层都通过才是 `PASS`。

---

## 2. 命令行

```bash
node validate-world.mjs <world-spec.json> \
  [--manifest <asset-manifest.json>] \
  [--state <world-state.json>] \
  [--patch <world-patch.json>] \
  [--schema-dir <schema-dir>] \
  [--json] [--quiet]
```

| 参数 | 作用 |
|---|---|
| `--manifest` | 资产 Manifest；设置后检查 `assetId` 是否存在 |
| `--state` | 存档 WorldState；检查世界一致性、引用有效性、revision |
| `--patch` | 世界补丁；也接受补丁数组 |
| `--schema-dir` | Schema 目录；默认与脚本同目录 |
| `--json` | 输出机器可读 JSON 报告 |
| `--quiet` | 只输出错误/警告摘要 |

退出码：

| 码 | 含义 |
|---|---|
| `0` | 0 error（warning 不阻断） |
| `1` | 有 error |
| `2` | 输入/参数错误、Schema 文件读不到、JSON 解析失败 |

### 2.1 标准命令

```bash
# 现有世界 + 资产清单
node architecture/schema/validate-world.mjs \
  "WorldDesign-矩阵的秩/WorldSpec-矩阵的秩.json" \
  --manifest "assets/manifest/asset-manifest.json"

# 示例世界 + 存档
node architecture/schema/validate-world.mjs \
  architecture/schema/example-world.json \
  --manifest assets/manifest/asset-manifest.json \
  --state architecture/schema/example-world-state.json

# 示例世界 + 补丁
node architecture/schema/validate-world.mjs \
  architecture/schema/example-world.json \
  --manifest assets/manifest/asset-manifest.json \
  --patch architecture/schema/example-world-patch.json
```

### 2.2 期望输出

```text
World: world.rank-basin  Schema: world-spec/1.0
错误: 0  警告: 0
实体: regions=7  interiors=3  buildings=5  paths=10  npcs=6  quests=7  activities=9  interactables=23  portals=6  landmarks=6  assetReferences=54  missingAssets=26  learningMappings=4  assessmentPlan=5
RESULT: PASS
```

`--json` 报告结构：

```json
{
  "ok": true,
  "worldId": "world.rank-basin",
  "schemaVersion": "world-spec/1.0",
  "errors": [],
  "warnings": [],
  "counts": {},
  "state": null,
  "patches": []
}
```

---

## 3. 结构校验（JSON Schema 子集）

### 3.1 已实现关键字

| 关键字 | 行为 |
|---|---|
| `$ref` | 支持同文件 `#/$defs/...` 与跨文件 `schema-common.json#/$defs/...` |
| `type` | `object / array / string / number / integer / boolean / null` |
| `required` | 缺字段报 `SCHEMA` |
| `properties` | 逐字段递归 |
| `additionalProperties: false` | 未声明字段报错 |
| `additionalProperties: {schema}` | 未声明字段按 schema 校验 |
| `patternProperties` | 按键名正则校验 |
| `enum` / `const` | 枚举/常量 |
| `oneOf` / `anyOf` / `allOf` / `not` | 组合校验；`oneOf` 要求恰好一个分支 |
| `minLength` / `maxLength` / `pattern` | 字符串 |
| `minimum` / `maximum` / `exclusiveMinimum` / `exclusiveMaximum` | 数值 |
| `minItems` / `maxItems` / `uniqueItems` | 数组 |
| `format: date-time` | 只做 warning `FORMAT`，不做硬失败 |

### 3.2 未实现/不要依赖

以下关键字当前**未实现**，Schema 中不要用它们做关键约束：

- `if / then / else`
- `dependentRequired / dependentSchemas`
- `contains / minContains / maxContains`
- `propertyNames`
- `unevaluatedProperties / unevaluatedItems`
- `prefixItems`
- `contentEncoding / contentMediaType`
- 自定义 `format`（除 `date-time` 外）

需要这些语义时，写成语义规则，或在文档中说明。

### 3.3 结构错误示例

```text
[ERROR SCHEMA] $.regions[0].bounds.x: 类型应为 array，实际为 string
[ERROR SCHEMA] $.npcs[2].location: 缺少必填字段 scene
[ERROR SCHEMA] $.activities[1].type: 值 "quiz" 不在允许枚举内: "classification" | "simulation" | ...
```

结构错误优先修，不要先看语义错误；结构不对时语义结果不可信。

---

## 4. 语义规则总表

### 4.1 ID

| 代码 | 级别 | 条件 | 修复 |
|---|---|---|---|
| `ID-001` | error | 同一数组内 ID 重复 | 改成唯一 ID；旧 ID 用 `deprecate`，不复用 |
| `ID-002` | error | 同一命名空间前缀下 ID 跨类型复用 | 换前缀或换 ID；例如 `quest.foo` 不得同时是 `activity.foo` |

### 4.2 坐标

| 代码 | 级别 | 条件 | 修复 |
|---|---|---|---|
| `COORD-001` | error | `bounds/footprint` 的轴不是两个有限数字，或 `min > max` | 写 `[min,max]` |
| `COORD-002` | error | 室外点 X/Z 超出世界 `bounds` | 移回世界内 |
| `COORD-003` | warning | 点 Y 超出世界高度 | 检查漂浮/埋地 |
| `COORD-004` | error | 点不在其场景 `bounds` 内 | 修场景或点 |
| `COORD-005` | error | 区域 `bounds.x/z` 超出世界 | 缩小区域/扩世界 |
| `COORD-006` | error | 建筑 `footprint.x/z` 超出世界 | 移动/缩小建筑 |
| `COORD-007` | warning | `height` 既不等于屋顶 Y，也不等于 Y 跨度 | 统一 height 语义 |
| `COORD-008` | warning | 入口不在 footprint 边界附近，或入口 Y 不在高度内 | 把门放到墙边/地面 |

### 4.3 资产

| 代码 | 级别 | 条件 | 修复 |
|---|---|---|---|
| `ASSET-001` | error | `assetId` 不在 Asset Manifest | 换成已批准资产，或在 Manifest 增补 |
| `ASSET-002` | warning | `assetId` 未在 `assetReferences` 登记 | 在 `assetReferences` 补一条 |
| `ASSET-003` | error | 资产引用含 `path/url/file/src` 字段 | 只写 `assetId`；路径由运行时解析 |
| `ASSET-004` | error | `assetReferences[].usedIn` 指向不存在的场景/建筑/地标 | 改成已存在 ID |
| `ASSET-005` | warning | NPC 请求的角色资产未在 `missingAssets` 登记 | 补 `missingAssets` 请求 |
| `ASSET-006` | warning | NPC 用占位但未登记缺失资产请求 | 补 `missingAssets` 或换已批准资产 |

### 4.4 连接与引用

| 代码 | 级别 | 条件 | 修复 |
|---|---|---|---|
| `LINK-001` | error | 引用的 `scene` 不是 `region.*` / `interior.*` | 改成有效场景 ID |
| `LINK-002` | error | 引用的实体 ID 不存在 | 补实体或改 ID |
| `LINK-003` | error | 建筑 `interiorId` 不存在 | 补室内或置空 |
| `LINK-004` | error | 室内 `parentBuilding` 不存在 | 改成有效建筑 |
| `LINK-005` | error | 建筑与室内没有互相回指 | 两边都写对方 ID |
| `LINK-006` | error | 室内 `exitPortal` 不存在 | 补传送门 |
| `LINK-007` | error | 室内 `layoutObjects[].npcId` 不存在 | 改成有效 NPC |
| `LINK-008` | error | NPC `interactionRules.dialogueId` 不存在 | 补对话或改 ID |
| `LINK-009` | error | NPC 内联对话 `startNodeId` 不存在 | 修起始节点 |
| `LINK-010` | error | `portal.exitPortalId` 不存在 | 补回指门 |
| `LINK-011` | error | 两个传送门未互相回指 | 双向写 `exitPortalId` |
| `LINK-012` | error | 区域连接 `via` 不是路径或传送门 | 改成 `path.*` / `portal.*` |
| `LINK-013` | error | `via` 前缀与 `type` 不匹配 | `portal.*` 用 `portal`；`path.*` 不用 `portal` |
| `LINK-014` | error | 路径 `from/to` 指向不存在的场景/路径/建筑/地标锚点 | 改成有效锚点 |

### 4.5 任务

| 代码 | 级别 | 条件 | 修复 |
|---|---|---|---|
| `QUEST-001` | warning | 前置任务不存在 | 补任务或删前置 |
| `QUEST-002` | warning | `evidenceIds` 没在评估或任务内定义 | 补证据定义 |
| `QUEST-003` | warning | 任务没有活动（`tutorial` 除外） | 补活动或改类型 |
| `QUEST-004` | error | 任务依赖存在环 | 断开环；改成 DAG |

### 4.6 教学映射

| 代码 | 级别 | 条件 | 修复 |
|---|---|---|---|
| `TEACH-001` | warning | 评估目标没有 `learningMapping` | 补映射 |
| `TEACH-004` | warning | 活动类型需要评估但没有 `assessmentId` | 补评估或把 `required` 设 false |
| `TEACH-005` | warning | 映射的证据未在评估/任务内定义 | 补证据 |
| `TEACH-006` | warning | 知识点未出现在任何映射或活动中 | 补映射/活动 |
| `TEACH-007` | warning | 活动知识点未被覆盖检查引用 | 补 `knowledgePointCoverage` |
| `TEACH-008` | warning | 区域没有任务、活动或建筑（hub/story/transition 除外） | 补内容或改类型 |
| `TEACH-009` | warning | 室内没有活动、NPC 或交互物 | 补内容 |

> `TEACH-002`、`TEACH-003` 为保留编号，当前实现未使用；不要依赖。

### 4.7 可达性

| 代码 | 级别 | 条件 | 修复 |
|---|---|---|---|
| `REACH-001` | error | 区域从 `spawn.player.start` 不可达 | 补路径/传送门/连接 |
| `REACH-002` | warning | 室内不可达 | 补 Portal 或区域连接 |
| `REACH-003` | error | 任务所在区域不可达 | 修任务区域或补连接 |

可达性图由“区域 `connections` + 所有 Portal 双向边”构成；起点是 `spawn.player.start` 的 `scene`，没有则第一个区域。路径本身不构成图边，必须写进 `connections` 或 Portal。

### 4.8 计数

| 代码 | 级别 | 条件 | 修复 |
|---|---|---|---|
| `COUNT-001` | warning | `worldScale.outdoorRegionCount/interiorCount/buildingCount` 与实际数组长度不一致 | 改计数或改内容 |

### 4.9 存档

| 代码 | 级别 | 条件 | 修复 |
|---|---|---|---|
| `STATE-001` | error | 存档 `worldId` 与世界不一致 | 用对应世界存档；禁止跨世界读档 |
| `STATE-002` | error | 存档 `worldRevision` 大于世界 `revision` | 更新世界或回退存档 |
| `STATE-003` | warning | 存档 `worldRevision` 小于世界 `revision` | 迁移存档；不要直接覆盖 |
| `STATE-004` | error | 玩家 `scene` 不存在 | 改场景或迁存档 |
| `STATE-005` | error | 存档任务不存在 | 删条目或补任务 |
| `STATE-006` | error | 存档活动不存在 | 删条目或补活动 |
| `STATE-007` | error | 存档评估不存在 | 删条目或补评估 |
| `STATE-008` | error | 存档区域不存在 | 删条目或补区域 |
| `STATE-009` | warning | 学习目标未在世界中定义 | 补目标或改存档 |

### 4.10 补丁

| 代码 | 级别 | 条件 | 修复 |
|---|---|---|---|
| `PATCH-001` | error | 补丁 `worldId` 与世界不一致 | 用对应世界补丁 |
| `PATCH-002` | error | `targetRevision !== baseRevision + 1` | 改成 +1 |
| `PATCH-003` | error | `entityType` 不支持 | 用合法实体类型 |
| `PATCH-004` | error | `add/replace` 缺 `value` | 补 value |
| `PATCH-005` | error | `add` 的实体已存在 | 换 ID 或改 `update` |
| `PATCH-006` | error | `update/unlock/deprecate/replace` 的实体不存在 | 改成已存在 ID |
| `PATCH-007` | error | `update` 既无 `value` 也无 `path` | 补 value/path |
| `PATCH-008` | error | `unlock` 用于非 region | 只对 region 用 unlock |
| `PATCH-009` | error | `unlock` 缺 `condition` | 补解锁条件 |
| `PATCH-010` | warning | `deprecate` 没写 `replacedBy` | 补替代 ID |

### 4.11 格式

| 代码 | 级别 | 条件 | 修复 |
|---|---|---|---|
| `FORMAT` | warning | `date-time` 不是 `YYYY-MM-DDTHH:MM:SS+08:00` / `Z` | 统一 ISO 8601 |

---

## 5. 17 类实体的验证覆盖

| 实体 | Schema | 主要结构检查 | 主要语义检查 |
|---|---|---|---|
| WorldSpec | `world-spec-schema.json` | 根必填、版本、坐标、章节、扩展、预算 | 世界 ID、计数、可达性、教学映射 |
| RegionSpec | `region-spec-schema.json` | ID、type、bounds、connections | 区域 bounds、连接载体、可达性 |
| TerrainSpec | `region-spec-schema.json#/$defs/TerrainSpec` | base、layers、ramps 的 y/bounds | bounds min/max、世界边界 |
| PathSpec | `region-spec-schema.json#/$defs/PathSpec` | 点列、width、from/to | 路径点世界边界、端点锚点 |
| BuildingSpec | `building-spec-schema.json` | footprint、height、entrance、interiorId | 建筑世界边界、高度、入口、室内回指 |
| InteriorSpec | `building-spec-schema.json#/$defs/InteriorSpec` | bounds、spawn、zones、layoutObjects | 室内点 bounds、父建筑、出口门、NPC/交互物引用 |
| NPCSpec | `npc-spec-schema.json` | 位置、角色资产、交互规则 | NPC 场景、任务、对话、角色资产/缺失登记 |
| DialogueSpec | `npc-spec-schema.json#/$defs/DialogueSpec` | 节点、选项、next | 起始节点存在；NPC 回指；选项目标由运行时检查 |
| QuestSpec | `quest-spec-schema.json` | 目标、活动、证据、奖励 | 发布者、区域、活动、证据、前置、环 |
| ActivitySpec | `activity-spec-schema.json` | 类型、交互、评估、执行 | 区域、NPC、交互物、评估、必需评估 |
| AssessmentSpec | `assessment-spec-schema.json` | 目标、证据、validator、评分 | 目标映射、证据、权重/passCriteria |
| AssetReference | `world-spec-schema.json#/$defs/AssetReference` | assetId、category、usedIn | Manifest 存在、usedIn 合法、无路径 |
| SpawnPoint | `world-spec-schema.json#/$defs/SpawnPoint` | scene、position、facing | 场景存在、点在 bounds 内 |
| PortalSpec | `building-spec-schema.json#/$defs/PortalSpec` | from/to、trigger、exitPortalId | 双向场景、点位、回指 |
| NavigationSpec | `world-spec-schema.json#/$defs/NavigationSpec` | navId、bounds、agent 参数 | 结构；连通性当前不验证 |
| WorldState | `world-state-schema.json` | player/quests/learning/patch | 世界一致、revision、引用有效 |
| LearningProgress | `world-state-schema.json#/$defs/LearningProgress` | objectives、knowledgePoints、summary | 目标存在、知识点覆盖；数值范围 |

---

## 6. 验证流水线

### 6.1 写作时（Agent）

```text
生成/修改 WorldSpec
  → JSON 解析
  → validate-world.mjs --manifest
  → 0 error? 否：修结构/坐标/引用
  → 0 warning? 否：逐条判断是否接受
  → 写入
```

### 6.2 发布时（CI）

```bash
set -e
node architecture/schema/validate-world.mjs \
  "$WORLD_SPEC" \
  --manifest "$ASSET_MANIFEST" \
  --state "$WORLD_STATE" \
  --patch "$WORLD_PATCH" \
  --json > validation-report.json
```

发布门：

- `ok === true`
- `errors.length === 0`
- warning 必须有 disposition（接受/修复/延后），不能静默忽略
- 资产 Manifest 与 WorldSpec 同 commit
- 存档迁移有 migration 记录

### 6.3 运行时（Godot）

`WorldAdapter.gd` 已有自己的轻量校验：

- 必需顶层字段是否存在；
- 数组字段类型；
- 关键 ID 是否唯一；
- `assetReferences` 是否在 Manifest；
- 学习映射区域是否存在；
- 对《秩域·主元盆地》有硬编码计数基线（7/5/3/6/7/9/23/6/54）。

运行时校验**不能替代**本验证器。它的职责是“坏数据不要进场景”，不是“判卷”。新世界不要把示例世界直接放进 `godot-client`，否则会触发该硬编码计数 warning。

---

## 7. 常见错误与修复

### 7.1 资产路径写进 Spec

```json
{ "assetId": "env.wall-01", "path": "res://assets/models/env-wall-01.glb" }
```

→ 删掉 `path`；运行时用 `assetId` + Manifest 解析。`ASSET-003`。

### 7.2 传送门单向

```json
{ "portalId": "portal.a", "exitPortalId": "portal.b" }
```

但 `portal.b` 没写 `exitPortalId: "portal.a"` → `LINK-011`。

### 7.3 任务环

```text
quest.a 前置 quest.b
quest.b 前置 quest.a
```

→ `QUEST-004`。改成 DAG，或把其中一个改成 `unlockCondition` 而不是 `prerequisites`。

### 7.4 室内点写到世界坐标

室内 `spawn` 写成世界 `[-22,0.3,6]` → `COORD-004`（不在室内 bounds）。室内用局部坐标，入口锚定用 Portal。

### 7.5 建筑高度语义混用

`footprint.y=[0.3,6.3]`，`height=6.0` 且 `height` 本意是屋顶绝对高度 → `COORD-007`。统一成 `6.3` 或明确写跨度。

---

## 8. 当前不覆盖的边界

以下不是“已验证”，发布前需要人工/运行时补测：

- 导航网格是否真的连通（只检查结构，不 bake）。
- 资产包围盒、碰撞、LOD、材质是否符合性能预算。
- 对话选项的 `next` 是否都能到达终止节点（只检查起始节点）。
- 任务目标是否真的可由活动产出（只检查 ID 引用与映射）。
- 评估 `validator` 的判分逻辑是否正确（只检查 ID/字符串）。
- 世界边界内是否有不可见墙、掉出地图、相机遮挡。
- 多语言文本长度、字体缺字、UI 溢出。
- 存档并发写、补丁并发应用、回滚一致性。

这些应在 Runtime Agent / QA 的垂直切片中验证；本合同只保证“数据形状与引用”正确。

---

## 9. 一句话原则

**结构错不过夜，引用错不进场景，教学映射缺一个都不算完；warning 可以不修，但必须有人签字。**
