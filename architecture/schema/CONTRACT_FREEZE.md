# 合同冻结（阶段 B）

- 冻结时间：2026-12-06 10:44（Asia/Shanghai）
- 合同集版本：`world-contract/1.0.0`
- 权威目录：`architecture/schema/`
- 机器可读清单：`architecture/schema/contract-manifest.json`
- 冻结依据：`integration/PHASE_A_INTERFACE_AUDIT.md` 实测基线

本文件是阶段 B 的产出：只冻结接口，不改任何世界内容。所有模块的代码适配必须以本文件 + `contract-manifest.json` 为准。

---

## 1. 冻结决策（唯一权威）

| 编号 | 决策 | 理由 | 落地方式 |
|---|---|---|---|
| D1 | `architecture/schema/` 是唯一合同权威 | Persistence 与 Schema 各有一套 WorldState，必须选一个 | `contract-manifest.json` 列出全部权威条目 |
| D2 | `world-spec/1.0` 只读兼容，新生成一律 `world-spec/2.0` | 保住《秩域》地图字节不变 | v1 文件不修改；编译器补 `revision: 0` 并输出 2.0 视图 |
| D3 | 新增 `RuntimeWorldBundle`，是编译器唯一输出、Runtime 唯一输入 | 原来 Runtime 直接读 `world-spec.json`，无版本、无资产裁剪、无场景映射 | `runtime-world-bundle-schema.json` |
| D4 | bundle 是不可变快照；`WorldPatch` 只在编译期应用 | Runtime 不应有补丁合并逻辑，避免存档与地图错位 | 编译器 `apply-patch` → 重新编译 bundle，`worldRevision + 1` |
| D5 | `WorldState` 以 `world-state-schema.json` 为唯一权威 | Persistence 的 state 字段与其不兼容 | Persistence 的 schema 降为存储投影（见 §4） |
| D6 | `LearningProgress` 唯一权威为 `world-state-schema.json#/$defs/LearningProgress` | 两份定义字段完全不同 | Persistence 的 `learning-progress-schema.json` 通过 `projection` 承载扩展账本字段 |
| D7 | `AssetReference` 只登记 `assetId`、用途与摆放规则 | 文件路径不能写进 WorldSpec | 路径由 `RuntimeAssetManifest.assets[].slug` 拥有 |
| D8 | 资产双字段：`id`（点号 assetId）+ `slug`（连字符文件名） | 索引 138 条用点号、磁盘用连字符，二义性导致 84 件资产不可加载 | 导出器统一生成，Runtime 只认 `slug` |
| D9 | 运行时 manifest 由导出器从 `asset-index.json` 裁剪生成 | manifest 只有 54 条，索引 138 条，手工同步必然漂移 | `export_runtime_manifest.py`，禁止手改 manifest |
| D10 | `userId` 默认 `local-user`；`courseId ↔ worldId` 1:1；`saveId` 属于 (worldId,userId) | 存档隔离与迁移需要稳定身份 | Persistence 存储路径 `saves/<worldId>/<saveId>.json` |
| D11 | LLM 只产出语义 JSON（LD/GD/World brief），坐标/布局/资产/编译全部程序化 | 用户明确禁止 LLM 生成 GDScript；也避免 token 爆炸 | 生成器分两段：语义段可调 LLM，其余确定性 |
| D12 | Runtime 采用双模：`legacy`（rank-basin 原路线）与 `generic`（数据驱动） | 不重写已完成的《秩域》，又能承载新课程 | bundle 的 `extensions.runtime.mode` 决定；旧世界必须仍走原代码路径 |

---

## 2. WorldSpec 版本与字段映射

### 2.1 版本判定

- 读 `schemaVersion`：
  - `world-spec/1.0` → 只读兼容。缺少 `courseId/chapterId/revision/chapters/expansion` 时由编译器补默认值，**不写回源文件**。
  - `world-spec/2.0` → 唯一可写版本，必须满足 `world-spec-schema.json` 的 v2 条件必填。

### 2.2 v1 → 2.0 的编译期补齐规则

| v2 字段 | v1 缺失时的补齐值 |
|---|---|
| `revision` | `0` |
| `schemaVersion` | 保持 `world-spec/1.0` 写在快照里；bundle 另行记录 `schemaVersion`。视图升级时才改 `2.0` |
| `courseId` | `course.rank-basin`（由编译器映射表提供） |
| `chapterId` | `chap.rank-basin.base` |
| `chapters` | `[{chapterId, title, status:"released", isBase:true, order:0}]` |
| `expansion` | `{mode:"single-file", baseRevision:0, patchIds:[]}` |
| `compatibility` | `{minRuntimeSchema:"world-spec/1.0"}` |
| `dialogues` | `[]`（v1 的对话写在 HUD 硬编码里，legacy 模式继续用） |

> 该补齐只发生在 bundle 内的 `worldSpec` 快照中，源文件 `WorldDesign-矩阵的秩/WorldSpec-矩阵的秩.json` 保持 SHA256 不变。

### 2.3 实体 ID 与引用规则（冻结）

- 实体 ID 一律两段以上、小写、点号或连字符：`region.arrival-dock`、`npc.alan`。
- 跨引用必须闭合（验证器强制）：
  - `quests[].giverNpcId → npcs[].npcId`
  - `quests[].objectiveIds[] → quests[].objectives[].objectiveId`
  - `activities[].regionId → regions[] | interiors[]`
  - `activities[].interactableId → interactables[]`
  - `portals[].fromScene/toScene → sceneKeys`
  - `portals[].targetSpawnId → spawnPoints`
  - `spawnPoints[*].position ∈ bounds(scene)`
  - `assetReferences[].assetId → bundle.assetManifest.assets[].id`
  - `npcs[].interactionRules.dialogueId → dialogues[].dialogueId`

---

## 3. RuntimeWorldBundle（新增权威合同）

字段见 `runtime-world-bundle-schema.json`。Runtime 必须按以下顺序启动：

1. 读 `bundle.json`（路径 `res://data/bundle.json`；Web 构建由发布脚本写入）。
2. 取 `entryScene.sceneKey` 与 `entryScene.spawnId`。
3. 用 `assetManifest.assets[]` 建 `assetId → slug` 索引。
4. 读 `worldSpec` 构建世界；`extensions.runtime.mode` 为 `legacy` 时走原《秩域》代码路径。
5. `specHash` 与本地计算值不一致时报 warning，但不阻断（便于热更新调试）。

约束：

- Runtime **不得**再读 `world-spec.json`（legacy 兼容期可由 loader 从 bundle 回填，但只有一个读取入口）。
- Runtime **不得**硬编码实体计数基线。
- Runtime **不得**写 bundle。

---

## 4. WorldState 与 LearningProgress

### 4.1 权威

`world-state-schema.json` 顶层即 `WorldState`：`schemaVersion/worldId/worldVersion/worldRevision/stateVersion/saveId/createdAt/updatedAt/player/quests/regions/activities/assessments/evidence/flags/learning/appliedPatches`。

### 4.2 Persistence 投影映射（冻结）

Persistence 的 `world-state-schema.json` 只允许作为**存储投影**，字段映射如下（不得反向定义）：

| 主合同（Schema） | 存储投影（Persistence） | 说明 |
|---|---|---|
| `worldId` | `world.worldId` | 投影可加 `identity`，但 `worldId` 必须一致 |
| `worldRevision` | `revision` | 同名语义 |
| `saveId` | `identity.saveId` 或顶层 `saveId` | 二选一，落库时写回主合同 |
| `player.scene/position/inventory/badges/playtimeSeconds` | `player.*` | 直接映射 |
| `quests{}` | `quests{}` | 投影可加 `updatedAt`，读取时丢弃 |
| `regions{}` | `chapters{}` 之外单列 `regions{}` | 不得改名成 chapters 造成语义漂移 |
| `activities{}` / `assessments{}` | 同名 | |
| `evidence{}` | `evidenceRefs[]` + 可选 blob | 证据载荷可外置存储 |
| `learning` | `learningLinks` + `learning-progress-schema.json` | 见 §4.3 |
| `appliedPatches[]` | 顶层 `appliedPatches[]` | |

投影可以多字段（`checksum`、`contract`、`stats`、`worldEvents`），**不得少掉主合同 required 字段**。

### 4.3 LearningProgress 单一来源

- 主合同：`world-state-schema.json#/$defs/LearningProgress`（`objectives[]` + `knowledgePoints{}` + `summary`）。
- 扩展账本（Persistence 的 `learning-progress-schema.json`）只承载**投影扩展**：`masteryModel`、`attempts[]`、`errors[]`、`hints[]`、`experiments[]`、`reviews[]`、`time`、`worldLinks`。
- 关联键：`worldId + objectiveId + knowledgePointId + learningEventId`。
- 禁止在 Persistence 里重新定义 `objectives` 或 `summary` 的语义。

---

## 5. 资产解析链（冻结）

```
WorldSpec.assetReferences[].assetId
  → bundle.assetManifest.assets[] (id, slug, dimensions, runtime.yawDeg)
  → res://assets/models/<slug>.glb
```

- `asset-index.json` 是语义与源文件权威；`asset-database-schema.json` 定义其记录。
- `RuntimeAssetManifest` 是**派生产物**：由 `export_runtime_manifest.py` 按世界 assetId 集合裁剪并复制 GLB。
- 缺失资产必须进 `WorldSpec.missingAssets[]`，禁止伪造 assetId。
- 84 件未入 manifest 的资产：需要时由导出器补入，不再手工维护 54 条基线。

---

## 6. 修订与补丁

- `WorldPatch.baseRevision` 必须等于当前快照 `revision`；`targetRevision = baseRevision + 1`。
- 单次编译只允许应用一条补丁链；失败必须整链回滚（先写临时目录，校验通过后原子替换）。
- 新章节 = 一条 patch（新增 `chapters[]` 条目 + 新增区域/任务/活动 + `unlock`）。
- 应用补丁**不得**触碰 `WorldState`；玩家位置、已完成任务由存档保持，`QuestRuntime` 只按新快照校验已有状态是否仍合法。

---

## 7. 运行时模式（双模，最小风险）

| 模式 | 判定 | 使用代码路径 |
|---|---|---|
| `legacy` | `worldId == world.rank-basin` 或 `extensions.runtime.mode == "legacy"` | 现有 `WorldManager`/`InteriorBuilder`/`QuestManager`/`HUD` 硬编码路径，**不删除** |
| `generic` | 其他 | 新增数据驱动装配：区域/建筑/室内/交互物/NPC/任务/活动全部读 spec |

两模式共享：`WorldAdapter`（bundle 读取与索引）、`AssetLoader`、`PlayerController`、`SceneRouter`（通用室内）、存档客户端。

---

## 8. 禁止事项（冻结期约束）

1. 不得修改 `WorldDesign-矩阵的秩/WorldSpec-矩阵的秩.json` 字节。
2. 不得删除 Three.js 项目与现有 Godot 可玩路线。
3. 不得让 LLM 输出 GDScript / Three.js 代码。
4. 不得在没有 `WorldPatch` 的情况下改已发布世界的实体 ID。
5. 不得让两个模块同时改同一个文件；共享接口与根配置由集成负责人统一修改。
6. 不得用模拟数据伪造端到端测试结论。

---

## 9. 变更说明（相对阶段 A 现状）

| 变更 | 类型 | 影响模块 |
|---|---|---|
| 新增 `RuntimeWorldBundle` 合同 | 新增 | Schema / Generator / Runtime / Asset |
| `WorldSpec` v2 条件必填（`worldTheme/worldPremise/courseId/chapterId/chapters/expansion/revision`） | 收紧 | Schema / Generator |
| Persistence `WorldState`/`LearningProgress` 降为投影 | 降级 | Persistence |
| `AssetReference` 路径归属明确到 runtime manifest | 澄清 | Asset / Runtime / Generator |
| `assetId + slug` 双字段 | 新增 | Asset / Runtime |
| 补丁只编译期应用 | 澄清 | Generator / Runtime |
| Runtime 双模 | 新增 | Runtime |
| `contract-manifest.json` 机器可读权威清单 | 新增 | 全部 |

---

## 10. 供各模块直接使用的接口摘要

- **Generator** 输出：`build/<worldId>/bundle.json`（符合 bundle schema）、`build/<worldId>/world-spec.json`、`build/<worldId>/asset-manifest.json`、`build/<worldId>/report.json`。
- **Asset** 提供：`export_runtime_manifest.py --world-spec <spec> --out <manifest>`；`asset_query.py resolve <assetId>`。
- **Persistence** 提供：`POST /api/saves`、`GET /api/saves/:saveId`、`PUT /api/saves/:saveId`、`GET /api/worlds/:worldId/saves`、`POST /api/saves/:saveId/migrate`，body 为 `WorldState`。
- **Runtime** 消费：`res://data/bundle.json` 单文件；存档走 `SaveClient.gd`（HTTP 到 8787，失败降级 `user://saves/`）。
- **Schema Validator** 提供：`validate-world.mjs --bundle <bundle.json>` 与跨引用语义校验；退出码 0/1/2。

---

## 11. 增量修订 D13–D16（阶段 C 联调后增补，2026-12-06）

阶段 C 五模块并行改造中出现四处"按合同实现即失败"的字段级冲突：既有 138 条资产与六份模板 spec 已在仓库中，若坚持原字面规则必须批量重命名资产或改模板 spec，风险远大于放宽合同。故对合同做**最小放宽**，只加不删，已实测 21/21 用例与 9 个 bundle 全绿。

| 编号 | 修订 | 原规则 | 新规则 | 理由与影响 |
|---|---|---|---|---|
| D13 | `assetId` 允许连字符分段 | `^[a-z][a-z0-9]*(\.[a-z0-9][a-z0-9-]*)*$` | `^[a-z][a-z0-9]*([.-][a-z0-9][a-z0-9-]*)*$` | 61 件既有资产 id 含连字符，重命名会牵动 138 清单与全部 spec；放宽后 `asset_query resolve` 138/138 通过 |
| D14 | `runtime.collision` 允许 `string | object` | 仅 object | `string` 视为预置体积名（`box/sphere/capsule`），object 为显式尺寸 | 模板 spec 用简写；运行时统一归一为 object，不影响物理参数 |
| D15 | `files.glb` 规范为 `models/<slug>.glb` | 任意相对路径 | 强制 `models/<slug>.glb`，`slug` 与 `assets[].slug` 一致 | 导出器曾产出裸文件名导致 84 件资产 404；归一化后 138 个 GLB 零缺失 |
| D16 | 新增 `sourceAssetId` / `aliases` | 无 | 可选字段，用于资产迁移与别名解析 | 61 条补 `sourceAssetId` 保留旧 id 溯源；`aliases` 供模板引用旧名 |

### 11.1 六模板世界纳入同一合同

六份模板（academy / historic / laboratory / nature / nexus / workshop）与物理世界使用**同一套** `runtime-world-bundle/1.0` 与 `world-spec/2.0`，无特例分支：

- 身份：`worldId = world.template.<id>`，`courseId = course.<id>`，`chapterId = chap.<id>.base`。
- 产物：`architecture/world-generation/build/templates/<prefix>/bundle.json` → 发布到 `godot-client/data/templates/bundles/<worldId>.bundle.json` + `index.json`。
- 校验：6/6 PASS，0 error 0 warning；每份 objectives 6、mappings 4、assessments 4、coverage 6。
- 运行：统一由 `worlds.json` 索引，`WorldAdapter` 用同一 bundle 读取路径，`mode=generic`，入口场景 `scenes/template/TemplateWorld.tscn`。

### 11.2 世界索引与"bundle 唯一输入"的落地细则

- `godot-client/data/worlds.json` 是**索引**（世界清单 + bundlePath + mode + revision），不是世界内容；运行时仍只从 bundle 取世界数据。
- `godot-client/data/bundle.json` 固定为 rank-basin（兼容旧启动路径）；其他世界一律 `bundle.<worldId>.json`。
- 发布工具 `publish-world.mjs` **禁止**写 `data/asset-manifest.json`（11:05 事故根因），只写每世界清单与索引。

### 11.3 按世界资产清单命名（现行）

`data/asset-manifest-world.<worldId>.json` 为唯一规范命名；早期 `asset-manifest-world.world.<worldId>.json` 已无代码引用，已归档至 `integration/backups/20261206-legacy-manifest-names/`（见 `integration/KNOWN_ISSUES.md` #6）。
