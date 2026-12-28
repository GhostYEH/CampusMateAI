# 世界版本管理与迁移（Version Migration）

> 文档版本：1.0　|　适用：WorldSpec / WorldState / LearningProgress　|　状态：设计冻结
> 核心约束：WorldSpec 不可变；更新不得覆盖玩家已完成任务、不得重置学习进度、不得随意移动玩家、不得删除仍被存档引用的对象；必须支持旧世界版本迁移与历史版本回滚。

---

## 1. 版本轴

| 版本轴 | 字段 | 示例 | 谁分配 | 变更含义 |
| --- | --- | --- | --- | --- |
| 世界版本 | `worldVersion` | `1.1.0` | 发布流程 | 世界设计内容版本；semver |
| 世界 spec 结构 | `specSchemaVersion` | `world-spec/1.0` | 引擎/合同 | WorldSpec 字段结构；当前沿用现有 `world-spec/1.0` |
| 游戏状态结构 | `stateVersion` | `1.0` | 持久层 | WorldState 文档结构；与内容版本独立 |
| 学习账本结构 | `progressVersion` | `1.0` | 持久层 | LearningProgress 文档结构 |
| 课程内容指纹 | `contentVersion` | `course-4ea24b4b9cf6b52c` | 生成流水线 | 现有 `courseVersion`，只追溯，不做主键 |
| 客户端版本 | `appVersion` | `0.1.0` | 客户端构建 | 运行时能力门禁 |

### 1.1 兼容性规则

| 变更 | `worldVersion` | 自动应用 | 需要迁移 | 客户端最低版本 |
| --- | --- | --- | --- | --- |
| 文案/颜色/资产替换（不改变 ID） | `patch`（x.y.z+1） | 是 | 否 | 不变 |
| 新增章节/区域/任务/NPC/活动 | `minor`（x.y+1.0） | 是（下次 Resume） | 通常否 | 不变 |
| 删除/重命名 ID、地图拓扑变化、状态结构变化 | `major`（x+1.0.0） | 否（人工发布） | 是 | 可能提升 |
| `specSchemaVersion` 变化 | 任意 | 否 | 是 | 必须提升 |
| `stateVersion` 变化 | 任意 | 否 | 是（服务端） | 不变（客户端不迁移） |

> `patch` 不等于 `WorldPatch` 文档；前者是 semver 级别，后者是发布对象。命名上避免混用，文档中写全称。

---

## 2. WorldSpec 生命周期

```text
draft → staged → current → superseded → retired
         │          │
         │          └── 新版本发布后，旧版本仍可按版本号读取
         └── 校验/干跑通过，但未移动 current 指针
```

- **不可变**：`staged` 之后任何字段不可修改；要改只能再发一个新版本。
- **内容寻址**：`specHash = sha256(canonicalJSON(spec))`；同一哈希视为同一版本。
- **指针可移动**：`registry.worlds[worldId].currentVersion` 指向当前版本；移动指针不等于修改快照。
- **旧版本保留**：至少保留所有被存档引用的版本；无引用版本可归档，但 `GetWorldVersion` 仍可返回元数据。

---

## 3. 变更分类

### 3.1 `patch`（修复级）

允许：

- 文案、错别字、颜色、光照、UI 提示；
- 资产替换（`replace.asset`，ID 不变或新旧并存）；
- 不影响状态结构的布局微调；
- 修复任务描述但不改变目标 ID。

禁止：

- 删除/重命名任何 ID；
- 改变区域边界导致玩家位置失效；
- 改变任务完成条件（这会改变学习证据含义）。

### 3.2 `minor`（增量级）

允许：

- 新增章节（`add.chapter`）；
- 新增区域/建筑/室内/NPC/任务/活动/可交互物；
- 在已有区域追加装饰、路径、传送门；
- 新增资产引用。

要求：

- 新 ID 不得与旧 ID 冲突；
- 新区域必须通过至少一个 portal/path 连接到已有地图；
- 不删除旧对象、不改变旧任务完成条件；
- 旧存档迁移只追加章节/对象状态，不重置旧状态。

### 3.3 `major`（结构级）

允许但必须迁移：

- 删除/重命名区域、建筑、NPC、任务、活动、交互物；
- 地图拓扑重构（区域合并/拆分）；
- 任务图重构（前置关系变化）；
- `stateVersion` / `specSchemaVersion` 升级；
- 知识点 ID 重命名或合并（需要学习别名迁移）。

要求：

- 必须有迁移适配器与回滚方案；
- 必须通过引用扫描与干跑；
- 必须人工审批（`world:publish` + 二次确认）；
- 发布说明中列出 breaking changes。

---

## 4. WorldPatch 模型

### 4.1 文档结构

```json
{
  "contract": "world-patch",
  "patchVersion": "1.0",
  "patchId": "patch.001",
  "worldId": "world.rank-basin",
  "fromVersion": "1.0.0",
  "toVersion": "1.1.0",
  "changeClass": "minor",
  "status": "staged",
  "createdAt": "2026-12-06T10:00:00.000Z",
  "createdBy": "service.world-pipeline",
  "preconditions": [
    { "type": "currentVersion", "value": "1.0.0" },
    { "type": "specHash", "value": "sha256:2da170f8..." }
  ],
  "operations": [],
  "migrations": [
    { "from": "1.0.0", "to": "1.1.0", "adapter": "migrate-1.0-to-1.1", "required": false }
  ],
  "notes": "新增第二章，复用主地图北侧区域",
  "audit": {
    "approvedBy": "admin_...",
    "approvedAt": "2026-12-06T10:05:00.000Z"
  }
}
```

### 4.2 操作类型

| `op` | 目标 | 语义 | 是否允许删除 |
| --- | --- | --- | --- |
| `add.entity` | region/building/interior/npc/quest/activity/interactable/portal | 新增对象，ID 必须不存在 | — |
| `update.entity` | 同上 | 只改允许字段；保留运行时状态 | 否 |
| `deprecate.entity` | 同上 | 标记弃用，保留 ID 可解析；新内容不再引用 | 否（软弃用） |
| `retire.entity` | 同上 | 从当前内容移除，但旧存档仍可解析；状态置 retired | 否（墓碑） |
| `add.chapter` | chapter | 追加章节，复用同一 worldId | — |
| `update.chapter` | chapter | 改解锁条件/标题/区域绑定 | 否 |
| `replace.asset` | assetRef | 旧 assetId → 新 assetId，保留旧 manifest | 否 |
| `update.learningMapping` | learningMapping | 目标/知识点映射调整，带别名 | 否 |
| `add.alias` | knowledgePoint/objective | 旧 ID → 新 ID，供学习账本迁移 | — |

### 4.3 操作示例

```json
{
  "op": "add.chapter",
  "targetType": "chapter",
  "targetId": "chapter.02.echelon-core",
  "value": {
    "chapterId": "chapter.02.echelon-core",
    "title": "第二章 · 阶梯核心",
    "ordinal": 2,
    "status": "locked",
    "regionIds": ["region.rank-core"],
    "questIds": ["quest.02.pivot-witness"],
    "unlockRule": { "type": "quest", "refs": ["quest.01.pivot-record"] },
    "addedInVersion": "1.1.0"
  },
  "guard": {
    "sameWorld": true,
    "requireConnectedRegion": true
  }
}
```

```json
{
  "op": "deprecate.entity",
  "targetType": "building",
  "targetId": "building.dock-kiosk",
  "reason": "新版本改为开放式任务板",
  "guard": {
    "requireNoActiveQuestReference": true,
    "allowTombstone": true
  }
}
```

### 4.4 守卫（guard）

| guard | 作用 |
| --- | --- |
| `sameWorld` | 目标必须属于同一 worldId |
| `requireConnectedRegion` | 新区域必须与已有区域连通 |
| `requireNoStateReferences` | 删除前扫描存档引用；有引用则阻断 |
| `requireNoActiveQuestReference` | 无进行中任务引用 |
| `preserveRuntimeState` | 更新初始配置但不覆盖玩家运行时状态 |
| `allowTombstone` | 允许软弃用，保留 ID |
| `playerFallbackAnchor` | 指定位置失效时的安全锚点；不得是任意坐标 |
| `knowledgeAlias` | 旧知识点 ID → 新 ID 的映射 |

---

## 5. 五条硬约束的实现

### 5.1 不覆盖玩家已完成的任务

- `deprecate/retire` 不会把 `WorldState.quests[].status` 从 `completed` 改回 `active`；
- 迁移只看“旧任务是否仍存在”，不存在则置 `retired`，完成时间保留；
- 新任务若复用旧任务 ID，视为同一任务，不得重置目标；要“重做”必须用新 ID + 新活动；
- 发布前扫描：任何 `completed` 任务 ID 被 `remove` 操作直接阻断（`422 referenced_object`）。

### 5.2 不重置学习进度

- 任何 WorldPatch 操作**不得写 LearningProgress**；
- 世界版本迁移只改 WorldState；学习账本由独立迁移器处理，且只做 ID 别名映射，不删除 attempt/error/review；
- 知识点重命名使用 `add.alias` + `LearningProgress.aliases`，旧 ID 保留解析；
- 世界回滚不撤销学习事实；奖励按 `rewardId` 幂等。

### 5.3 不随意移动玩家

- Patch 模型中**没有** `player.position` 操作；发布接口拒绝包含 `player` 的补丁；
- 只有原位置在新 spec 中失效时才允许迁移：
  1. 场景仍存在 → 夹取到区域边界内最近点；
  2. 区域被删除 → 同章节最近 `safeAnchor`；
  3. 室内被删除 → 父建筑入口外侧或 `returnAnchor`；
  4. 以上都没有 → 章节入口 `spawn`；
- 迁移写入 `player.relocation`，客户端必须展示提示，不得静默传送；
- 在线玩家不即时传送：补丁在下次 `ResumeWorld` 或场景切换时生效。

### 5.4 不删除仍被存档引用的对象

发布前建立反向引用索引：

```text
object_ref_index:
  (worldId, objectType, objectId) -> [userId, ...]
```

来源：

- `WorldState.quests/activities/buildings/npcs/player.sceneId/evidenceRefs`；
- `WorldIdentity.world.chapters`；
- `LearningProgress.worldLinks/linkedQuestIds/linkedActivityIds`（只做提示，阻断以 WorldState 为准）。

规则：

- 有引用 → 只能 `deprecate`/`retire`，不能物理删除；
- 无引用 → 可归档，但保留 30 天宽限；
- 资产被多个 spec 版本引用 → 只换引用，不删对象。

### 5.5 必须支持旧世界版本迁移

- 每个 `major` 必须注册迁移适配器；
- 迁移链必须从任意保留版本可达当前版本；
- 无链/断链 → 发布阻断（`422 migration_chain_incomplete`）；
- 每次迁移前备份，失败自动恢复；
- 迁移报告可查询、可审计。

---

## 6. 发布流水线

```mermaid
flowchart LR
  A["作者提交新 spec<br/>UpdateWorld"] --> B["Schema / 引用完整性校验"]
  B --> C["变更分类<br/>patch / minor / major"]
  C --> D["反向引用扫描<br/>object_ref_index"]
  D --> E{"有阻断项?"}
  E -->|是| X["422 patch_blocked<br/>不发布"]
  E -->|否| F["干跑迁移<br/>fixture + 1% 样本"]
  F --> G{"干跑通过?"}
  G -->|否| X
  G -->|是| H["staged<br/>写不可变 spec + patch"]
  H --> I["管理员审批<br/>world:publish"]
  I --> J["applied<br/>移动 currentVersion"]
  J --> K["lazy / eager 迁移"]
  K --> L["校验迁移结果<br/>checksum + schema"]
  L --> M["audit + 监控"]
```

### 6.1 各阶段门禁

| 阶段 | 必须通过 | 失败返回 |
| --- | --- | --- |
| Schema 校验 | JSON Schema + 业务规则 | `422 spec_invalid` |
| 引用完整性 | 所有 assetRef/questId/regionId 可解析 | `422 spec_invalid` |
| 变更分类 | 删除/重命名必须 `major` | `422 breaking_change_requires_major` |
| 反向引用 | 无“删除仍被引用” | `422 referenced_object` |
| 干跑迁移 | fixture + 1% 样本 | `422 migration_failed` |
| 审批 | `world:publish` + 二次确认 | `403 forbidden` |
| 发布 | `fromVersion == current` | `409 version_conflict` |

### 6.2 迁移策略

| 策略 | 行为 | 适用 |
| --- | --- | --- |
| `lazy`（默认） | 玩家下次 `ResumeWorld` 时迁移 | 大多数 `minor` |
| `eager` | 后台任务批量迁移所有受影响存档 | `major`、安全修复 |
| `manual` | 管理员逐个/分批触发 | 高风险结构变更 |

`eager` 任务必须限速（默认 10 个存档/秒），失败进入重试队列，不阻塞新玩家进入旧版本（旧版本仍可读，直到被标记 `retired`）。

---

## 7. 存档迁移

### 7.1 触发

- `ResumeWorld`：发现 `state.worldVersion != registry.currentVersion`；
- `eager` 后台任务；
- 管理员手动触发；
- 回滚后的重新迁移。

### 7.2 迁移链

```json
{
  "worldId": "world.rank-basin",
  "migrations": [
    { "from": "1.0.0", "to": "1.0.1", "adapter": "migrate-1.0.0-1.0.1", "required": false, "reversible": true },
    { "from": "1.0.1", "to": "1.1.0", "adapter": "migrate-1.0.1-1.1.0", "required": true, "reversible": true },
    { "from": "1.1.0", "to": "2.0.0", "adapter": "migrate-1.1.0-2.0.0", "required": true, "reversible": false }
  ]
}
```

- 链按 semver 最短路径解析；
- 每个适配器声明 `reversible`；不可逆适配器必须强制备份；
- 同一 `from→to` 只允许一个适配器；版本冲突阻断发布。

### 7.3 适配器合同

```js
/**
 * 每个适配器必须是纯函数式、幂等、无外部 IO、确定性。
 * 输入输出都是 WorldState 1.0 对象；不得访问 LearningProgress 存储。
 */
export const adapter = {
  from: '1.0.0',
  to: '1.1.0',
  reversible: true,

  async up(state, ctx) {
    // ctx: { specOld, specNew, patch, now, logger }
    // 1. 只改必要的引用/字段
    // 2. 保留未知字段（向前兼容）
    // 3. 不修改 revision / checksum（由迁移器统一重算）
    return state;
  },

  async down(state, ctx) {
    // 回滚时调用；不可逆则抛错
    return state;
  }
};
```

**适配器禁止**：

- 读写文件/网络/数据库；
- 调用 LLM；
- 删除 `LearningProgress`；
- 改 `revision`、`checksum`、`save.snapshotId`；
- 把玩家传送到任意坐标（只能使用 `playerFallbackAnchor`）。

### 7.4 迁移器伪代码

```text
async function migrate(state, targetVersion, ctx):
  backup(state)                                  # revisions/pre-migration-...
  chain = resolveChain(state.worldVersion, targetVersion)
  if !chain: throw migration_chain_incomplete
  for step in chain:
    state = await step.adapter.up(state, ctx)
    state.worldVersion = step.to
    state = normalize(state)
    assertSchema(state)
  state.revision += 1
  state.parentRevision = oldRevision
  state.save.lastReason = "migration"
  state.checksum = sha256(canonical(state))
  persist(state)
  writeMigrationReport(...)
  return state
```

### 7.5 迁移报告

```json
{
  "contract": "migration-report",
  "migrationId": "mig_01JQ8ZA1B2C3D4E5F6G7H8J9K",
  "worldId": "world.rank-basin",
  "userId": "usr_demo-7f3c9a2e",
  "fromVersion": "1.0.0",
  "toVersion": "1.1.0",
  "chain": ["1.0.0→1.0.1", "1.0.1→1.1.0"],
  "status": "success",
  "startedAt": "2026-12-06T10:10:00.000Z",
  "completedAt": "2026-12-06T10:10:01.200Z",
  "backupPath": "revisions/pre-migration-1.0.0-20261206T101000Z.json",
  "changes": [
    { "type": "chapter.added", "id": "chapter.02.echelon-core", "status": "locked" },
    { "type": "player.relocated", "from": "region.old", "to": "spawn.player.respawn", "reason": "patch_removed_scene" }
  ],
  "warnings": [],
  "skipped": []
}
```

失败报告必须包含 `failedStep`、`errorCode`、`restoredFromBackup: true|false`、`requestId`。

### 7.6 迁移失败与中断

| 情况 | 处理 |
| --- | --- |
| 适配器抛错 | 停止链；恢复 pre-migration 备份；`422 migration_failed` |
| 进程中断 | 下次进入检测 `migration.json` 未完成；从备份重跑（幂等） |
| 校验失败 | 回滚到备份；标记该存档“需人工处理”；不自动新建 |
| 链缺失 | 发布前阻断；已上线则 `409 migration_chain_incomplete` |
| 版本超前 | `409 state_version_ahead`；提示升级客户端 |

---

## 8. 新增章节的完整流程

### 8.1 目标

同一 `courseId` / `worldId` 下新增 `chapter.02`，复用已有地图，不创建新世界、不复制地图、不重置旧章节。

### 8.2 步骤

1. **设计**：在现有 WorldSpec 上追加 `region.rank-core`、`quest.02.pivot-witness`、`act.03...`、`npc.zero` 等；所有新 ID 不与旧 ID 冲突。
2. **连通性**：新区域必须通过已有 `path`/`portal` 连接；`requireConnectedRegion` 守卫。
3. **章节注册**：`add.chapter` 写入 `chapter.02.echelon-core`，`unlockRule` 指向 `quest.01.pivot-record`。
4. **发布**：`UpdateWorld` → `worldVersion 1.1.0`，`changeClass=minor`；`ApplyWorldPatch` 发布。
5. **状态迁移**：
   - 旧存档 `chapters` 追加 `chapter.02`，状态按 `unlockRule` 计算：
     - 前置任务已完成 → `available`；
     - 未完成 → `locked`；
   - `player` 不变；
   - 旧任务/物品/NPC 状态不变。
6. **学习账本**：不新增/不重置知识点；新章节的知识点追加到 `knowledge`，旧掌握度保留。
7. **客户端**：`ResumeWorld` 返回新的 `manifest.chapters`；已解锁章节显示入口。

### 8.3 禁止

- 新建 `worldId` 表示新章节；
- 复制整张地图或复制旧存档；
- 因为新增章节而重置 `WorldState.player`；
- 因为新增章节而清空 `LearningProgress`；
- 把旧章节任务标记为 `retired` 来“腾位置”。

---

## 9. 玩家位置保护细则

| 原位置状态 | 迁移动作 | 记录 |
| --- | --- | --- |
| 场景存在，坐标越界 | 夹取到区域边界内最近点 | `player.relocation.reason=invalid_position` |
| 区域被删除，同章节有安全锚点 | 移到最近 `safeAnchor` | `patch_removed_scene` + `patchId` |
| 室内被删除 | 移到父建筑入口外侧；无父建筑则 `returnAnchor` | `patch_removed_scene` |
| 父建筑被删除 | 移到最近室外安全点 | `patch_removed_scene` |
| 章节被移除（极少） | 移到上一章节入口；无则出生点 | `chapter_entry` |
| 以上都无 | 出生点 `spawn.player.respawn` | `manual` + 管理员审计 |

- 迁移只能使用 spec 中声明的 `spawnPoints`/`safeAnchors`，不能写任意坐标；
- `relocation` 写入后，客户端必须展示“世界已更新，你被安置在……”；
- 若补丁发布时玩家在线：服务端返回 `pendingPatch`，客户端在下次场景切换/重进时应用，不在战斗中瞬移。

---

## 10. 资产与对象删除

### 10.1 资产替换

- `replace.asset`：旧 `assetId` → 新 `assetId`；
- 旧 manifest 保留，直到没有 spec 版本引用；
- 客户端按 `specHash + manifestHash` 校验；
- 缺失资产用程序化占位，登记 `missingAssets`，不阻塞进入。

### 10.2 对象退役

| 对象 | 退役方式 | 存档处理 |
| --- | --- | --- |
| 任务 | `retire.entity` → `status=retired` | 已完成保留完成时间；进行中标记 `retired`，奖励不再发放 |
| 活动 | `retire.entity` → `status=retired` | 已完成保留；未完成不可再进入 |
| 建筑 | `retire.entity` + `retired=true` | 玩家在内部时先迁出；解锁状态保留 |
| NPC | `retire.entity` → `status=retired` | 对话标记保留，不再出现 |
| 区域 | `deprecate` 优先；必须删除时走 major | 玩家按第 9 节迁移 |
| 知识点 | `add.alias`，不删除 | 学习账本按别名合并，attempt 保留旧 ID |

---

## 11. 历史版本回滚

### 11.1 三种回滚

| 模式 | 行为 | WorldState | LearningProgress | 适用 |
| --- | --- | --- | --- | --- |
| `pointer` | `currentVersion` 指回旧版本，不迁移已迁移存档 | 保持新结构，旧 spec 兼容读取 | 不变 | 新版本仅内容问题、状态兼容 |
| `restore_pre_migration` | 恢复迁移前快照 | 回到旧版本状态 | 不变 | 新版本导致状态错误 |
| `force_reset` | 新存档从旧版本出生点开始，保留学习账本 | 重置世界状态 | 不变 | 严重损坏、无法修复 |

### 11.2 回滚步骤

1. 管理员提交 `ApplyWorldPatch`，`mode=rollback`，`rollbackTo=1.0.0`；
2. 校验目标版本存在且 `rollbackable=true`；
3. 停止该世界的 `eager` 迁移任务；
4. 移动 `currentVersion` 指针；
5. 对已迁移存档：
   - `pointer`：不恢复，客户端按旧 spec 读取（要求状态向后兼容）；
   - `restore_pre_migration`：恢复 `pre-migration` 快照，revision+1；
   - `force_reset`：新建初始 WorldState，保留 LearningProgress；
6. 写审计 `world.rollback`；
7. 通知受影响用户（下次进入展示公告）。

### 11.3 回滚限制

- 不可逆迁移（`reversible=false`）只能 `force_reset`，且必须人工确认；
- 回滚不能删除 LearningProgress、attempt、review；
- 回滚不能撤销已发放且已消费的奖励；未消费奖励按 `rewardId` 处理；
- 回滚后再次升级，必须重新走迁移链，不能复用旧迁移报告。

---

## 12. 测试矩阵

| 编号 | 场景 | 预期 |
| --- | --- | --- |
| M1 | 新增章节（minor） | 旧存档任务/位置不变；新章节按解锁条件出现 |
| M2 | 删除玩家所在区域（major） | 玩家迁移到安全锚点；`relocation` 有记录；学习不变 |
| M3 | 重命名任务 ID（major） | 旧任务状态映射到新 ID；完成时间保留 |
| M4 | 退役活动（minor/major） | 已完成的保留；未完成不可进入；奖励不重复 |
| M5 | 替换资产 | 旧存档正常加载；缺失时有占位 |
| M6 | stateVersion 升级 | 服务端迁移；客户端不崩；旧客户端被门禁 |
| M7 | 回滚 pointer | 世界回到旧版本；学习不变 |
| M8 | 回滚 restore | 状态回到迁移前；revision+1 |
| M9 | 迁移链缺失 | 发布阻断；已上线返回 409 |
| M10 | 迁移中断 | 下次进入从备份重跑；不重复副作用 |
| M11 | 删除被引用对象 | 422 阻断；改为 deprecate 后通过 |
| M12 | 学习账本保留 | 迁移前后 attempt/知识点掌握一致 |
| M13 | 旧客户端 | 412 client_outdated，不写坏存档 |
| M14 | 干跑 1% 样本 | 报告影响用户数/阻断项；不落盘 |

---

## 13. 与现有 `world-spec/1.0` 的关系

- 现有 `godot-client/data/world-spec.json` 的 `worldVersion: 1.0.0` 可直接作为首个持久化版本；不需要改字段。
- 持久层额外维护：`specHash`、`chapters`、`changeClass`、`status`、`createdBy`；这些放在 `manifest`/`version meta`，不写回原 spec。
- 发布新版本时，把新 spec **复制**到 `data/persistence/worlds/<worldId>/specs/<version>/world-spec.json`，原 `godot-client` 文件不动。
- `WorldAdapter.gd` 继续读取 `res://data/world-spec.json` 作为默认；接入多世界后改为从 `specUri` 加载，但**本次不修改客户端**。
- `specSchemaVersion` 仍为 `world-spec/1.0`；如果未来 Godot 运行时需要新字段，先升 `specSchemaVersion`，再走 major 迁移。

---

## 14. 发布/回滚检查清单

### 发布前

- [ ] `UpdateWorld` 通过 Schema/引用完整性校验；
- [ ] `changeClass` 与 diff 一致（删除/重命名必须 major）；
- [ ] 反向引用扫描无阻断；
- [ ] 干跑 fixture + 1% 样本通过；
- [ ] 迁移链完整、适配器已注册；
- [ ] 备份策略可用；
- [ ] 客户端最低版本已确认；
- [ ] 公告/回滚预案已准备。

### 发布后

- [ ] `currentVersion` 已移动；
- [ ] manifest 缓存已失效；
- [ ] 迁移成功率 ≥ 99.5%；
- [ ] 无 `spec_hash_mismatch` 告警；
- [ ] 学习账本 attempt 数不下降；
- [ ] 玩家位置异常/relocation 比例在阈值内。

### 回滚时

- [ ] 停止 eager 迁移；
- [ ] 选择回滚模式（pointer/restore/force）；
- [ ] 备份当前状态；
- [ ] 恢复后校验 checksum/schema；
- [ ] 通知受影响用户；
- [ ] 记录审计与复盘。

---

## 15. 与其他文档的关系

- 数据合同：`world-identity-schema.json`、`world-state-schema.json`、`learning-progress-schema.json`；
- 保存/恢复：`save-policy.md`；
- 发布/回滚接口：`api-contract.md` 第 5、12、13 节；
- 物理存储与索引：`database-design.md`；
- 缓存失效：`cache-strategy.md` 第 6 节。
