# 迁移指南：v1 → v2

本指南只处理**可选升级**。现有《秩域·主元盆地》`world-spec/1.0` 已经原样通过新验证器，**不迁移也能继续运行**。迁移只在需要新能力时做，例如：

- 同一课程新增章节，使用 `base-plus-patches`；
- 要把 `scenePath` / `dialogueTree` 逐步换成 `sceneKey` / 顶层 `dialogues`；
- 要输出 `world-spec/2.0` 给只认 v2 的工具链；
- 要把存档纳入统一迁移流程。

**不要**为了“格式统一”重写现有地图、改 ID、改坐标、改 Asset Manifest。

---

## 1. 迁移原则

1. **加法优先**：能补可选字段就不改已有字段。
2. **ID 不动**：`world.rank-basin`、`region.*`、`npc.*`、`quest.*` 全部保留。
3. **坐标不动**：bounds、position、footprint 原样保留。
4. **旧字段不删**：`scenePath`、`dialogueTree`、`navigation.*.scene` 继续保留，标 deprecated。
5. **先备份再写**：任何迁移都保留原件。
6. **先验证再替换**：新文件 0 error / 0 warning 才切换。
7. **全有或全无**：迁移失败回滚，不留半迁移状态。

---

## 2. 迁移前检查

```powershell
# 1. 确认当前文件
$src = 'G:\组件测试\WorldDesign-矩阵的秩\WorldSpec-矩阵的秩.json'
Get-Item -LiteralPath $src | Select-Object FullName, Length, LastWriteTime

# 2. 先跑一次基线
node 'G:\组件测试\architecture\schema\validate-world.mjs' $src `
  --manifest 'G:\组件测试\assets\manifest\asset-manifest.json'

# 3. 备份
Copy-Item -LiteralPath $src -Destination 'G:\组件测试\WorldDesign-矩阵的秩\WorldSpec-矩阵的秩.v1.backup.json' -Force
```

基线应为：

```text
错误: 0  警告: 0
RESULT: PASS
```

如果基线不是 0/0，先修基线，不要开始迁移。

---

## 3. 最小迁移：只补版本与扩展字段

这是最安全的迁移。只改根字段，不动任何实体。

### 3.1 迁移前

```json
{
  "schemaVersion": "world-spec/1.0",
  "worldId": "world.rank-basin",
  "worldVersion": "1.0.0",
  "title": "秩域 · 主元盆地"
}
```

### 3.2 迁移后

```json
{
  "schemaVersion": "world-spec/2.0",
  "worldId": "world.rank-basin",
  "courseId": "course.linear-algebra",
  "chapterId": "chap.rank",
  "worldVersion": "2.0.0",
  "revision": 0,
  "title": "秩域 · 主元盆地",
  "chapters": [
    {
      "chapterId": "chap.rank",
      "title": "矩阵的秩：主元盆地",
      "status": "released",
      "isBase": true,
      "order": 0,
      "addedInRevision": 0,
      "summary": "90 分钟本科线性代数世界。",
      "learningDesignRef": "WorldDesign-矩阵的秩",
      "gameDesignRef": "WorldDesign-矩阵的秩"
    }
  ],
  "expansion": {
    "mode": "single-file",
    "baseRevision": 0,
    "patchIds": [],
    "policy": "append-only"
  },
  "compatibility": {
    "minRuntimeSchema": "world-spec/1.0",
    "backwardCompatibleTo": "1.0.0",
    "migrationNotes": "从 v1 最小迁移；实体未改动。"
  }
}
```

注意：

- `worldVersion` 是否升 `2.0.0` 取决于你是否认为这是内容大版本；只补字段也可以保留 `1.0.0`。
- `revision` 从 0 开始；如果已有补丁，按实际数量补。
- `courseId` / `chapterId` 是可选；没有课程聚合需求可以不加。
- `expansion.mode` 先用 `single-file`；以后要加补丁再改 `base-plus-patches`。
- `compatibility.minRuntimeSchema` 指向你实际要求的最低运行时；不要写成运行时还不支持的版本。

### 3.3 验证

```powershell
node 'G:\组件测试\architecture\schema\validate-world.mjs' `
  'G:\组件测试\WorldDesign-矩阵的秩\WorldSpec-矩阵的秩.v2.json' `
  --manifest 'G:\组件测试\assets\manifest\asset-manifest.json'
```

期望 0 error / 0 warning。实体计数应与 v1 完全一致。

---

## 4. 可选迁移：`scenePath` → `sceneKey`

现有 3 个室内：

| interiorId | 现有 `scenePath` | 建议 `sceneKey` |
|---|---|---|
| `interior.pivot-gallery` | `res://scenes/interiors/PivotGallery.tscn` | `interior.pivot-gallery` |
| `interior.equation-clinic` | `res://scenes/interiors/EquationClinic.tscn` | `interior.equation-clinic` |
| `interior.invertibility-observatory` | `res://scenes/interiors/InvertibilityObservatory.tscn` | `interior.invertibility-observatory` |

迁移前：

```json
{
  "interiorId": "interior.pivot-gallery",
  "scenePath": "res://scenes/interiors/PivotGallery.tscn"
}
```

迁移后（保留旧字段）：

```json
{
  "interiorId": "interior.pivot-gallery",
  "sceneKey": "interior.pivot-gallery",
  "scenePath": "res://scenes/interiors/PivotGallery.tscn"
}
```

运行时读取顺序：

```text
1. 读 sceneKey；有则用场景注册表解析。
2. 没有 sceneKey，回退 scenePath。
3. 两者都没有，报错。
```

导航同理：

```json
{
  "navigation": {
    "outdoor": {
      "sceneKey": "world.outdoor",
      "scene": "res://scenes/world/WorldRoot.tscn"
    },
    "interiors": [
      {
        "navId": "nav.pivot-gallery",
        "sceneKey": "interior.pivot-gallery",
        "scene": "res://scenes/interiors/PivotGallery.tscn"
      }
    ]
  }
}
```

---

## 5. 可选迁移：`dialogueTree` → 顶层 `dialogues[]`

现有 NPC 的 `interactionRules.dialogueTree` 是内联树。建议分两步：

### 5.1 第一步：抽出为顶层对话，保留内联

```json
{
  "npcs": [
    {
      "npcId": "npc.cheng",
      "interactionRules": {
        "dialogueId": "dialogue.cheng-intro",
        "dialogueTree": { "...": "原样保留" }
      }
    }
  ],
  "dialogues": [
    {
      "dialogueId": "dialogue.cheng-intro",
      "npcId": "npc.cheng",
      "startNodeId": "node.intro",
      "nodes": [
        { "nodeId": "node.intro", "speaker": "澄", "text": "...", "next": null }
      ]
    }
  ]
}
```

### 5.2 第二步：运行时双读

```text
if npc.interactionRules.dialogueId exists:
    load dialogues[dialogueId]
else if npc.interactionRules.dialogueTree exists:
    load inline tree
```

### 5.3 第三步：确认无引用后移除内联

只有在运行时、编辑器、测试全部改完后，才移除 `dialogueTree`。移除是 breaking change，建议放到下一个 major。

---

## 6. 可选迁移：`worldScale.size` 对象 → 数组

迁移前：

```json
"size": { "x": 112, "z": 112, "y": 13.2 }
```

迁移后：

```json
"size": [112, 13.2, 112]
```

注意顺序是 `[x, y, z]`，不是 `[x, z, y]`。如果不想改，保留对象也合法。

---

## 7. 可选迁移：资产引用字符串 → 对象

迁移前：

```json
"assetRefs": ["env.wall-01", "env.floor-tile-01"]
```

迁移后：

```json
"assetRefs": [
  { "assetId": "env.wall-01", "role": "墙体" },
  { "assetId": "env.floor-tile-01", "role": "地面" }
]
```

字符串仍合法；对象适合需要 `role` / `transform` 的新内容。

---

## 8. 新增章节：用补丁，不复制世界

### 8.1 步骤

```text
1. 确认当前 world.revision = N。
2. 写 patch：baseRevision = N，targetRevision = N+1。
3. 在 chapters[] 追加章节（status: planned/draft）。
4. operations 只 add 新实体；已有区域只 unlock。
5. 验证 patch + world。
6. 应用补丁，写回 world.revision = N+1。
7. 存档 worldRevision 迁移到 N+1。
```

### 8.2 示例补丁骨架

```json
{
  "patchId": "patch.001.new-chapter",
  "worldId": "world.rank-basin",
  "chapterId": "chap.eigenvalues",
  "baseRevision": 0,
  "targetRevision": 1,
  "schemaVersion": "world-spec/2.0",
  "description": "新增特征值章节：只追加区域、NPC、任务与活动。",
  "operations": [
    {
      "op": "add",
      "entityType": "region",
      "entityId": "region.eigenvalue-gallery",
      "value": {
        "regionId": "region.eigenvalue-gallery",
        "name": "特征值回廊",
        "type": "laboratory",
        "bounds": { "x": [20, 40], "y": [0, 8], "z": [-20, 0] },
        "connections": [
          { "to": "region.central-plaza", "via": "path.eigenvalue-branch", "type": "walk" }
        ]
      }
    },
    {
      "op": "add",
      "entityType": "path",
      "entityId": "path.eigenvalue-branch",
      "value": {
        "pathId": "path.eigenvalue-branch",
        "name": "特征值支路",
        "kind": "secondary",
        "width": 4,
        "points": [[20, 0], [28, 0], [36, 0]],
        "from": "region.central-plaza",
        "to": "region.eigenvalue-gallery"
      }
    },
    {
      "op": "unlock",
      "entityType": "region",
      "entityId": "region.eigenvalue-gallery",
      "condition": { "type": "quest-completed", "questId": "quest.05.rank-core" }
    }
  ],
  "provenance": {
    "generatedBy": "agent.world-design",
    "generatorVersion": "2.0.0",
    "generatedAt": "2026-12-06T12:00:00+08:00",
    "sourceInputs": ["chap.eigenvalues"],
    "confidence": 0.8
  }
}
```

注意：`unlock` 只能用于已存在区域。新增区域在同一补丁里已经 `add`，验证器按 base spec 判断存在性，所以不要把 `unlock` 用在同一补丁新增的 ID 上；把解锁条件写进新增区域的 `unlockCondition`。

### 8.3 验证补丁

```powershell
node 'G:\组件测试\architecture\schema\validate-world.mjs' `
  'G:\组件测试\WorldDesign-矩阵的秩\WorldSpec-矩阵的秩.v2.json' `
  --manifest 'G:\组件测试\assets\manifest\asset-manifest.json' `
  --patch 'G:\组件测试\WorldDesign-矩阵的秩\patches\patch.001.new-chapter.json'
```

期望 0 error。warning 逐条判断。

---

## 9. 存档迁移

### 9.1 v1 存档缺字段

| 缺失字段 | 默认值 | 说明 |
|---|---|---|
| `worldRevision` | `0` | 当前世界 revision |
| `stateVersion` | `"1.0.0"` | 存档结构版本 |
| `learning` | 空对象 | `objectives: []`, `summary: {}` |
| `appliedPatches` | `[]` | 没有补丁 |
| `extensions` | `{}` | 可选 |

### 9.2 迁移代码骨架

```js
function migrateStateV1toV2(state, world) {
  const out = structuredClone(state);
  out.schemaVersion = 'world-state/2.0';
  out.stateVersion = '1.0.0';
  out.worldRevision = state.worldRevision ?? 0;
  out.learning = state.learning ?? { objectives: [], summary: {} };
  out.appliedPatches = state.appliedPatches ?? [];
  out.extensions = state.extensions ?? {};
  out.worldId = out.worldId ?? world.worldId;
  out.worldVersion = out.worldVersion ?? world.worldVersion;
  return out;
}
```

### 9.3 迁移后校验

```powershell
node 'G:\组件测试\architecture\schema\validate-world.mjs' `
  'G:\组件测试\WorldDesign-矩阵的秩\WorldSpec-矩阵的秩.v2.json' `
  --manifest 'G:\组件测试\assets\manifest\asset-manifest.json' `
  --state 'G:\组件测试\WorldDesign-矩阵的秩\saves\save.v2.json'
```

`STATE-003` 如果出现，说明存档 revision 小于世界 revision，需要按补丁顺序迁移；不要直接忽略。

---

## 10. 回滚

1. 保留 `WorldSpec-矩阵的秩.v1.backup.json`。
2. 新文件写 `WorldSpec-矩阵的秩.v2.json`，不覆盖 v1。
3. 运行时用配置切换：

```json
{
  "worldSpecPath": "res://data/world-spec.json",
  "worldSpecVersion": "1.0"
}
```

4. 迁移失败：把配置切回 v1，删掉 v2 临时文件。
5. 迁移记录写 `migration-log.json`：

```json
{
  "fromSchema": "world-spec/1.0",
  "toSchema": "world-spec/2.0",
  "fromRevision": 0,
  "toRevision": 0,
  "tool": "validate-world.mjs",
  "timestamp": "2026-12-06T12:00:00+08:00",
  "notes": "最小迁移：只补版本/章节/扩展字段，实体未改。"
}
```

---

## 11. 迁移检查清单

- [ ] 已备份原 WorldSpec / WorldState。
- [ ] 基线验证 0 error / 0 warning。
- [ ] 只改根字段或只增可选字段；没有改 ID/坐标/资产。
- [ ] `schemaVersion` 是 `world-spec/2.0`，不是乱写的 `2`。
- [ ] `worldVersion` 是 SemVer。
- [ ] `revision` 是非负整数。
- [ ] 新文件验证 0 error。
- [ ] 实体计数与 v1 一致（除非确实新增）。
- [ ] 存档 `worldRevision` 与世界一致。
- [ ] 运行时双读 `sceneKey` / `scenePath`。
- [ ] 运行时双读 `dialogueId` / `dialogueTree`。
- [ ] 迁移记录已写。
- [ ] 回滚路径可用。

---

## 12. 不要做的事

- 不要为了让 Schema 通过而删掉现有字段。
- 不要把 `world.rank-basin` 改成 `world.rank-basin.001`。
- 不要把室内局部坐标改成世界坐标。
- 不要把 54 个资产引用重新写成路径。
- 不要复制一份 `world.rank-basin-v2` 当作“新世界”。
- 不要在同一个 revision 上并行应用两个补丁。
- 不要在没有备份的情况下覆盖 `WorldSpec-矩阵的秩.json`。

---

## 13. 一句话原则

**迁移是给旧世界加新能力，不是给旧世界换皮；能加字段就不改字段，能保留就不删除，能回滚才动手。**
