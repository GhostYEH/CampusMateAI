# 跨 Agent 接口规范

本规范是其他 Agent 使用世界合同的**唯一入口**。目标：任何 Agent 都能产出可验证的 JSON，不需要读别人的脚本，也不需要猜字段。

适用范围：

- World Design Agent（世界设计）
- Learning Design Agent（学习设计）
- Game Design Agent（玩法设计）
- Scene / Asset Agent（场景与资产）
- Godot Runtime Agent（运行时）
- Validation / QA Agent（验证与发布）

---

## 1. 所有 Agent 的共同规则

1. **只写 ID，不写路径。** 场景用 `sceneKey`/ID，资产用 `assetId`；禁止 `res://`、`http://`、绝对路径。
2. **不改别人的文件。** 不改 `godot-client/`、Asset Manifest、Learning Design、Game Design、主元盆地地图。
3. **先验证再交付。** 任何 WorldSpec/WorldState/WorldPatch 必须跑 `validate-world.mjs`，0 error 才能交接。
4. **不编造 ID。** 引用不存在的 NPC/任务/活动/评估时，验证器会报 `LINK-002`；不要用“看起来合理”的 ID 蒙混。
5. **不跨世界复用。** `worldId` 是硬边界；不同课程的 NPC/任务/存档不得混。
6. **坐标按 `coordinate-standard.md`。** 世界米、Y-up、+Z 南；室内局部；只绕 Y 转。
7. **新增内容用补丁。** 不复制整份 WorldSpec 来“新增一章”。
8. **旧字段不删。** 迁移是加法；`scenePath`/`dialogueTree` 等 deprecated 字段保留到下一个 major。
9. **所有文本可本地化。** 面向玩家的文本用稳定 ID + 文本，不把大段自然语言塞进 ID。
10. **交接带验证报告。** 至少带 `worldId`、`revision`、`schemaVersion`、`validation.ok`。

---

## 2. 生产者 → 消费者矩阵

| 生产者 | 产物 | 主要消费者 | 必带字段 | 验证门 |
|---|---|---|---|---|
| Learning Design | 教学目标/知识点/评估意图 | World Design、Game Design | `objectiveId`、`knowledgePointIds`、`assessmentId`、`evidenceId` | 目标可追到评估/证据 |
| Game Design | 玩法任务/活动类型/判分意图 | World Design、Runtime | `gameDesignTaskIds`、`activity.type`、`interaction.type` | 活动有区域/评估 |
| World Design | WorldSpec / WorldPatch | Runtime、Asset、QA | 17 类实体、`worldId`、`revision`、`assetReferences` | `validate-world.mjs` 0 error |
| Scene / Asset | Asset Manifest / 场景键 | World Design、Runtime | `assetId`、`slug`、`sceneKey` | 资产存在、无路径 |
| Runtime | WorldState / 运行时诊断 | QA、World Design | `worldId`、`worldRevision`、`learning` | `--state` 0 error |
| QA | 验证报告 / 兼容性结论 | 所有 Agent | `ok`、`errors`、`warnings`、`counts` | 发布门 |

---

## 3. World Design Agent 接口

### 3.1 输出什么

- 新世界：一份完整 `WorldSpec`（`world-spec-schema.json`）。
- 已有世界扩展：一份 `WorldPatch`（`world-state-schema.json#/$defs/WorldPatch`），不复制整图。
- 章节清单：`chapters[]`；基础章节 `isBase: true`。

### 3.2 最小 WorldSpec 骨架

```json
{
  "schemaVersion": "world-spec/2.0",
  "worldId": "world.example-001",
  "courseId": "course.example",
  "chapterId": "chap.01",
  "worldVersion": "1.0.0",
  "revision": 0,
  "title": "示例世界",
  "language": "zh-CN",
  "worldTheme": "示例主题",
  "worldPremise": "示例前提；运行时要求这两个字段存在。",
  "coordinateSystem": {
    "units": "meter",
    "upAxis": "Y",
    "forwardAxis": "+Z",
    "handedness": "right-handed",
    "origin": "出生区中心地面，Y=0",
    "axes": { "x": "+X 东，-X 西", "y": "+Y 上", "z": "+Z 南，-Z 北" },
    "assetConvention": "asset forward +Z, origin center-bottom, minY=0"
  },
  "worldScale": { "bounds": { "x": [-20, 20], "y": [0, 8], "z": [-20, 20] } },
  "regions": [],
  "terrain": { "base": { "id": "terrain.base", "name": "草地", "y": 0 } },
  "paths": [],
  "buildings": [],
  "interiors": [],
  "landmarks": [],
  "npcs": [],
  "quests": [],
  "activities": [],
  "interactables": [],
  "spawnPoints": {},
  "portals": [],
  "navigation": { "outdoor": { "navId": "nav.outdoor", "bounds": { "x": [-20, 20], "y": [0, 8], "z": [-20, 20] } } },
  "assetReferences": [],
  "missingAssets": [],
  "learningMappings": [],
  "assessmentPlan": [],
  "telemetry": [],
  "performanceBudget": {},
  "artDirection": {},
  "provenance": { "generatedBy": "agent.world-design" }
}
```

这只是骨架；`regions` 为空时可达性检查会跳过，但真实世界必须有内容。

### 3.3 新增章节的补丁规则

```json
{
  "patchId": "patch.001.new-chapter",
  "worldId": "world.example-001",
  "chapterId": "chap.02",
  "baseRevision": 0,
  "targetRevision": 1,
  "schemaVersion": "world-spec/2.0",
  "operations": [
    { "op": "add", "entityType": "region", "entityId": "region.new", "value": { "regionId": "region.new", "name": "新区域", "type": "laboratory", "bounds": { "x": [0, 10], "y": [0, 6], "z": [0, 10] } } }
  ],
  "provenance": { "generatedBy": "agent.world-design" }
}
```

硬规则：

- `targetRevision = baseRevision + 1`。
- `add` 的 ID 不得在 base world 已存在。
- `update/unlock/deprecate/replace` 的 ID 必须已存在。
- `unlock` 只用于 region；新增区域的解锁条件写进 `value.unlockCondition`，不要在同一补丁里 `unlock` 新 ID。
- 不删除实体；旧 ID 用 `deprecate` + `replacedBy`。
- 不复制已有区域/建筑/NPC；只追加。

### 3.4 必须自检

```bash
node architecture/schema/validate-world.mjs \
  <world-or-example.json> \
  --manifest assets/manifest/asset-manifest.json
```

- `errors.length === 0`。
- warning 逐条写 disposition。
- 确认 `worldId` 没变、已有 ID 没变、坐标没被重写。

---

## 4. Learning Design Agent 接口

Learning Design 不写地图，只写“学什么、怎么证明”。

### 4.1 必须提供

| 字段 | 说明 |
|---|---|
| `objectiveId` | 学习目标 ID，如 `goal.1` |
| `objectiveSummary` | 一句话目标 |
| `knowledgePointIds` | 知识点 ID，如 `kp.light-reaction` |
| `assessmentId` | 评估 ID，如 `assess.photon-sort` |
| `evidenceId` | 证据 ID，如 `ev.photon-sort` |
| `passCriteria` | 通过标准，2–5 条 |
| `feedback.success/failure` | 成功/失败反馈 |

### 4.2 映射到 WorldSpec

World Design 会把 Learning Design 的输出落到：

```json
{
  "learningMappings": [
    {
      "objectiveId": "goal.1",
      "objectiveSummary": "按波长与受体完成光子分拣。",
      "knowledgePointIds": ["kp.light-reaction", "kp.photon-absorption"],
      "assessmentId": "assess.photon-sort",
      "evidenceId": "ev.photon-sort"
    }
  ],
  "assessmentPlan": [
    {
      "assessmentId": "assess.photon-sort",
      "objectiveId": "goal.1",
      "evidenceId": "ev.photon-sort",
      "validator": "biology.photon-sort",
      "required": true,
      "passCriteria": ["..."],
      "feedback": { "success": "...", "failure": "..." }
    }
  ],
  "knowledgePointCoverage": [
    {
      "knowledgePointId": "kp.light-reaction",
      "activityIds": ["act.01.photon-sort"],
      "assessmentId": "assess.photon-sort"
    }
  ]
}
```

规则：

- 每个 `assessment.objectiveId` 必须有 `learningMapping`，否则 `TEACH-001`。
- 每个 `learningMapping.evidenceId` 必须在评估或任务里定义，否则 `TEACH-005`。
- 每个知识点必须出现在映射或活动里，否则 `TEACH-006`。
- 每个活动的知识点必须有 `knowledgePointCoverage`，否则 `TEACH-007`。
- 不写坐标、不写资产、不写场景路径。

---

## 5. Game Design Agent 接口

Game Design 不写地图，只写“玩家做什么、怎么判”。

### 5.1 必须提供

| 字段 | 说明 |
|---|---|
| `gameDesignTaskIds` | 玩法任务 ID，如 `task.1` |
| `activity.type` | `classification/simulation/dialogue/exploration/...` |
| `interaction.type` | `sort/quiz/dialogue/...` |
| `interaction.validator` | 判分器 ID，如 `biology.photon-sort` |
| `activity.required` | 是否必修 |
| `hintLadder` | 3 级提示 |

### 5.2 World Design 会落成

```json
{
  "activities": [
    {
      "activityId": "act.01.photon-sort",
      "title": "光子分拣",
      "type": "classification",
      "mode": "challenge",
      "regionId": "interior.chloroplast-lab",
      "interactableId": "int.photon-console",
      "objectiveIds": ["goal.1"],
      "knowledgePointIds": ["kp.light-reaction", "kp.photon-absorption"],
      "gameDesignTaskIds": ["task.1"],
      "required": true,
      "interaction": {
        "type": "sort",
        "actions": ["inspect", "assign", "submit"],
        "validator": "biology.photon-sort",
        "maxAttempts": 3,
        "hintLadder": ["...", "...", "..."]
      },
      "assessmentId": "assess.photon-sort",
      "execution": { "status": "available", "validatorId": "biology.photon-sort" }
    }
  ]
}
```

规则：

- 活动必须有 `regionId`；没有落点的活动不要交付。
- 需要判分的活动必须有 `assessmentId`，否则 `TEACH-004`。
- `required: false` 的 enrichment 活动可以不配评估，但不要拿它当主评估。
- `validator` 是 ID，不是代码；判分逻辑由 Runtime/Validator 注册表实现。
- 不写 NPC 位置、建筑 footprint、资产路径。

---

## 6. Scene / Asset Agent 接口

### 6.1 资产

只允许：

```json
{
  "assetId": "env.wall-01",
  "name": "模块墙",
  "category": "environment",
  "usedIn": ["building.chloroplast-station"],
  "role": "实验站外壳"
}
```

禁止：

```json
{
  "path": "res://assets/models/env-wall-01.glb",
  "url": "https://...",
  "file": "architecture/schema/example-world.json",
  "src": "..."
}
```

- `assetId` 必须在 `asset-manifest.json` 的 `assets[].id` 里。
- 缺失资产写 `missingAssets`，不要写假路径。
- `usedIn` 只能是已存在的 `region.*` / `interior.*` / `building.*` / `landmark.*`。
- 资产朝向 `+Z`、脚底 `minY=0`、缩放 1；不满足时在 Manifest 的 `runtime.yawDeg` 修正。

### 6.2 场景键

- 室内用 `sceneKey: "interior.<id>"`；可保留 `scenePath` 作为 fallback。
- 户外用 `sceneKey: "world.outdoor"`。
- 不在 WorldSpec 写 `res://` 路径；路径由运行时场景注册表解析。

---

## 7. Godot Runtime Agent 接口

### 7.1 读取边界

唯一入口：`godot-client/scripts/autoload/WorldAdapter.gd`。  
数据源：`res://data/world-spec.json`、`res://data/asset-manifest.json`。

运行时必须：

1. 先读 `schemaVersion`，接受 `world-spec/1.0` 与 `2.0`。
2. 顶层必需字段与 `WorldAdapter.gd` 的 `required_top` 对齐。
3. 资产只通过 `assetId` → Manifest → `res://assets/models/<slug>.glb` 解析。
4. 室内用 `sceneKey` 优先，`scenePath` 回退。
5. NPC 对话用 `dialogueId` 优先，`dialogueTree` 回退。
6. 存档检查 `worldId` 与 `worldRevision`；不跨世界读档。
7. 不硬编码新世界的实体计数；rank-basin 的 7/5/3/6/7/9/23/6/54 只是垂直切片基线。

### 7.2 不做什么

- 不把坐标写进 GDScript 常量；从 Spec 读。
- 不按节点名猜实体 ID；用 `get_region(id)` 等接口。
- 不修改 `WorldSpec` 数据来适配运行时；适配层负责兼容。
- 不把室内场景整体搬到世界坐标；室内独立加载。

### 7.3 存档

```json
{
  "schemaVersion": "world-state/1.0",
  "worldId": "world.rank-basin",
  "worldRevision": 0,
  "stateVersion": "1.0.0",
  "player": { "scene": "region.arrival-dock", "position": [0, 0, 0] }
}
```

- 存档必须带 `worldId`；不匹配拒绝加载。
- `worldRevision` 小于世界 revision 时走迁移；大于时拒绝。
- 学习进度写 `learning.objectives` / `learning.knowledgePoints`，不要只写自由文本。

---

## 8. Validation / QA Agent 接口

### 8.1 发布门

```bash
node architecture/schema/validate-world.mjs \
  "$WORLD_SPEC" \
  --manifest "$ASSET_MANIFEST" \
  --state "$WORLD_STATE" \
  --patch "$WORLD_PATCH" \
  --json > validation-report.json
```

通过条件：

- `ok === true`
- `errors.length === 0`
- warning 有 disposition
- `worldId` 与存档一致
- `revision` 与补丁序列一致

### 8.2 报告最小字段

```json
{
  "worldId": "world.rank-basin",
  "schemaVersion": "world-spec/1.0",
  "revision": 0,
  "ok": true,
  "errors": [],
  "warnings": [],
  "counts": {},
  "state": { "ok": true },
  "patches": [{ "patchId": "patch.001", "ok": true }]
}
```

### 8.3 不通过时

- 结构错误：退回生产者，不进入语义修复。
- 语义错误：按 `code` 定位；不要靠“改验证器”绕过。
- warning：写 disposition（接受/修复/延后），不能静默。

---

## 9. 交接信封（建议）

任何 Agent 交接文件时，附一个 `handoff.json`：

```json
{
  "handoffId": "handoff.world-design.to.runtime.001",
  "from": "agent.world-design",
  "to": "agent.godot-runtime",
  "worldId": "world.photosynthesis-001",
  "schemaVersion": "world-spec/2.0",
  "worldVersion": "2.0.0",
  "revision": 2,
  "artifacts": [
    { "path": "architecture/schema/example-world.json", "role": "world-spec" },
    { "path": "architecture/schema/example-world-state.json", "role": "world-state" }
  ],
  "validation": {
    "ok": true,
    "errors": 0,
    "warnings": 0,
    "command": "node architecture/schema/validate-world.mjs ..."
  },
  "notes": "示例世界；不直接放入 godot-client。"
}
```

规则：

- `worldId` 必须与产物一致。
- `revision` 必须是应用补丁后的 revision。
- `validation.ok` 必须为 true。
- `artifacts.path` 用项目相对路径；不写绝对路径。
- 不把中间文件、临时截图、旧版本放进 `artifacts`。

---

## 10. 最小合法示例

### 10.1 Region

```json
{
  "regionId": "region.example",
  "name": "示例区域",
  "type": "hub",
  "bounds": { "x": [-10, 10], "y": [0, 4], "z": [-10, 10] }
}
```

### 10.2 NPC

```json
{
  "npcId": "npc.example",
  "name": "示例导师",
  "role": "teacher",
  "location": { "scene": "region.example", "position": [0, 0, 0], "facing": "south" },
  "questIds": ["quest.example"]
}
```

### 10.3 Quest

```json
{
  "questId": "quest.example",
  "title": "示例任务",
  "type": "main",
  "giver": "npc.example",
  "regionId": "region.example",
  "activityIds": ["act.example"]
}
```

### 10.4 Activity

```json
{
  "activityId": "act.example",
  "title": "示例活动",
  "type": "dialogue",
  "regionId": "region.example",
  "assessmentId": null
}
```

### 10.5 Assessment

```json
{
  "assessmentId": "assess.example",
  "objectiveId": "goal.example",
  "evidenceId": "ev.example",
  "validator": "example.validator",
  "required": true,
  "passCriteria": ["完成示例操作"],
  "feedback": { "success": "通过", "failure": "再试一次" }
}
```

---

## 11. 禁止清单

- ❌ 在 WorldSpec 写 `res://`、`http://`、绝对路径。
- ❌ 用 `scenePath` 代替 `sceneKey` 作为新内容主字段。
- ❌ 复制整份 WorldSpec 来新增章节。
- ❌ 删除实体或复用已弃用 ID。
- ❌ 跨世界复用 NPC/任务/存档。
- ❌ 把室内局部坐标当世界坐标。
- ❌ 把 `validator` 写成一段自然语言或代码。
- ❌ 改 `godot-client/` 来适配新 Schema。
- ❌ 改 Asset Manifest 来“让验证通过”。
- ❌ 在 warning 未处理的情况下宣称 PASS。

---

## 12. 一句话原则

**World Design 产出可验证的世界，Learning/Game Design 产出可追踪的目标与活动，Asset 产出可解析的 ID，Runtime 只读不猜，QA 用同一把尺子判卷。**
