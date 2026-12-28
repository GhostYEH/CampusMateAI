# architecture/schema — 世界合同

AI 开放世界学习游戏的统一数据合同：**一门课程一个世界，一章一次增量，一个 ID 一条引用，一次验证就能判卷。**

本目录独立于 `godot-client/`、`WorldDesign-矩阵的秩/`、`world-design/`，不覆盖任何现有文件。

---

## 1. 先看什么

| 顺序 | 文件 | 为什么看 |
|---|---|---|
| 1 | `design-report.md` | 整体设计、17 类实体、关键决策、验收结果 |
| 2 | `field-reference.md` | 17 类实体字段速查 |
| 3 | `coordinate-standard.md` | 米、Y-up、+Z 南、室内局部、Portal 锚定 |
| 4 | `schema-versioning.md` | 四轴版本、补丁、迁移、弃用 |
| 5 | `validation-rules.md` | 全部校验规则、CLI、发布门 |
| 6 | `compatibility-analysis.md` | 现有《秩域·主元盆地》逐项兼容结论 |
| 7 | `migration-guide.md` | v1→v2 迁移步骤（可选） |
| 8 | `agent-interface.md` | 其他 Agent 必须遵循的接口 |

只想跑验证：

```bash
node architecture/schema/validate-world.mjs \
  "WorldDesign-矩阵的秩/WorldSpec-矩阵的秩.json" \
  --manifest "assets/manifest/asset-manifest.json"
```

---

## 2. 文件清单

### 2.1 Schema

| 文件 | 内容 |
|---|---|
| `schema-common.json` | 24 个公共 `$defs`：ID、世界 ID、版本、坐标、bounds、颜色、资产、transform、facing、condition、effect、revision、provenance、quality、extensions、mapLabel、percentage |
| `world-spec-schema.json` | 世界根合同：CoordinateSystem、WorldScale、MapTopology、ChapterManifest、ExpansionPolicy、Compatibility、LandmarkSpec、SpawnPoint、NavigationSpec、NavMeshSpec、InteriorNavSpec、AssetReference、MissingAsset、TelemetryEvent、PerformanceBudget、ArtDirection、ReconciliationEntry |
| `region-spec-schema.json` | RegionSpec + RegionConnection + TerrainSpec/TerrainBase/TerrainLayer/TerrainRamp/TerrainCliff/HeightmapRef + PathSpec |
| `building-spec-schema.json` | BuildingSpec + InteriorSpec + InteriorZone + LayoutObject + PortalSpec + PortalEndpoint |
| `npc-spec-schema.json` | NPCSpec + NPCScheduleEntry + DialogueSpec + DialogueNode + DialogueChoice |
| `quest-spec-schema.json` | QuestSpec + ObjectiveSpec + EvidenceSpec + RewardSpec |
| `activity-spec-schema.json` | ActivitySpec + InteractionContract + ExecutionStatus + InteractableSpec |
| `assessment-spec-schema.json` | AssessmentSpec + AssessmentFeedback + LearningMapping + KnowledgePointCoverage |
| `world-state-schema.json` | WorldState + PlayerState + QuestState + RegionState + ActivityState + AssessmentState + EvidenceState + LearningProgress + ObjectiveProgress + KnowledgePointProgress + LearningSummary + PatchApplication + WorldPatch + PatchOperation + SaveEnvelope |

`$id` 统一为 `https://world-contract.local/schema/...`；外部引用使用相对文件名，例如：

```json
{ "$ref": "schema-common.json#/$defs/id" }
{ "$ref": "region-spec-schema.json#/$defs/TerrainSpec" }
```

### 2.2 验证器

| 文件 | 内容 |
|---|---|
| `validate-world.mjs` | 零依赖 Node 验证器；JSON Schema 2020-12 子集 + 语义规则 + 存档 + 补丁 |

### 2.3 文档

| 文件 | 内容 |
|---|---|
| `design-report.md` | 设计报告 |
| `field-reference.md` | 字段说明 |
| `coordinate-standard.md` | 坐标标准 |
| `schema-versioning.md` | 版本管理 |
| `validation-rules.md` | 验证规范 |
| `compatibility-analysis.md` | 兼容性分析 |
| `migration-guide.md` | 迁移指南 |
| `agent-interface.md` | 跨 Agent 接口规范 |
| `README.md` | 本文件 |

### 2.4 示例

| 文件 | 内容 | 验证结果 |
|---|---|---|
| `example-world.json` | 《光域·叶绿体研究站》完整世界，覆盖 17 类实体、chapters/expansion/dialogues | 0 error / 0 warning |
| `example-world-state.json` | 示例存档，含 learning progress | 0 error / 0 warning |
| `example-world-patch.json` | 增量补丁，新增区域/路径/活动/任务 | 0 error / 0 warning |

示例世界**只用于验证合同**，不要直接放进 `godot-client/data/world-spec.json`；运行时对《秩域·主元盆地》有硬编码计数基线。

---

## 3. 验证命令

### 3.1 现有世界

```bash
node architecture/schema/validate-world.mjs \
  "WorldDesign-矩阵的秩/WorldSpec-矩阵的秩.json" \
  --manifest "assets/manifest/asset-manifest.json"
```

期望：

```text
World: world.rank-basin  Schema: world-spec/1.0
错误: 0  警告: 0
实体: regions=7  interiors=3  buildings=5  paths=10  npcs=6  quests=7  activities=9  interactables=23  portals=6  landmarks=6  assetReferences=54  missingAssets=26  learningMappings=4  assessmentPlan=5
RESULT: PASS
```

### 3.2 示例世界 + 存档

```bash
node architecture/schema/validate-world.mjs \
  architecture/schema/example-world.json \
  --manifest assets/manifest/asset-manifest.json \
  --state architecture/schema/example-world-state.json
```

### 3.3 示例世界 + 补丁

```bash
node architecture/schema/validate-world.mjs \
  architecture/schema/example-world.json \
  --manifest assets/manifest/asset-manifest.json \
  --patch architecture/schema/example-world-patch.json
```

### 3.4 JSON 报告

```bash
node architecture/schema/validate-world.mjs \
  architecture/schema/example-world.json \
  --manifest assets/manifest/asset-manifest.json \
  --json > validation-report.json
```

退出码：`0` 无 error；`1` 有 error；`2` 输入/参数错误。

---

## 4. 设计原则

1. **引擎无关。** 核心合同不出现 Godot 节点、`NodePath`、`res://`。
2. **单一根合同。** 世界一次加载、一次校验；分文件只为复用。
3. **ID 引用。** 场景用 `sceneKey`，资产用 `assetId`；不写路径。
4. **世界独立。** `worldId` 唯一；存档跨世界拒绝。
5. **增量扩展。** `base + patches`，只加不删；`revision` 单调 +1。
6. **坐标固定。** 米、Y-up、`+Z` 南、右手系；室内局部；只绕 Y 转。
7. **旧数据不破坏。** v1 字段保留为 deprecated；现有 WorldSpec 0/0 通过。
8. **教学可追踪。** 目标 → 活动 → 评估 → 证据 → 知识点覆盖。
9. **验证分层。** 结构错、引用错、教学缺，三类分开报。
10. **全有或全无。** 补丁不部分应用；迁移失败回滚。

---

## 5. 版本速查

```json
{
  "schemaVersion": "world-spec/2.0",
  "worldVersion": "2.0.0",
  "revision": 2
}
```

```json
{
  "schemaVersion": "world-state/1.0",
  "stateVersion": "1.0.0",
  "worldRevision": 2
}
```

- `schemaVersion`：合同代际，接受 `world-spec/1.0` 与 `2.0`。
- `worldVersion`：内容 SemVer。
- `revision`：补丁序号，从 0 开始。
- `stateVersion`：存档结构 SemVer。

补丁：

```json
{
  "baseRevision": 2,
  "targetRevision": 3
}
```

---

## 6. 现有兼容性

- 现有 `WorldSpec-矩阵的秩.json`：**0 error / 0 warning / PASS**。
- 7 区域、5 建筑、3 室内、6 NPC、7 任务、9 活动、23 交互物、6 传送门、54 资产引用。
- 未修改 `godot-client/`、Asset Manifest、Learning Design、Game Design、主元盆地。
- v1 兼容字段：`interiors[].scenePath`、`npcs[].interactionRules.dialogueTree`、`navigation.outdoor.scene`、`navigation.interiors[].scene`、`coordinateSystem.engine/renderer`、`buildNotes`。
- 详见 `compatibility-analysis.md`。

---

## 7. 不要做的事

- 不要为了通过 Schema 删现有字段。
- 不要把示例世界塞进 `godot-client`。
- 不要复制整份 WorldSpec 新增章节。
- 不要写资产路径。
- 不要跨世界复用存档。
- 不要在 warning 未处理时宣称 PASS。

---

## 8. 一句话

**合同不追求建模一切，只追求：旧世界不改、新章节能长、引用可验证、运行时只读一个入口。**
