# Persistence Integration 实施报告（存档与学习进度）

- 模块范围：`architecture/persistence/**`、`world-design-app/lib/persistence/**`（新建）、`world-design-app/server.js`（本模块唯一改动的既有文件）、`world-design-app/data/saves/**`、`world-design-app/data/*.log`
- 权威合同：`architecture/schema/world-state-schema.json`（WorldState / LearningProgress / SaveEnvelope / WorldPatch），本模块不改动 `architecture/schema/**`
- 测试端口：8792（隔离，不复用 8777 静态端口 / 8787 应用端口）
- 结论：**10 / 10 真实 HTTP 测试 PASS，0 PARTIAL，0 FAIL**

---

## 1. 交付物清单

| 文件 | 职责 |
| --- | --- |
| `world-design-app/lib/persistence/file-store.js` | 文件存储：原子写（临时文件 + rename）、按 `worldId` 目录隔离、SHA-256 checksum 写入与读取校验、列表查询、迁移前备份 |
| `world-design-app/lib/persistence/projection.js` | 主合同 ↔ 存储投影双向映射；落盘同时保存主合同 `state` 与派生 `projection`；读回优先返回主合同原样 |
| `world-design-app/lib/persistence/validate-world-state.js` | WorldState 结构性校验：必需字段、ID/版本/时间格式、`worldRevision` 整数、路径身份一致性、基础枚举，输出字段级错误 |
| `world-design-app/server.js` | 新增存档/世界路由与 CORS 放开；既有路由与行为全部保留（见 §8 回归核对） |
| `architecture/persistence/tools/test-save-api.mjs` | 真实 HTTP 测试：子进程启动 `server.js`，`fetch` 直连 8792，无 mock |
| `architecture/persistence/tools/test-save-api-result.json` | 最近一次测试的完整机器可读结果（含服务端 stdout/stderr 抓取） |

## 2. API 清单

请求体均为权威 WorldState（除 migrate 可选携带 `{ "worldId": "..." }`）。错误响应统一形态：

```json
{ "ok": false, "error": "人类可读信息", "code": "machine_code", "details": { "fields": [ { "field": "worldRevision", "message": "..." } ] } }
```

| 方法 | 路径 | 说明 | 成功 | 主要错误码 |
| --- | --- | --- | --- | --- |
| GET | `/api/worlds` | 可用世界列表，来源 `architecture/world-generation/build/*/bundle.json`；返回 `worldId / title / courseId / chapterId / worldRevision / worldVersion / schemaVersion` | 200 `{ ok, worlds[] }` | — |
| POST | `/api/saves` | 新建存档；服务端做结构校验；`createdAt` 缺失时补服务端时间，`updatedAt` 取服务端时间 | 201 `{ ok, saveId, worldId, checksum, state, projection }` | 400 `invalid_request`（字段级 `details.fields`）；409 `save_already_exists` |
| GET | `/api/saves/:saveId?worldId=<worldId>` | 读取并校验 checksum；按 `worldId` 目录隔离；版本落后返回 409 | 200 `{ ok, saveId, worldId, state, projection, checksum, updatedAt }` | 400 `missing_world_id` / `invalid_identity`；404 `state_not_found`；409 `revision_conflict` / `state_version_ahead`（顶层与 `details` 均带 `currentRevision/storedRevision/requiredMigration`）；503 `state_corrupt` |
| PUT | `/api/saves/:saveId?worldId=<worldId>` | 覆盖保存；保留原 `createdAt`；校验 `saveId`/`worldId` 与路径一致 | 200 `{ ok, saveId, worldId, checksum, state, projection }` | 400 `invalid_request`；404 不强制（覆盖写） |
| GET | `/api/worlds/:worldId/saves` | 某世界下存档摘要列表（不含完整状态）：`saveId / createdAt / updatedAt / worldRevision / stateVersion / checksum` | 200 `{ ok, worldId, saves[] }` | — |
| POST | `/api/saves/:saveId/migrate` | 非破坏性版本升级：先备份原文件到 `saves/<worldId>/backups/`，再把 `worldRevision` 对齐当前 bundle，追加一条 `appliedPatches` 记录；玩家进度与学习记录不重置 | 200 `{ ok, migrated, worldId, saveId, fromRevision, toRevision, backupPath, changes, state }` | 404 `state_not_found` / `world_not_found`；409 `state_version_ahead`；200 `migrated:false`（已是当前修订） |

### 2.1 版本策略

- 当前修订号由 bundle 读取：`bundle.worldRevision`（缺失时回退 `worldSpec.revision`）。
- 读取存档时：`state.worldRevision < bundle.worldRevision` → **409**，`details = { currentRevision, storedRevision, requiredMigration: true, worldId }`；`>` → 409 `state_version_ahead`；无 bundle 信息时不阻断读取。
- migrate 只做修订号对齐与补丁记账，不重算玩家/任务/评估/证据/学习账本。

## 3. 落盘文件格式（脱敏样例）

路径：`world-design-app/data/saves/<worldId>/<saveId>.json`。每个文件三段：`envelope`（信封 + 校验）、`state`（权威主合同 WorldState 原样）、`projection`（派生账本）。

```json
{
  "envelope": {
    "contract": "save-envelope",
    "saveId": "save.test.photosynthesis.001",
    "worldId": "world.photosynthesis-001",
    "createdAt": "2026-12-06T10:00:00+08:00",
    "updatedAt": "2026-12-06T02:57:19.586Z",
    "runtime": "node/v22.23.2",
    "storeVersion": "1.0",
    "checksum": "sha256:<64 位十六进制摘要，示例占位>"
  },
  "state": {
    "schemaVersion": "world-state/1.0",
    "worldId": "world.photosynthesis-001",
    "worldVersion": "2.0.0",
    "worldRevision": 2,
    "stateVersion": "1.0.0",
    "saveId": "save.test.photosynthesis.001",
    "createdAt": "2026-12-06T10:00:00+08:00",
    "updatedAt": "2026-12-06T02:57:19.586Z",
    "player": { "scene": "region.sunlit-garden", "position": [1, 2, 3], "inventory": [], "badges": [], "playtimeSeconds": 420 },
    "quests": { "quest.01.light-reaction": { "status": "active", "objectiveStates": { "goal.1": { "status": "active", "progress": 0.5 } }, "attempts": 1 } },
    "regions": { "region.sunlit-garden": { "unlocked": true, "visited": true, "visitCount": 1 } },
    "activities": {}, "assessments": {}, "evidence": {}, "flags": { "flag.light-path": true },
    "learning": { "courseId": "course.biology", "chapterId": "chap.photosynthesis", "objectives": [], "knowledgePoints": {}, "summary": {} },
    "appliedPatches": []
  },
  "projection": { "contract": "world-state-projection", "identity": { "worldId": "...", "saveId": "..." }, "quests": [], "evidenceRefs": [], "learningLinks": {}, "stats": {} }
}
```

- checksum 计算范围：规范化 JSON（键排序）的 `{ envelope(不含 checksum), state, projection }`；读取时重算并比对，不一致抛 `CorruptSaveError` → 503 `state_corrupt`。
- 原子写：先写 `. <saveId>.<pid>.<uuid>.tmp`，再 `rename` 覆盖目标文件；目录按 `worldId` 隔离，ID 正则 + 路径越界双重校验，拒绝 `..` 穿越。

## 4. 投影映射（主合同 ↔ 存储投影）

| 主合同 WorldState 字段 | 存储投影字段 | 双向说明 |
| --- | --- | --- |
| `worldId / saveId` | `identity.worldId / identity.saveId`，`world.worldId` | 投影身份键；重建时回填 |
| `learning.courseId / chapterId` | `identity.courseId / chapterId`，`learningLinks.courseId / chapterId` | 冗余便于账本查询 |
| `worldVersion / worldRevision / schemaVersion` | `world.worldVersion / worldRevision / schemaVersion`，`revision` | 修订号与主合同同源 |
| `player.scene` | `player.sceneId` | 重建时回到 `player.scene` |
| `player.spawnPointId / checkpointId` | `player.spawnPointId / checkpointId` | 直存 |
| `player.position / facing / inventory / badges / playtimeSeconds` | 同名直存 | 直存 |
| `quests{id: QuestState}` | `quests[] = { questId, status, objectives:{objectiveId:bool}, progress, startedAt, completedAt, attempts }` | 字典 → 数组；`objectiveStates` 完成态压成布尔；重建时还原字典与状态 |
| `regions` | `regions`（字典原样，未改名 chapters） | 遵循 §4.2 命名约束 |
| `activities / assessments` | 同名字典直存 | 直存 |
| `evidence{id:{collected,...}}` | `evidenceRefs[] = { evidenceId, collectedAt, valid }`（仅已收集） | 重建时还原 evidence 字典 |
| `flags` | `flags` 直存 | 直存 |
| `learning.objectives[].objectiveId` | `learningLinks.objectiveIds[]` | 派生索引 |
| `learning.knowledgePoints` 键 | `learningLinks.knowledgePointIds[]` | 派生索引 |
| `appliedPatches[]` | `appliedPatches[]` 直存 | 直存 |
| `player.playtimeSeconds` | `stats.playTimeSeconds`、`stats.lastPlayedAt` | 派生统计 |

读回规则：落盘文档含内嵌权威 `state` 时，`fromProjection` 直接返回该 `state`（主合同 round-trip 等价，时间戳除外）；仅当遇到旧的纯投影格式文档时，才从 `projection` 重建主合同。

## 5. 测试命令与真实输出

### 5.1 运行方式

```powershell
# 在项目根 G:\组件测试 下
node architecture/persistence/tools/test-save-api.mjs
```

脚本内部：`spawn(process.execPath, ['server.js'], { cwd: world-design-app, env: { PORT: '8792', HOST: '127.0.0.1' } })`，轮询 `/api/health` 就绪后全部走真实 `fetch`；中途第二次 `stopServer` 后重新拉起子进程，验证磁盘持久化。结果写入 `architecture/persistence/tools/test-save-api-result.json`。

### 5.2 用例结果（最近一次真实运行）

| # | 用例 | 状态 | 实测结果 |
| --- | --- | --- | --- |
| 1 | `GET /api/worlds` 返回两个 bundle 世界 | PASS | 200，ids = `world.rank-basin`, `world.photosynthesis-001` |
| 2 | POST 创建 photosynthesis 存档 | PASS | 201，saveId 匹配，checksum 见 `test-save-api-result.json` |
| 3 | POST 创建 rank-basin 存档 | PASS | 201，checksum 见 `test-save-api-result.json` |
| 4 | 跨世界读取隔离 | PASS | A 存到 B 目录 404；B 存到 A 目录 404 |
| 5 | PUT 覆盖保存并读回新位置 | PASS | 200，position `[1,2,3]` |
| 6 | 非法 WorldState → 400 字段级错误 | PASS | 空体 400，19 条字段错误；`worldRevision:"two"` 400，命中字段 `worldRevision` |
| 7 | 重启子进程后从磁盘读回 | PASS | 两份存档均 200；A 位置 `[1,2,3]`、B 位置 `[4,0,12]` 保留 |
| 8 | 投影 round-trip（时间戳除外深度等价） | PASS | `equal: true` |
| 9 | 版本落后 → 409 | PASS | 409，`currentRevision: 2`，`storedRevision: 0`，`requiredMigration: true` |
| 10 | migrate 非破坏性升级 + 备份落盘 | PASS | 200，`migrated: true`，0 → 2，`backupExists: true`，迁移后读取 `worldRevision: 2` |

### 5.3 附加直接校验（node 直连存储层，临时目录）

- 落盘后 `fromProjection(loaded)` 与提交 state 深度相等：**true**。
- 篡改 `state.player.position` 后重新读取：**触发 `CorruptSaveError / state_corrupt`**，checksum 不一致被识别。

### 5.4 既有路由回归核对

- `/api/health`：200，服务正常启动。
- `/api/latest`：200，返回既有缓存大纲（既有行为未受影响）。
- 代码核对：`/api/health`、`/api/latest`、`/api/assets`、`/api/learning-design*`、`/api/game-design*`、`/api/scene-design*`、`/api/world*`、`/api/classroom*`、`/api/outline`、`/api/lesson-plan/markdown` 等既有路由字面量均保留。


### 5.5 阶段 E 修复：世界注册表修订号刷新（补丁存档 E2E）

**缺陷**：发布新的 `worldRevision` 后后端仍返回旧修订——旧存档不触发 409、迁移 `from=to=0`、`/api/worlds` 修订号陈旧。根因：世界索引只扫描 `architecture/world-generation/build/*/bundle.json` 基线，未合并 `godot-client/data/` 下已发布的按世界 bundle 与 `worlds.json` 索引。

**修复点（server.js，行号对应当前文件）**：

- 三路合并注册表 `loadWorldRegistry()`（L194–285）：① build 基线 bundle → ② `godot-client/data/worlds.json` 索引记录 → ③ `godot-client/data/bundle.<worldId>.json` 已发布件（权威当前修订号/标题/版本，后层覆盖前层）。
- 缓存失效：`registryCache`（L169）1s TTL + `registryFingerprint()`（L171–192）按源文件 `mtimeMs/size` 指纹；任一 build bundle、`worlds.json`、已发布 bundle 变化即重建注册表。`/api/worlds` 与存档 GET 的修订比对（`findBundle` L292）、migrate 取当前修订号均走同一份最新注册表。
- 409 响应顶层镜像字段：`assertRevisionCurrent()`（L328–351）把 `currentRevision / storedRevision / requiredMigration / worldId` 写入 `error.body`，错误响应序列化时顶层展开（L1585），同时保留 `details` 字段级结构。
- migrate 按最新 `currentRevision` 执行：`fromRevision=存档值`，`toRevision=当前 bundle.worldRevision`，先备份原文件再写迁移记录；玩家位置、任务/评估/证据/学习账本原样保留。

**E2E 结果**（`node integration/tools/patch-save-test.mjs`，端口 8787，真实 HTTP）：**9 PASS / 0 FAIL**。

- 补丁产物 revision = 基线 + 1（0→1）；只增不删（regions 2→3，quests 1→2）。
- rev0 存档创建 201；rev1 发布后旧存档读取 **409**，`currentRevision=1, storedRevision=0, requiredMigration=true`。
- 迁移 **200**，`from=0, to=1`，备份落盘 `world.physics.mechanics/backups/save.e2e.patch-preserve.<timestamp>.json`。
- 迁移后玩家位置 `[5,0.08,12]` 未重置；任务 `quest.q1.force-motion` 仍 `active`、目标 `completed`；`worldRevision=1` 对齐当前。

**回归**：`node architecture/persistence/tools/test-save-api.mjs` 仍 **10 PASS / 0 FAIL**。


## 6. PASS / PARTIAL / FAIL 汇总

| 等级 | 数量 | 说明 |
| --- | --- | --- |
| PASS | 10 + 9 | 存档链路 10 项 + 阶段 E 补丁存档 E2E 9 项，全部来自真实 HTTP 调用；跨世界隔离、重启读回、迁移备份与进度保留均为实测，未用内存 Map 冒充文件存储 |
| PARTIAL | 0 | — |
| FAIL | 0 | — |

## 7. 安全边界与未实现项

- **未实现删除接口**：本模块不提供存档删除/清除路由；存储层也未暴露删除方法。
- **无鉴权**：当前为本地单机链路，不做身份认证与权限校验；`userId` 在投影中固定为 `local-user`。
- **CORS**：仅放开本地来源白名单 `http://127.0.0.1:8777`、`http://localhost:8777`、`http://127.0.0.1:8787`、`http://localhost:8787`；方法 `GET,POST,PUT,OPTIONS`；未做通配 `*`。
- **路径安全**：`worldId / saveId` 正则校验 + 解析后目录归属校验，拒绝路径穿越；备份目录与存档目录隔离。
- **不打印密钥**：服务端日志只输出启动横幅与错误，不回显 `.env` 中的 `LLM_API_KEY`。
- **无破坏性数据库迁移**：未改动任何既有生成缓存；`architecture/schema/**` 未改；`world-design-app/data` 下既有产物未删除。migrate 为非破坏性升级，原文件先备份。
- **校验深度**：本期为结构性校验（必需字段、格式、枚举、身份一致），未引入完整 JSON Schema 推断校验器；额外字段不阻断落盘。

## 8. 改动记录与备份

- 改动前 `server.js` 已备份至 `integration/backups/20261206-104936/server.js`，登记于 `integration/backups/MANIFEST.md`。
- 本模块在 `world-design-app` 内唯一改动的既有文件是 `server.js`；其余均为 `lib/persistence/` 下新建模块与 `data/saves/` 下新建存档数据。

## 9. 已知限制与后续建议

- 多设备同步、乐观锁（`If-Match` / 状态版本冲突合并）本期未实现；PUT 为整体覆盖写。
- 投影 `userId` 固定本地用户；接入登录后需替换身份来源。
- bundle 扫描以目录名匹配 `worldId`；后续 bundle 增加清单索引后可改为显式清单读取。
- migrate 目前只对齐 `worldRevision` 与记账；字段级 schema 迁移（旧字段重命名/类型变更）待真实旧版本存档出现后按 WorldPatch 规则补充。