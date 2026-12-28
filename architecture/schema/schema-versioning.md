# 版本管理规范

本规范定义世界合同的四个版本轴、兼容策略、变更分类、迁移流程与补丁顺序。目标只有两个：**旧世界不因新合同被迫重生成**，**新章节不因旧存档被迫重开**。

---

## 1. 四个版本轴

| 字段 | 位置 | 格式 | 含义 | 谁修改 |
|---|---|---|---|---|
| `schemaVersion` | WorldSpec / WorldState 根 | `world-spec/<major>.<minor>`、`world-state/<major>.<minor>` | 合同代际。决定字段集合与语义。 | 合同维护者 |
| `worldVersion` | WorldSpec 根 | SemVer `MAJOR.MINOR.PATCH` | 内容版本。面向人和发布流程。 | 世界设计 Agent |
| `revision` | WorldSpec 根 | 整数，从 0 开始 | 内容修订号。每应用一个补丁 +1。 | 构建/发布流程 |
| `stateVersion` | WorldState 根 | SemVer | 存档结构版本。与内容版本解耦。 | 运行时/存档层 |

补丁另有两个修订号：

- `baseRevision`：补丁期望的世界 revision。
- `targetRevision`：应用后的 revision，必须等于 `baseRevision + 1`。

### 1.1 当前取值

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

现有《秩域·主元盆地》仍为：

```json
{
  "schemaVersion": "world-spec/1.0",
  "worldVersion": "1.0.0"
}
```

它没有 `revision`，按 **0** 处理；没有 `chapters` / `expansion` / `compatibility`，按单章节、单文件世界处理。这是合法的 v1 文档，不需要为了通过校验而补字段。

---

## 2. 兼容策略

### 2.1 读取方义务

1. 先读 `schemaVersion`，再决定用哪一代 Schema。**不得用旧 Schema 硬校验新文档**。
2. 同一 major 内，读取方必须接受自己支持的 minor 及更低的 minor。
3. 遇到未知字段时：
   - 严格创作校验（本目录 `validate-world.mjs`）可以报错，这是为了抓拼写错误。
   - 运行时读取必须**保留未知字段**，不得因为不认识的字段丢弃整个实体或整个存档。
4. 遇到未知 `extensions.<namespace>` 时，原样保留，不解释、不删除。
5. 遇到未知枚举值时，按该字段的 `default` 或“未知态”处理；不得崩溃。无法处理的实体应跳过并记录诊断，而不是让整个世界加载失败。

### 2.2 写入方义务

1. 新内容只写当前稳定 major；实验字段放 `extensions`。
2. 不得删除旧世界仍在使用的 ID。
3. 不得改变已有字段的单位、轴向、原点或语义。要改就升 major。
4. 新增可选字段可以升 minor；新增必填字段必须升 major。
5. 枚举删除、类型变更、必填性收紧，必须升 major。
6. 只允许在 `extensions` 中写引擎私有字段；核心合同不出现 `NodePath`、`res://`、场景树路径。

### 2.3 兼容矩阵

| 文档 `schemaVersion` | 读取方支持 1.0 | 读取方支持 2.0 | 处理 |
|---|---|---|---|
| `world-spec/1.0` | 严格通过 | 应通过（v1 兼容字段） | 直接读；未知新字段不存在 |
| `world-spec/2.0` | 不应硬读 | 严格通过 | 用 2.0 Schema；旧读取方应升级或宽容读取 |
| `world-state/1.0` | 通过 | 应通过 | v1 存档补默认值后可读 |
| `world-state/2.0` | 不应硬读 | 通过 | 用 2.0 存档 Schema |

> 当前验证器对 `world-spec/1.0` 与 `world-spec/2.0` 都接受；`world-state/1.0` 与 `world-state/2.0` 都接受。它不按版本切换文件，而是用同一套兼容 Schema 覆盖两代字段。这样现有地图不用改，新世界也能用新字段。

---

## 3. 变更分类

| 变更 | 版本动作 | 示例 | 是否允许 |
|---|---|---|---|
| 修错别字、调数值、换颜色 | `worldVersion` PATCH + `revision` +1 | 把一扇门宽度 2.2 改成 2.4 | 允许 |
| 新增区域/建筑/NPC/任务/活动/评估/对话 | `worldVersion` MINOR + `revision` +1 | 新增 `region.calvin-chamber` | 允许 |
| 解锁已有区域 | `worldVersion` MINOR 或 PATCH + `revision` +1 | 把 `region.rank-core` 从 locked 改为 unlocked | 允许 |
| 删除实体 | 禁止；用 `deprecate` | 删除 `npc.old` | 不允许 |
| 复用已废弃 ID | 禁止 | 新 NPC 继续叫 `npc.old` | 不允许 |
| 改 ID 拼写 | 视为删除 + 新增，旧 ID `deprecate` | `quest.01` → `quest.01.dock-briefing` | 需迁移 |
| 改坐标原点/轴向/单位 | `schemaVersion` MAJOR | 从 Y-up 改 Z-up | 需迁移 |
| 新增必填字段 | `schemaVersion` MAJOR | 所有 NPC 必须有 `schedule` | 需迁移 |
| 新增可选字段 | `schemaVersion` MINOR | NPC 增加 `voiceId` | 允许 |
| 删除枚举值 | `schemaVersion` MAJOR | 删掉 `type: "story"` | 需迁移 |
| 改字段语义 | `schemaVersion` MAJOR | `height` 从“屋顶绝对高度”改成“建筑总高” | 需迁移 |
| 改存档字段 | `stateVersion` MAJOR/MINOR | 增加 `learning.knowledgePoints` | 按存档规则 |

### 3.1 为什么“新增区域”不是新世界

`worldId` 是世界身份，不是章节身份。新增章节应：

1. 在 `chapters[]` 追加一条 `chapterId`。
2. 用补丁新增 `regions/buildings/npcs/quests/activities/assessments/dialogues`。
3. 只对已有区域做 `unlock`，不改已有几何。
4. `worldVersion` 升 MINOR，`revision` +1。

不得因为新增一章就重新生成整张地图，也不得复制一份 `worldId` 不同的“新世界”来伪装扩展。

---

## 4. 迁移流程

### 4.1 通用步骤

```text
1. 冻结输入：备份原 WorldSpec、WorldState、Asset Manifest。
2. 检测：读 schemaVersion、worldVersion、revision、stateVersion。
3. 映射：按迁移表补字段、改引用、保留旧字段。
4. 校验：新 Schema + 语义规则 + Manifest；必须 0 error。
5. 写回：先写临时文件，校验通过后原子替换。
6. 记录：写 migration 记录（from/to、时间、工具版本、变更摘要）。
7. 回滚：保留原文件；迁移失败直接回滚，不留下半迁移状态。
```

### 4.2 v1 → v2 WorldSpec 迁移

现有 `world-spec/1.0` 可以**原地保留**。只有在需要新能力时才迁移；迁移是加法，不是重写。

| v1 字段 | v2 处理 | 说明 |
|---|---|---|
| `schemaVersion: "world-spec/1.0"` | 可改为 `"world-spec/2.0"` | 不强制；v2 读取方接受 1.0 |
| `worldId: "world.rank-basin"` | 保留 | 新 ID 推荐 `course-slug-NNN`，但旧 ID 合法 |
| `worldVersion: "1.0.0"` | 保留或升 `2.0.0` | 内容有扩展才升 |
| 无 `revision` | 补 `"revision": 0` | 或按已有补丁数补 |
| 无 `courseId` / `chapterId` | 可选补 | 建议 `course.linear-algebra` / `chap.rank` |
| 无 `chapters` | 可选补一条 base chapter | 单章节世界可省略 |
| 无 `expansion` | 可选补 `{ "mode": "single-file" }` | 单文件世界可省略 |
| 无 `compatibility` | 可选补 | 声明最低运行时 |
| `interiors[].scenePath` | 保留；新内容写 `sceneKey` | `scenePath` 标记 deprecated |
| `npcs[].interactionRules.dialogueTree` | 保留；新内容写顶层 `dialogues[]` + `dialogueId` | 内联树标记 deprecated |
| `navigation.outdoor.scene` | 保留；新内容写 `sceneKey` | deprecated |
| `navigation.interiors[].scene` | 保留；新内容写 `sceneKey` | deprecated |
| `coordinateSystem.engine` / `renderer` | 保留；新内容放 `extensions.godot` | deprecated |
| `buildNotes` | 保留；新内容放 `extensions.godot.buildNotes` | deprecated |
| `assetRef` 字符串 | 保留；新内容写 `{ "assetId": "..." }` | 字符串是 legacy 写法 |
| `worldScale.size` 对象 | 保留；新内容写 `[x,y,z]` | 对象是 legacy 写法 |

**不需要改的**：区域 ID、建筑 ID、NPC ID、任务 ID、坐标、bounds、资产 Manifest、Godot 场景路径。迁移不是“统一格式”，不得为了好看而破坏现有地图数据。

### 4.3 v1 → v2 WorldState 迁移

| v1 存档 | v2 处理 |
|---|---|
| 无 `worldRevision` | 补 `0` 或当前世界 revision |
| 无 `stateVersion` | 补 `"1.0.0"` |
| 无 `learning` | 补空 `learning` 对象；已开课存档可按任务状态推导 |
| 无 `appliedPatches` | 补 `[]` |
| 未知字段 | 原样放回，或收进 `extensions.legacy` |

存档迁移必须**先备份再写**。不允许在加载失败时用空存档覆盖原存档。

### 4.4 回滚

- 保留 `world-spec.v1.json` 与 `world-state.v1.json` 原件。
- 迁移后的文件写新路径，例如 `world-spec.v2.json`。
- 运行时切换用配置项，不覆盖旧文件。
- 迁移记录写入 `migration-log.json`，至少包含 `fromSchema`、`toSchema`、`fromRevision`、`toRevision`、`tool`、`timestamp`、`notes`。

---

## 5. 补丁与 revision 协议

### 5.1 顺序

```text
baseRevision 0 --patch.001--> revision 1
revision 1     --patch.002--> revision 2
revision 2     --patch.003--> revision 3
```

每个补丁：

```json
{
  "patchId": "patch.002.calvin-chamber",
  "worldId": "world.photosynthesis-001",
  "baseRevision": 2,
  "targetRevision": 3,
  "schemaVersion": "world-spec/2.0",
  "operations": [],
  "provenance": {}
}
```

规则：

1. `targetRevision === baseRevision + 1`。
2. 应用前检查当前世界 `revision === baseRevision`。
3. 不允许跳号、重复应用、并行写同一 revision。
4. 同一 `patchId` 只能应用一次；应用记录写入 `state.appliedPatches`。
5. 补丁只允许 `add / update / unlock / deprecate / replace`，**没有 delete**。
6. `add` 的 ID 不得已存在；`update/unlock/deprecate/replace` 的 ID 必须已存在。
7. `deprecate` 建议提供 `replacedBy`；旧 ID 永久保留，不得复用。
8. 补丁的 `checksum` 可选；有则应用前校验。

### 5.2 冲突处理

| 情况 | 处理 |
|---|---|
| 当前 revision > baseRevision | 拒绝；提示补丁已过期，需要 rebase |
| 当前 revision < baseRevision | 拒绝；缺少前置补丁 |
| 同一 ID 被两个补丁新增 | 后一个拒绝；人工合并 |
| `update` 目标已被弃用 | 拒绝；改指向 `replacedBy` |
| 补丁结构合法但语义失败 | 拒绝整个补丁；不部分应用 |

补丁应用必须**全有或全无**。不允许“应用了一半，留下一个坏世界”。

---

## 6. 弃用周期

| 阶段 | 动作 | 最短周期 |
|---|---|---|
| Announce | 文档标记 deprecated，给替代字段 | 1 个 minor |
| Dual-read | 读取方同时支持旧字段与新字段 | 1 个 minor |
| Migrate | 写入方全部改新字段；旧世界可保留 | 1 个 release |
| Remove | 下一个 major 删除旧字段 | major |

当前 deprecated 字段：

- `interiors[].scenePath` → `interiors[].sceneKey`
- `npcs[].interactionRules.dialogueTree` → `dialogues[]` + `interactionRules.dialogueId`
- `navigation.outdoor.scene` → `navigation.outdoor.sceneKey`
- `navigation.interiors[].scene` → `navigation.interiors[].sceneKey`
- `coordinateSystem.engine` → `extensions.godot.engine`
- `coordinateSystem.renderer` → `extensions.godot.renderer`
- `buildNotes` → `extensions.godot.buildNotes`
- `assetRef` 字符串 → `{ "assetId": "..." }`
- `worldScale.size` 对象 → `[x, y, z]`

这些字段在 `world-spec/2.0` 中仍合法，不会被验证器报错。它们只是“不推荐新内容使用”。

---

## 7. 版本协商伪代码

```text
read doc
if doc.schemaVersion missing:
    reject("缺少 schemaVersion")
major = parseMajor(doc.schemaVersion)
if major > SUPPORTED_MAJOR:
    if TOLERANT_READ:
        load with best-effort schema; preserve unknown fields
    else:
        reject("需要更新读取器")
if major < SUPPORTED_MAJOR - 1:
    reject("过旧，需迁移")
load schema for doc.schemaVersion
validate structure
validate semantics
if doc.worldVersion major changes:
    require migration record
if state.worldRevision < doc.revision:
    migrate state forward
if state.worldRevision > doc.revision:
    reject("存档来自更新的世界")
```

---

## 8. 版本相关校验门

| 门 | 条件 | 失败级别 |
|---|---|---|
| VERSION-001 | `schemaVersion` 存在且匹配 `world-spec/\d+\.\d+` 或 `world-state/\d+\.\d+` | error |
| VERSION-002 | `worldVersion` / `stateVersion` 是 SemVer | error |
| VERSION-003 | `revision` 是非负整数 | error |
| VERSION-004 | `patch.targetRevision === patch.baseRevision + 1` | error |
| VERSION-005 | 存档 `worldRevision` 不大于世界 `revision` | error |
| VERSION-006 | 存档 `worldId` 与世界 `worldId` 一致 | error |
| VERSION-007 | 同一 `patchId` 不重复应用 | error |

这些门由 Schema 与 `validate-world.mjs` 共同保证；其中 VERSION-004 至 006 已实现为 `PATCH-002`、`STATE-002`、`STATE-001`。

---

## 9. 最小示例

### 9.1 单文件世界（v1 兼容）

```json
{
  "schemaVersion": "world-spec/1.0",
  "worldId": "world.rank-basin",
  "worldVersion": "1.0.0",
  "title": "秩域 · 主元盆地"
}
```

### 9.2 可扩展世界（v2）

```json
{
  "schemaVersion": "world-spec/2.0",
  "worldId": "world.photosynthesis-001",
  "courseId": "course.biology",
  "chapterId": "chap.photosynthesis",
  "worldVersion": "2.0.0",
  "revision": 2,
  "chapters": [
    { "chapterId": "chap.photosynthesis", "title": "光合作用", "status": "released", "isBase": true, "order": 0, "addedInRevision": 0 }
  ],
  "expansion": {
    "mode": "base-plus-patches",
    "baseRevision": 1,
    "patchIds": ["patch.001.calvin"],
    "policy": "append-only"
  },
  "compatibility": {
    "minRuntimeSchema": "world-spec/2.0",
    "backwardCompatibleTo": "1.0.0"
  }
}
```

### 9.3 补丁

```json
{
  "patchId": "patch.002.calvin-chamber",
  "worldId": "world.photosynthesis-001",
  "baseRevision": 2,
  "targetRevision": 3,
  "schemaVersion": "world-spec/2.0",
  "operations": [
    {
      "op": "add",
      "entityType": "region",
      "entityId": "region.calvin-chamber",
      "value": { "regionId": "region.calvin-chamber", "name": "卡尔文实验舱", "type": "laboratory" }
    }
  ],
  "provenance": { "generatedBy": "agent.world-design" }
}
```

---

## 10. 一句话原则

**世界身份不随章节变，坐标语义不随版本漂，旧字段不因新格式死，补丁只能加不能删。**
