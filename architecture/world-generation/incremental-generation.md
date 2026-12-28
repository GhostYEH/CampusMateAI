# 增量生成与 World Patch

> 版本：1.0.0  
> 目标：同一门课程的新章节、新区域、区域修改都通过 **World Patch** 完成；不重生成整世界，不丢失玩家位置、已完成任务和学习进度。

## 0. 三条不变量

1. **不整份重写**：增量模式只输出变化的对象与关系，不输出完整 `WorldSpec`。
2. **ID 稳定**：已发布的 `region.*`、`quest.*`、`kp.*`、`npc.*` 不再复用、不再改名；删除用 tombstone。
3. **进度防火墙**：补丁不能让已完成的任务重新变难、让已掌握的知识点清零、让玩家卡在不可达区域。

---

## 1. 模块模型

### 1.1 CourseWorldManifest + Modules

一个课程世界由若干**模块**组成；模块是生成、校验、缓存、回滚的最小单元。

```text
world.rank-basin
├─ mod.core                 # 世界身份、worldScale、导航、全局样式、跨章节连接
├─ mod.la.rank              # 《秩域》既有 7 区域内容（基线，只读为主）
├─ mod.la.eigen             # 新章节「特征值与特征向量」
├─ mod.link.rank-eigen      # 秩域 ↔ 谱域 的桥/门禁/共享路径
└─ mod.shared.assets        # 共享资产引用与缺失请求
```

| 模块类型 | 拥有什么 | 典型变更 |
|---|---|---|
| `core` | `worldId`、`worldScale`、`navigation`、全局 spawn、样式、世界级 flags | 扩边界、改导航、加全局规则 |
| `chapter` | 某章的 regions / buildings / interiors / npcs / quests / activities / interactables / assessments / learningMappings | 新章节、章节修订 |
| `link` | 连接两个章节区域的 paths / portals / gates / 共享地标 | 新增章节时加桥、加门 |
| `shared` | 跨模块复用的资产引用、材质、音频、缺失请求 | 资产替换、补请求 |

### 1.2 对象归属规则

- 每个对象**恰好属于一个模块**；不得两个模块同时拥有同一 `objectId`。
- 共享路径/传送门归属 `link` 模块，不归属任一章节。
- 修改对象只能由拥有它的模块执行；跨模块修改必须新建 `link` 模块，不能直接改别人的对象。
- `revision` 字段（来自 `schema-common.json`）记录 `introducedIn`、`updatedIn`、`deprecatedIn`、`replacedBy`。

### 1.3 模块哈希

```text
moduleHash = sha256(
  canonicalJson(module.objects)
  + canonicalJson(module.dependencies)
  + module.schemaVersion
)
```

`canonicalJson` 规则：键排序、数组按 ID 排序、去掉空白、数字统一格式。模块哈希不变 → 该模块不重生成、不重校验（除非全局规则变化）。

### 1.4 《秩域》基线如何登记

现有 `WorldSpec-矩阵的秩.json`（sha256 `2da170f8f685be7c8afc6a29332b96627f95a159f381140b498d306dea092094`）原样登记为：

> 基线登记时 `contentHash` 暂用源文件哈希；模块拆分完成后按 `canonicalJson(module.objects)` 重算，源文件哈希保留为 `sourceHash`，两者不混用。

```json
{
  "moduleId": "mod.la.rank",
  "chapterId": "chap.la.rank",
  "kind": "chapter",
  "contentHash": "sha256:2da170f8...",
  "dependencies": ["mod.core"],
  "objectCounts": {
    "regions": 7, "buildings": 5, "interiors": 3, "npcs": 6,
    "quests": 7, "activities": 9, "interactables": 23,
    "portals": 6, "assetReferences": 54
  }
}
```

**不改写**：不重排坐标、不改任务、不改 NPC、不换资产。后续补丁只能追加/修改明确列出的字段，并记录 `updatedIn`。

---

## 2. WorldPatch Schema

```ts
interface WorldPatch {
  patchVersion: "1.0";
  patchId: string;                    // patch.la.eigen.001
  worldId: string;                    // world.rank-basin
  kind: "add-chapter" | "add-region" | "modify-region" | "remove-content" | "rebalance" | "fix";
  base: {
    worldVersion: string;             // 1.0.0
    worldSpecHash: string;            // sha256:...
    moduleHashes: Record<string, string>;
  };
  target: {
    worldVersion: string;             // 1.1.0
    saveRevision: number;             // 4
  };
  source: {
    chapterId: string;
    learningDesignHash: string;
    gameDesignHash: string;
    worldPlanHash: string;
  };
  ops: PatchOp[];
  dependencies: string[];             // 必须先应用的 patchId
  affectedModules: string[];          // mod.core / mod.la.eigen / ...
  saveMigration?: SaveMigration;
  rollback: {
    strategy: "inverse-patch" | "snapshot";
    snapshotRef?: string;             // snap.world.rank-basin.1.0.0
  };
  validation: {
    requiredChecks: string[];         // ["V0","V1","V2","V3","V4","V5","V6","V7"]
    reportRef?: string;
    status: "pending" | "pass" | "fail";
  };
  provenance: {
    createdAt: string;
    generatedBy: string;              // agent.world-architect
    model?: string;
    promptVersion?: string;
  };
}

type PatchOp =
  | { op: "add"; objectType: ObjectType; objectId: string; moduleId: string; value: unknown }
  | { op: "modify"; objectType: ObjectType; objectId: string; moduleId: string;
      path: string; value: unknown; expectedHash?: string }
  | { op: "remove"; objectType: ObjectType; objectId: string; moduleId: string;
      mode: "tombstone" }
  | { op: "move"; objectType: ObjectType; objectId: string; moduleId: string;
      path: string; value: unknown }   // 只允许位置/朝向
  | { op: "replace-asset"; objectType: ObjectType; objectId: string;
      fromAssetId: string; toAssetId: string }   // 仅限带 assetRef 的实体
  | { op: "retune"; objectType: ObjectType; objectId: string; moduleId: string;
      parameters: Record<string, number | string> };

type ObjectType =
  | "region" | "path" | "building" | "interior" | "landmark"
  | "npc" | "quest" | "activity" | "interactable" | "portal"
  | "spawn-point" | "asset-ref" | "learning-mapping" | "assessment"
  | "world-scale" | "navigation" | "terrain" | "flag";
```

### 2.1 必填字段说明

| 字段 | 作用 | 校验 |
|---|---|---|
| `patchId` | 全局唯一、不可复用 | 已应用集合去重 |
| `base` | 防止把补丁打到错误版本 | 与当前 `worldVersion` + `worldSpecHash` + 模块哈希逐项匹配 |
| `target` | 目标版本与存档版本 | semver 递增；saveRevision 只增不减 |
| `source` | 追溯到 LD/GD/WorldPlan | 哈希必须存在 |
| `ops` | 新增/修改/删除/移动/换资产/调参 | 每个 op 的对象类型、ID、模块合法 |
| `dependencies` | 补丁 DAG | 拓扑排序；缺依赖拒绝 |
| `affectedModules` | 缓存与重生成范围 | 必须覆盖所有 op 的 moduleId |
| `saveMigration` | 旧存档升级 | dry-run 必须通过 |
| `rollback` | 回滚方案 | 必须有快照或可逆 op |
| `validation` | 验证状态 | `pass` 才能 apply |

---

## 3. 操作语义

| 操作 | 允许对象 | 约束 | 验证 |
|---|---|---|---|
| `add` | 所有类型 | ID 不存在；必须连通；必须归属一个模块 | 引用、连通、覆盖 |
| `modify` | 所有类型 | JSON Pointer 路径；`expectedHash` 匹配；不能改已完成任务的成功条件 | 局部 diff + 全局重验 |
| `remove` | 装饰、可选内容 | 只能 tombstone；被引用对象必须先 `replacedBy` | 无悬空引用 |
| `move` | region/path/npc/interactable | 只改位置/多边形/路径点；不换 ID | 可达性、重叠 |
| `replace-asset` | entity | 新资产尺寸兼容、许可可分发 | 资产层 |
| `retune` | 参数化对象 | 只改数值/枚举，不改结构 | 数值范围、预算 |

### 3.1 绝对禁止

- 修改 `coordinateSystem`（引擎坐标系）。
- 删除已完成的 `quest.*`、已评估的 `assessment.*`、已映射的 `kp.*`。
- 修改已完成任务的 `successCriteria`、`gate`、`passThreshold`。
- 复用已 deprecated 的 ID。
- 把 `region` 的多边形改成与相邻区域重叠且无垂直分隔。
- 在 `remove` 时不提供 `replacedBy`，导致任务/传送门悬空。

### 3.2 `modify` 的路径语法

使用 JSON Pointer（RFC 6901）：

```json
{"op":"modify","objectType":"world-scale","objectId":"world.rank-basin.worldScale",
 "moduleId":"mod.core","path":"/bounds/x/1","value":84,"expectedHash":"sha256:..."}
```

数组追加用 `/-`：

```json
{"op":"modify","objectType":"region","objectId":"region.observatory-terrace",
 "moduleId":"mod.la.rank","path":"/connections/-",
 "value":{"to":"region.spectral-tower","via":"path.spectral-bridge","type":"walk"},
 "expectedHash":"sha256:..."}
```

> 对既有对象的修改必须带 `expectedHash`；不匹配说明基线已变，拒绝应用，不做「猜着合并」。

---

## 4. 版本与依赖

### 4.1 版本规则

| 变更 | `worldVersion` | `saveRevision` | 例子 |
|---|---|---|---|
| 新增章节 | minor +1 | 通常 +1 | 1.0.0 → 1.1.0 |
| 新增区域/任务 | minor +1 | 通常不变 | 1.1.0 → 1.2.0 |
| 修改布局/换资产/修 bug | patch +1 | 不变 | 1.1.0 → 1.1.1 |
| 改坐标系/删模块/破坏性迁移 | major +1 | +1 | 1.1.0 → 2.0.0 |

- `worldVersion` 单调递增；每个编译出的 Bundle 记录完整模块哈希清单。
- `saveRevision` 只增不减；每次 +1 必须有迁移函数与 dry-run 样本。
- `worldStateSchemaVersion` 是存档合同版本，受 `schema-common.json` 约束（`world-state/1.0` 或 `world-state/2.0`）；`saveRevision` 是同一合同内的迁移序号，两者分开演进。
- `revision`（整数）用于实体级 `introducedIn/updatedIn/deprecatedIn`，不替代世界版本。

### 4.2 补丁 DAG

```text
patch.la.rank.000 (基线登记)
        │
patch.la.eigen.001 (新章节)
        │
patch.la.eigen.002 (修一处导航)
```

- `dependencies` 必须形成 DAG；环直接拒绝。
- 应用前按拓扑排序检查所有依赖已应用。
- `base` 不匹配时：先尝试 `rebase`（仅当变更文件不重叠）；否则拒绝并提示重新生成。

### 4.3 原子应用

```text
BEGIN
  1. 校验 base 哈希
  2. 校验依赖
  3. 对每个 op 做 dry-run（内存副本）
  4. 运行八层验证
  5. 运行存档迁移 dry-run
  6. 写快照
  7. 写模块/Manifest/Bundle
  8. 切换 Bundle 指针
COMMIT
```

任何一步失败 → 回滚内存副本 → 不写任何文件。禁止「部分应用」。

---

## 5. 六种场景的调用流程

### 5.1 首次世界生成

| 项 | 内容 |
|---|---|
| 触发 | 新课程、第一章，`mode=first-world` |
| 输入 | 课程、章节、教材、受众、时长 |
| 步骤 | S0 建 CWM → A → G1 → B → G2 → S3 Grammar → C → G3 → 布局 → 绑定 → D → 汇编 → G4 → 编译 → G6 |
| LLM | A 1 次、B 1 次、C 1 次、主题 0–1 次小模型 |
| 输出 | `WorldSpec 1.0.0` + RuntimeBundle；无 Patch |
| 验证 | G0–G4、G6 全量 |
| 失败 | 按阶段修复；预算 80k；超限人工 |

### 5.2 新章节生成

| 项 | 内容 |
|---|---|
| 触发 | 同课程、下一章，`mode=extend-world` |
| 输入 | CWM、模块索引、新章教材 |
| 步骤 | 1) 加载 CWM 与基线哈希；2) A 生成新章 LD；3) B 生成新章 GD；4) S3 复用 Grammar/Biome（除非内容强冲突）；5) C 只规划**新增区域**与连接；6) 布局求解新增区域；7) S6 绑定新任务/NPC；8) D 只匹配新增资产；9) 生成 `add-chapter` Patch；10) G5 验证；11) 原子应用；12) 编译 1.1.0；13) 冒烟 |
| LLM | A 1、B 1、C 1（只给新章上下文 + 现有区域边界） |
| 输出 | `WorldPatch` + `WorldSpec 1.1.0` |
| 验证 | G5：Patch 专项 + 全量 G4 |
| 失败 | 新章独立失败；旧章不受影响；补丁不应用 |

### 5.3 新区域扩展

| 项 | 内容 |
|---|---|
| 触发 | 同章节增加探索区/支线，`mode=add-region` |
| 输入 | 现有 LD/GD、区域 brief、可用边界 |
| 步骤 | 1) 复用 LD/GD（0 次 A/B）；2) C 只输出 `RegionBrief`（1 个区域 + 连接）；3) 求解器放置；4) D 匹配增量资产；5) 生成 `add-region` Patch；6) 验证；7) 应用 |
| LLM | C 1 次（或 0 次，若用参数化模板） |
| 输出 | `WorldPatch` + `worldVersion` minor +1（如 1.1.0 → 1.2.0）；`saveRevision` 通常不变 |
| 验证 | 空间、资产、任务引用；不重验旧章教学 |
| 失败 | 丢弃区域 brief；旧世界不变 |

### 5.4 修改已有区域

| 项 | 内容 |
|---|---|
| 触发 | 导航修复、主题调整、补一个交互物，`mode=modify-region` |
| 输入 | 区域 ID、修改意图、基线哈希 |
| 步骤 | 1) 加载该区域与相邻路径；2) 若为参数化修改（挪 NPC、换资产、调宽度）→ 0 次 LLM，直接生成 `modify`/`move`/`retune` op；3) 若为语义重规划 → C 只重写该区域（1 次）；4) 局部求解；5) 重新验证该区域 + 全局可达性；6) 生成 Patch；7) 应用 |
| LLM | 0–1 次 |
| 输出 | `WorldPatch` |
| 验证 | 旧任务/进度不受影响；已完成任务的 gate 不得变难 |
| 失败 | 回滚到修改前快照 |

### 5.5 NPC 对话

| 项 | 内容 |
|---|---|
| 触发 | 运行时玩家与 NPC 交互 |
| 输入 | `npcId`、`kpId`、`intent`、`hintLevel`、玩家进度、最近证据 |
| 步骤 | 1) 查 L4 对白缓存；2) 命中 → 槽位填充 → 返回；3) 未命中 → 检索 NPC 人格 + KP 事实 + 误解 + 当前任务；4) 模板生成；5) 可选小模型润色（≤1.2k token）；6) 写缓存 |
| LLM | 0–1 次小模型（默认 0） |
| 输出 | 对白文本 + 可选分支 |
| 验证 | 不泄露答案；不超纲；不违反人格；安全过滤 |
| 失败 | 回退到通用提示（L1）；不阻塞对话 |

### 5.6 重新进入已有世界

| 项 | 内容 |
|---|---|
| 触发 | 玩家再次打开课程世界 |
| 输入 | `worldId`、存档、当前 Bundle 版本 |
| 步骤 | 1) 加载 CWM；2) 校验 Bundle 哈希；3) 若存档版本落后 → 运行迁移；4) 若世界版本落后且存在已批准补丁 → 应用；5) 恢复玩家位置/任务/学习进度；6) 加载当前区域 |
| LLM | 0 |
| 输出 | 可玩世界 |
| 验证 | 存档迁移、位置可达、任务状态一致 |
| 失败 | 保留旧 Bundle；提示玩家；不回滚存档 |

### 5.7 场景对比

| 场景 | LLM 调用 | Token | 输出 | 旧内容重生成 | 存档迁移 |
|---|---:|---:|---|---|---|
| 首次 | 4–5 | 55–75k | 全量 Spec | 是（全量） | 新建 |
| 新章节 | 3–4 | 40–55k | Patch | 否 | 通常 +1 |
| 新区域 | 0–1 | 12–18k | Patch | 否 | 通常不变 |
| 修改区域 | 0–1 | 3–8k | Patch | 否（仅该区域） | 通常不变 |
| NPC 对话 | 0–1 小 | 0.4–1.2k | 文本 | 否 | 无 |
| 重新进入 | 0 | 0 | 加载 | 否 | 必要时 |

---

## 6. 存档与进度保护

### 6.1 存档结构

```json
{
  "worldStateSchemaVersion": "world-state/2.0",
  "worldId": "world.rank-basin",
  "worldVersion": "1.0.0",
  "saveRevision": 3,
  "player": {
    "regionId": "region.observatory-terrace",
    "position": [23, 0.3, 6],
    "navAnchorId": "anchor.observatory.west"
  },
  "quests": {
    "quest.00.dock-briefing": "completed",
    "quest.01.pivot-record": "completed",
    "quest.04.invertibility": "active"
  },
  "learning": {
    "kp.rank-definition": {"mastery": 0.8, "attempts": 2},
    "kp.rank-invertibility": {"mastery": 0.6, "attempts": 3}
  },
  "inventory": ["item.inspector-badge"],
  "flags": {"quest.04.evidence": 2}
}
```

### 6.2 迁移步骤

```ts
interface SaveMigration {
  fromRevision: number;     // 3
  toRevision: number;       // 4
  steps: Array<{
    id: string;
    kind: "rename" | "remap-position" | "remap-id" | "default" | "drop";
    from?: string;
    to?: string;
    rule?: string;
  }>;
  dryRunRequired: true;
}
```

例：`3 → 4`：

1. `default`：`unlockedRegions += region.spectral-tower`（仅当 `quest.04.invertibility` 已完成）。
2. `default`：`quests["quest.06.spectral-gate"] = "available"`（仅当 `quest.04` 已完成）。
3. `remap-position`：若玩家在 `region.observatory-terrace`，位置不变；若在新区域边界，吸附到 `anchor.spectral.west`。
4. `default`：`saveRevision = 4`。

### 6.3 玩家位置重映射

| 情况 | 处理 |
|---|---|
| 区域未变 | 原位置 + 原朝向 |
| 区域多边形微调 | 找最近的 `navAnchorId`；没有则最近可行走点 |
| 区域被重命名（不推荐） | 通过 `replacedBy` 映射；保留原位置偏移 |
| 区域被删除（仅可选区域） | 传送到 hub，保留任务状态 |
| 玩家在室内 | 室内 ID 稳定则不动；室内重建则回入口 |

### 6.4 进度防火墙（硬规则）

1. 已 `completed` 的任务不得回退为 `active` 或 `locked`。
2. 已获得的证据、徽章、奖励不得删除。
3. 已掌握的知识点 `mastery` 不得因补丁清零；新内容只能追加。
4. 新增门禁必须遵守 `open-if-prerequisite-met`：老玩家满足前置时自动打开。
5. 补丁不得修改已完成任务的 `successCriteria`、`gate`、`passThreshold`。
6. 补丁不得把玩家当前所在区域改为不可达；若必须改，先迁移到最近安全锚点。

违反任一条 → `G5` fatal，补丁拒绝应用。

---

## 7. 回滚

### 7.1 快照

应用前必须写快照：

```text
snapshots/world.rank-basin/1.0.0/
├─ manifest.json
├─ modules/*.json
├─ runtime/world-spec.json
└─ runtime/asset-manifest.json
```

快照是不可变副本；补丁日志只追加。

### 7.2 逆补丁

| 操作 | 逆操作 |
|---|---|
| `add` | `remove`（tombstone） |
| `modify` | 用 `oldValue` 写回；需保存原值 |
| `remove` | 从快照恢复 |
| `move` | 写回原位置 |
| `replace-asset` | 换回原 assetId |
| `retune` | 写回原参数 |

### 7.3 蓝绿切换

- 每次编译生成新 Bundle 目录；运行时只切换指针。
- 冒烟失败 → 指针指回上一 Bundle；不删新 Bundle，便于排查。
- 回滚目标：< 60 秒；回滚后必须重跑 G6 冒烟。

### 7.4 回滚触发

- G5/G6 fatal；
- 存档迁移 dry-run 失败；
- 玩家位置不可达；
- 运行时崩溃/关键任务不可完成；
- 人工否决。

---

## 8. 并发与幂等

- **世界锁**：同一 `worldId` 同时只允许一个写补丁；读请求可并发。
- **乐观并发**：`base.worldVersion` 必须等于当前版本；不等则拒绝，提示先 rebase。
- **补丁幂等**：`appliedPatches` 集合；同一 `patchId` 重复 apply 返回 `already-applied`，不重复写。
- **生成幂等**：`idempotencyKey` 相同直接返回已有 Patch。
- **失败重试**：同一 Patch 重试不改变 `patchId`；只允许修复后生成 `patchId.1` 的新版本，旧版本标 `superseded`。

---

## 9. 示例：线性代数新章节补丁

### 9.1 基线

```json
{
  "worldId": "world.rank-basin",
  "worldVersion": "1.0.0",
  "worldSpecHash": "sha256:2da170f8f685be7c8afc6a29332b96627f95a159f381140b498d306dea092094",
  "modules": {
    "mod.core": "sha256:...",
    "mod.la.rank": "sha256:2da170f8..."
  }
}
```

### 9.2 新章

- `chapterId`: `chap.la.eigen`
- 5 个 KP：特征值定义、特征多项式、特征空间、对角化、应用。
- 新增 2 个区域、1 个建筑、1 个室内、1 个 NPC、3 个任务、4 个活动、7 个交互物、3 个评估、2 个传送门、6 条资产引用、2 条缺失请求。

### 9.3 Patch 摘要

```json
{
  "patchVersion": "1.0",
  "patchId": "patch.la.eigen.001",
  "worldId": "world.rank-basin",
  "kind": "add-chapter",
  "base": {
    "worldVersion": "1.0.0",
    "worldSpecHash": "sha256:2da170f8...",
    "moduleHashes": {"mod.core": "sha256:...", "mod.la.rank": "sha256:2da170f8..."}
  },
  "target": {"worldVersion": "1.1.0", "saveRevision": 4},
  "source": {
    "chapterId": "chap.la.eigen",
    "learningDesignHash": "sha256:...",
    "gameDesignHash": "sha256:...",
    "worldPlanHash": "sha256:..."
  },
  "ops": [
    {
      "op": "modify", "objectType": "world-scale", "objectId": "world.rank-basin.worldScale",
      "moduleId": "mod.core", "path": "/bounds/x/1", "value": 84, "expectedHash": "sha256:..."
    },
    {
      "op": "modify", "objectType": "region", "objectId": "region.observatory-terrace",
      "moduleId": "mod.la.rank", "path": "/connections/-",
      "value": {"to": "region.spectral-tower", "via": "path.spectral-bridge", "type": "walk"},
      "expectedHash": "sha256:..."
    },
    {
      "op": "add", "objectType": "region", "objectId": "region.spectral-tower",
      "moduleId": "mod.la.eigen", "value": {
        "name": "谱塔", "type": "teaching",
        "bounds": {"x": [58, 82], "z": [-8, 20], "y": [0, 10]},
        "teachingPurpose": "特征值与特征向量：找到被矩阵只拉伸不转向的方向。",
        "buildings": ["building.spectral-observatory"],
        "npcs": ["npc.pu"],
        "quests": ["quest.06.spectral-gate", "quest.07.diagonalization"],
        "connections": [{"to": "region.observatory-terrace", "via": "path.spectral-bridge", "type": "walk"}, {"to": "region.eigen-garden", "via": "path.eigen-garden", "type": "walk"}, {"to": "interior.spectral-chamber", "via": "portal.spectral-entry", "type": "portal"}]
      }
    },
    {
      "op": "add", "objectType": "region", "objectId": "region.eigen-garden",
      "moduleId": "mod.la.eigen", "value": {
        "name": "特征花园", "type": "exploration",
        "bounds": {"x": [58, 82], "z": [24, 42], "y": [0, 6]},
        "teachingPurpose": "特征空间与对角化的可视化：同一特征值的向量构成子空间。",
        "quests": ["quest.side.eigen-basis"],
        "connections": [{"to": "region.spectral-tower", "via": "path.eigen-garden", "type": "walk"}]
      }
    },
    {
      "op": "add", "objectType": "path", "objectId": "path.spectral-bridge",
      "moduleId": "mod.link.rank-eigen", "value": {
        "kind": "secondary", "width": 5,
        "points": [[50, 6], [54, 6], [58, 6]],
        "from": "region.observatory-terrace", "to": "region.spectral-tower"
      }
    },
    {
      "op": "add", "objectType": "path", "objectId": "path.eigen-garden",
      "moduleId": "mod.la.eigen", "value": {
        "kind": "secondary", "width": 4,
        "points": [[70, 20], [70, 24]],
        "from": "region.spectral-tower", "to": "region.eigen-garden"
      }
    },
    {
      "op": "add", "objectType": "npc", "objectId": "npc.pu",
      "moduleId": "mod.la.eigen", "value": {
        "name": "谱", "role": "specialist", "archetype": "researcher",
        "location": {"scene": "region.spectral-tower", "position": [62, 0, 6]},
        "knowledgePoints": ["kp.eigen-definition", "kp.eigenspace"]
      }
    }
  ],
  "dependencies": ["patch.la.rank.000"],
  "affectedModules": ["mod.core", "mod.la.rank", "mod.la.eigen", "mod.link.rank-eigen"],
  "saveMigration": {
    "fromRevision": 3, "toRevision": 4,
    "steps": [
      {"id": "unlock-spectral", "kind": "default", "from": "unlockedRegions", "rule": "add region.spectral-tower if quest.04.invertibility completed"},
      {"id": "open-gate", "kind": "default", "from": "quests", "rule": "quest.06.spectral-gate = available if quest.04 completed"},
      {"id": "keep-position", "kind": "remap-position", "rule": "keep exact position if region unchanged"}
    ],
    "dryRunRequired": true
  },
  "rollback": {"strategy": "inverse-patch", "snapshotRef": "snap.world.rank-basin.1.0.0"},
  "validation": {"requiredChecks": ["V0", "V1", "V2", "V3", "V4", "V5", "V6", "V7"], "status": "pending"}
}
```

> 上面是**关键 op 节选**；building / interior / portal / quest / activity / assessment / asset 的完整 op 列表按 §2 的 `WorldPatch` 契约补齐，计数见 §9.2。

### 9.4 这个补丁改了什么、没改什么

| 对象 | 改动 | 说明 |
|---|---|---|
| `worldScale.bounds.x[1]` | 56 → 84 | 向东扩 28 m；旧区域坐标不变 |
| `region.observatory-terrace.connections` | 追加 1 条 | 唯一既有对象改动；不改边界、任务、建筑 |
| 新增 `region.spectral-tower` / `region.eigen-garden` | 新增 | 谱塔、特征花园 |
| 新增 `building.spectral-observatory` / `interior.spectral-chamber` | 新增 | 室内用现有 Scene Design 局部布局 |
| 新增 `path.spectral-bridge` / `path.eigen-garden` | 新增 | 观测台→谱塔、谱塔→特征花园 |
| 新增 `npc.pu` | 新增 | 谱，特征值专家 |
| 新增任务/活动/交互/评估/传送门 | 新增 | 只挂在新区域 |
| 旧 7 区域 / 6 NPC / 7 任务 / 9 活动 / 23 交互物 | **未改** | 哈希保持不变（除观测台 connections 元数据） |

> `worldScale.size` 与 `playableAreaSqM` 由 `bounds` 派生，编译器在应用补丁后重算，不作为独立 op；`terrain` 与 `navigation` 的包围盒同理。  
> `interior.spectral-chamber` 的 `scenePath` 是规划占位；本架构不生成 `.tscn`，冒烟时用现有室内场景或列入缺失清单。

---

## 10. 限制

- 不支持跨课程补丁（`world.rank-basin` 不能打到 `world.force-field`）。
- 不支持热改 `coordinateSystem`、`units`、`upAxis`。
- 不删除已完成内容；只允许 tombstone 可选装饰。
- 不修改 `godot-client` 代码；补丁只改数据。
- 不把「章节」做成新世界；同一课程永远只有一个 `worldId`。
