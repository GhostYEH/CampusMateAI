# API 合同（API Contract）

> 文档版本：1.0　|　Base URL：`/api/v1`　|　合同版本：`2026-12-06`　|　状态：设计冻结
> 适用：WorldSpec / WorldState / LearningProgress 的创建、读取、保存、恢复、切换、版本发布与回滚。

---

## 1. 通用约定

### 1.1 传输与格式

- 仅 HTTPS；请求/响应 `application/json; charset=utf-8`。
- 时间统一 UTC ISO-8601，毫秒或微秒，`Z` 结尾；服务端时间为权威。
- ID 使用点分小写（`world.rank-basin`）或前缀 ID（`usr_`、`ses_`、`evt_`、`lev_`、`att_`），见各 Schema。
- 成功响应直接返回资源对象，不额外包 `data`；错误统一返回 `error` 对象。
- 单请求体上限：普通接口 1 MB；WorldState 512 KB；事件批 64 KB；超限 `413 payload_too_large`。

### 1.2 认证与身份

```http
Authorization: Bearer <access_token>
```

- 网关校验令牌后注入 `X-User-Id`、`X-User-Roles`、`X-Tenant-Id`；持久层只信任网关签名后的头。
- 开发模式可显式配置 `PERSISTENCE_DEV_AUTH=1` 才允许直接使用 `X-User-Id`；生产默认关闭，缺失身份返回 `401 unauthenticated`。
- **请求体中的 `userId` 不作为授权依据**；服务端以令牌解析出的 `userId` 为准。
- 跨用户/跨世界访问返回 `403 isolation_violation`，不泄露资源是否存在。

### 1.3 权限模型

| 角色 | 说明 | 典型权限 |
| --- | --- | --- |
| `owner` | 课程世界的学习者 | `world:read`, `state:read/write`, `learning:read/write`, `world:switch` |
| `author` | 课程作者/教师 | `world:read`, `world:author`, `world:version:read` |
| `admin` | 平台管理员 | `world:*`, `world:publish`, `patch:rollback`, 审计 |
| `observer` | 只读观察者/教师 | `world:read`, `learning:read:cohort`（需显式授权） |
| `service` | 生成流水线/内部服务 | `world:create`, `world:version:write`（仅限服务账号） |

权限校验顺序：认证 → 角色 → 资源归属（`isolationKey`）→ 状态（封禁/归档）→ 速率限制。

### 1.4 并发控制：ETag 与 If-Match

- 读接口返回强 ETag：`ETag: "rev-42-<checksum8>"`。
- 写接口必须带 `If-Match: "rev-42-<checksum8>"`，或请求体带 `baseRevision`；若两者同时提供，必须都等于当前 revision，否则返回 `409 revision_conflict`，服务端不做静默覆盖。
- 不匹配返回 `409 revision_conflict`，响应包含 `currentRevision` 与 `currentStateSummary`（不含完整学习数据）。
- `If-None-Match` 命中返回 `304 Not Modified`，无响应体。

### 1.5 幂等

| 场景 | 机制 | 保留 |
| --- | --- | --- |
| 创建世界 | `Idempotency-Key` 头（推荐 UUID） | 24 小时 |
| 全量保存 | `Idempotency-Key` + `clientSeq` | 24 小时 |
| 增量事件 | `eventId`（客户端生成 ULID） | 30 天 |
| 奖励发放 | `rewardId` + `source` 唯一 | 永久 |
| 学习 attempt | `attemptId` | 永久 |

重复请求返回第一次的成功响应，并带 `Idempotent-Replay: true`；不重复产生副作用。

### 1.6 错误格式

```json
{
  "error": {
    "code": "revision_conflict",
    "message": "存档已被其他会话更新，请合并后重试",
    "requestId": "req_01JQ8Z7A1B2C3D4E5F6G7H8J9K",
    "details": {
      "currentRevision": 43,
      "yourBaseRevision": 42,
      "currentStateSummary": {
        "updatedAt": "2026-12-06T09:42:00.000Z",
        "lastReason": "autosave"
      }
    },
    "retryable": true
  }
}
```

### 1.7 状态码

| 状态码 | 含义 | 典型 code |
| --- | --- | --- |
| 200 | 成功 | — |
| 201 | 创建成功 | — |
| 202 | 已接受（异步迁移/发布） | `migration_queued` |
| 204 | 成功无响应体 | — |
| 304 | 未修改 | — |
| 400 | 请求格式错误 | `invalid_request`, `invalid_json` |
| 401 | 未认证 | `unauthenticated` |
| 403 | 无权限/越权 | `forbidden`, `isolation_violation` |
| 404 | 资源不存在 | `world_not_found`, `version_not_found`, `state_not_found` |
| 409 | 冲突 | `revision_conflict`, `session_conflict`, `version_conflict`, `course_world_conflict` |
| 410 | 已下线 | `world_retired`, `version_retired` |
| 412 | 前置条件失败 | `client_outdated`, `spec_hash_mismatch` |
| 413 | 载荷过大 | `payload_too_large` |
| 422 | 语义校验失败 | `validation_failed`, `patch_invalid`, `migration_failed` |
| 429 | 限流 | `rate_limited` |
| 500 | 服务端错误 | `internal_error` |
| 503 | 存储不可用/损坏 | `state_corrupt`, `store_unavailable` |

### 1.8 限流

| 范围 | 默认 | 超限 |
| --- | --- | --- |
| 单用户全部请求 | 120 次/分钟，突发 20 | `429` + `Retry-After` |
| 单用户 S0 事件 | 60 次/分钟，突发 10 | `429` |
| 单 IP 未认证 | 30 次/分钟 | `429` |
| 版本发布 | 10 次/小时/世界 | `429` |

响应头：`X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`, `Retry-After`.

### 1.9 版本化

- URL 主版本 `/api/v1`；破坏性变更升 `/api/v2`。
- 新增可选字段不升版本；客户端必须忽略未知字段。
- 响应中的 `contract`、`stateVersion`、`progressVersion`、`specSchemaVersion` 用于运行时能力判断。

---

## 2. 接口总表

| # | 操作 | 方法 | 路径 | 权限 | 幂等 |
| --- | --- | --- | --- | --- | --- |
| 1 | CreateWorld | POST | `/api/v1/worlds` | `world:create` | `Idempotency-Key` |
| 2 | GetWorld | GET | `/api/v1/worlds/{worldId}` | `world:read` | 安全 |
| 3 | UpdateWorld | POST | `/api/v1/worlds/{worldId}/versions` | `world:author` | `Idempotency-Key` |
| 4 | GetWorldState | GET | `/api/v1/worlds/{worldId}/state` | `state:read`（owner） | 安全 |
| 5 | SaveWorldState | PUT | `/api/v1/worlds/{worldId}/state` | `state:write`（owner） | `Idempotency-Key` + `clientSeq` |
| 6 | GetLearningProgress | GET | `/api/v1/learning/{courseId}` | `learning:read`（owner/教师） | 安全 |
| 7 | UpdateLearningProgress | PUT | `/api/v1/learning/{courseId}` | `learning:write`（owner） | `If-Match` + `clientSeq` |
| 8 | SwitchWorld | POST | `/api/v1/worlds/{worldId}/switch` | `state:write` + 目标 `world:read` | `Idempotency-Key` |
| 9 | ResumeWorld | POST | `/api/v1/worlds/{worldId}/resume` | `state:write`（owner） | `Idempotency-Key` |
| 10 | ApplyWorldPatch | POST | `/api/v1/worlds/{worldId}/patches` | `world:publish` | `Idempotency-Key` |
| 11 | GetWorldVersion | GET | `/api/v1/worlds/{worldId}/versions/{worldVersion}` | `world:read` | 安全 |

补充接口见第 14 节。

---

## 3. CreateWorld

### 3.1 用途

创建课程世界：写入 `courseId ↔ worldId` 绑定、不可变 WorldSpec 快照、初始 WorldState、空 LearningProgress、首个会话。**一门课程只能有一个世界**；重复创建返回已有世界，不重置存档。调用者为课程作者/发布服务；学生加入已存在课程世界走 `ResumeWorld`，不调用本接口。

### 3.2 请求

```http
POST /api/v1/worlds
Authorization: Bearer <token>
Idempotency-Key: 018f3c2a-7b1d-7c9e-9f10-2a3b4c5d6e7f
Content-Type: application/json
```

```json
{
  "course": {
    "courseId": "course.linear-algebra",
    "title": "线性代数 · 秩域",
    "learningDesignId": "ld-a9a6332975cb",
    "contentVersion": "course-4ea24b4b9cf6b52c"
  },
  "world": {
    "worldId": "world.rank-basin",
    "title": "秩域 · 主元盆地",
    "worldVersion": "1.0.0",
    "specSchemaVersion": "world-spec/1.0",
    "spec": { "schemaVersion": "world-spec/1.0", "worldId": "world.rank-basin", "worldVersion": "1.0.0", "...": "完整 WorldSpec" }
  },
  "chapters": [
    {
      "chapterId": "chapter.01.rank-basin",
      "title": "第一章 · 秩记录单",
      "ordinal": 1,
      "status": "active",
      "regionIds": ["region.arrival-dock", "region.central-plaza", "region.pivot-gallery"],
      "questIds": ["quest.00.dock-briefing", "quest.01.pivot-record"],
      "unlockRule": { "type": "start", "refs": [] },
      "addedInVersion": "1.0.0"
    }
  ],
  "initialChapterId": "chapter.01.rank-basin",
  "client": {
    "platform": "windows",
    "appVersion": "0.1.0",
    "godotVersion": "4.7"
  }
}
```

字段说明：

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `course.courseId` | 是 | 稳定课程 ID；不能等于 `courseVersion` |
| `course.title` | 是 | 展示标题 |
| `course.learningDesignId` | 否 | 现有 LearningDesign ID |
| `course.contentVersion` | 否 | 现有内容哈希，仅追溯 |
| `world.worldId` | 是 | 稳定世界 ID；格式 `world.*` |
| `world.worldVersion` | 是 | 初始版本 semver |
| `world.spec` | 是 | 完整 WorldSpec；服务端计算 `specHash` |
| `chapters` | 是 | 至少 1 个章节；章节必须属于该 world |
| `initialChapterId` | 是 | 初始激活章节 |
| `client` | 否 | 记录首个会话客户端 |

### 3.3 响应 201

```json
{
  "created": true,
  "identity": {
    "userId": "usr_demo-7f3c9a2e",
    "courseId": "course.linear-algebra",
    "worldId": "world.rank-basin",
    "worldVersion": "1.0.0",
    "chapterId": "chapter.01.rank-basin",
    "sessionId": "ses_01JQ8Z3K4M5N6P7Q8R9S0T1V2W"
  },
  "world": {
    "worldId": "world.rank-basin",
    "worldVersion": "1.0.0",
    "specSchemaVersion": "world-spec/1.0",
    "specHash": "sha256:2da170f8f685be7c8afc6a29332b96627f95a159f381140b498d306dea092094",
    "specUri": "/api/v1/worlds/world.rank-basin/versions/1.0.0/spec",
    "chapters": ["chapter.01.rank-basin"]
  },
  "state": {
    "contract": "world-state",
    "stateVersion": "1.0",
    "revision": 1,
    "player": { "sceneId": "region.arrival-dock", "position": [0, 0, 34] },
    "...": "完整对象见 world-state-schema.json"
  },
  "learning": {
    "contract": "learning-progress",
    "progressVersion": "1.0",
    "revision": 1,
    "knowledge": [],
    "...": "完整对象见 learning-progress-schema.json"
  },
  "session": {
    "sessionId": "ses_01JQ8Z3K4M5N6P7Q8R9S0T1V2W",
    "leaseExpiresAt": "2026-12-06T09:45:00.000Z",
    "heartbeatIntervalSeconds": 30
  },
  "links": {
    "state": "/api/v1/worlds/world.rank-basin/state",
    "learning": "/api/v1/learning/course.linear-algebra",
    "resume": "/api/v1/worlds/world.rank-basin/resume"
  }
}
```

重复创建（同 `courseId` + 同所有者）返回 `200`，`created: false`，并带已有 `state` 摘要，不返回完整学习账本。

### 3.4 副作用

- 写 `registry/courses.json`、`registry/worlds.json`；
- 写不可变 spec 快照 + `meta.json`；
- 创建 `state.json`（revision=1，出生点来自 spec）；
- 创建 `progress.json`（revision=1，空知识图谱）；
- 创建 session + 租约；
- 写审计 `world.create`。

### 3.5 错误

| 状态 | code | 触发 |
| --- | --- | --- |
| 400 | `invalid_request` | 缺字段/JSON 错误 |
| 401 | `unauthenticated` | 无令牌 |
| 403 | `forbidden` | 无 `world:create` |
| 409 | `course_world_conflict` | 同课程已绑定其他世界 |
| 409 | `world_already_owned` | 同世界已属于其他用户（共享世界模式除外） |
| 422 | `spec_invalid` | WorldSpec 校验失败 |
| 422 | `chapter_world_mismatch` | 章节引用了其他世界/不存在区域 |
| 429 | `rate_limited` | 创建过于频繁 |

---

## 4. GetWorld

### 4.1 请求

```http
GET /api/v1/worlds/world.rank-basin?version=1.0.0&include=manifest,spec
Authorization: Bearer <token>
If-None-Match: "sha256-2da170f8"
```

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `worldId` | 是 | 路径参数 |
| `version` | 否 | 默认当前版本；指定则取不可变快照 |
| `include` | 否 | `manifest`（默认）、`spec`、`manifest,spec` |
| `format` | 否 | `inline`（默认）或 `url`；`url` 只返回 `specUri` |

### 4.2 响应 200

```json
{
  "worldId": "world.rank-basin",
  "currentVersion": "1.0.0",
  "requestedVersion": "1.0.0",
  "title": "秩域 · 主元盆地",
  "specSchemaVersion": "world-spec/1.0",
  "specHash": "sha256:2da170f8f685be7c8afc6a29332b96627f95a159f381140b498d306dea092094",
  "specUri": "/api/v1/worlds/world.rank-basin/versions/1.0.0/spec",
  "manifest": {
    "status": "active",
    "chapters": [
      {
        "chapterId": "chapter.01.rank-basin",
        "title": "第一章 · 秩记录单",
        "ordinal": 1,
        "status": "active",
        "regionIds": ["region.arrival-dock", "region.central-plaza", "region.pivot-gallery"],
        "questIds": ["quest.00.dock-briefing", "quest.01.pivot-record"],
        "unlockRule": { "type": "start", "refs": [] },
        "addedInVersion": "1.0.0"
      }
    ],
    "versions": [
      { "worldVersion": "1.0.0", "status": "current", "specHash": "sha256:2da170f8..." }
    ]
  },
  "spec": {
    "schemaVersion": "world-spec/1.0",
    "worldId": "world.rank-basin",
    "worldVersion": "1.0.0",
    "...": "完整 WorldSpec，仅 include=spec 时返回"
  }
}
```

### 4.3 权限与错误

- 公开课程目录：可匿名读取 `manifest`，但 `spec` 仍需登录/选课。
- 私有课程：`owner`、`author`、`admin`、已选课学生。
- 错误：`404 world_not_found`、`404 version_not_found`、`410 version_retired`、`403 forbidden`、`304 not_modified`。

---

## 5. UpdateWorld

### 5.1 用途

发布新的不可变 WorldSpec 版本。**只写设计数据，不迁移、不触碰任何玩家存档**；迁移由 `ApplyWorldPatch` 触发。

### 5.2 请求

```http
POST /api/v1/worlds/world.rank-basin/versions
Authorization: Bearer <token>
Idempotency-Key: 018f3c2b-...
```

```json
{
  "baseVersion": "1.0.0",
  "worldVersion": "1.1.0",
  "changeClass": "minor",
  "specSchemaVersion": "world-spec/1.0",
  "spec": { "...": "完整新 WorldSpec" },
  "chapters": [
    {
      "chapterId": "chapter.02.echelon-core",
      "title": "第二章 · 阶梯核心",
      "ordinal": 2,
      "status": "locked",
      "regionIds": ["region.rank-core"],
      "questIds": ["quest.02.pivot-witness"],
      "unlockRule": { "type": "quest", "refs": ["quest.01.pivot-record"] },
      "addedInVersion": "1.1.0"
    }
  ],
  "notes": "新增第二章，复用主地图北侧秩核心区域",
  "dryRun": false
}
```

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `baseVersion` | 是 | 必须等于当前版本，防止覆盖并行发布 |
| `worldVersion` | 是 | 新版本；必须大于 base；符合 semver |
| `changeClass` | 是 | `patch` / `minor` / `major` |
| `spec` | 是 | 完整新 spec；服务端做引用完整性校验 |
| `chapters` | 是 | 完整章节列表；新增章节必须复用同一 worldId |
| `notes` | 否 | 发布说明 |
| `dryRun` | 否 | 只校验/影响分析，不落盘 |

### 5.3 响应 201

```json
{
  "worldId": "world.rank-basin",
  "worldVersion": "1.1.0",
  "status": "staged",
  "specHash": "sha256:7c1e...",
  "changeClass": "minor",
  "diffSummary": {
    "added": { "regions": 1, "quests": 2, "activities": 3, "npcs": 1 },
    "updated": { "regions": 0, "quests": 0 },
    "removed": { "regions": 0, "quests": 0 },
    "breaking": false
  },
  "compatibility": {
    "minAppVersion": "0.1.0",
    "minStateVersion": "1.0",
    "backwardCompatible": true,
    "requiresMigration": false
  },
  "patchId": "patch.001",
  "links": {
    "patch": "/api/v1/worlds/world.rank-basin/patches/patch.001",
    "version": "/api/v1/worlds/world.rank-basin/versions/1.1.0"
  }
}
```

`dryRun=true` 返回 `200`，`status: "validated"`，不写文件。

### 5.4 错误

| 状态 | code | 触发 |
| --- | --- | --- |
| 403 | `forbidden` | 非作者/管理员 |
| 409 | `version_conflict` | `baseVersion` 不是当前版本 |
| 409 | `version_immutable` | 试图覆盖已存在版本 |
| 422 | `spec_invalid` | spec 结构/引用校验失败 |
| 422 | `chapter_world_mismatch` | 章节新增违反同 world 规则 |
| 422 | `breaking_change_requires_major` | 删除/重命名但 `changeClass` 不是 major |
| 429 | `rate_limited` | 发布过于频繁 |

---

## 6. GetWorldState

### 6.1 请求

```http
GET /api/v1/worlds/world.rank-basin/state?include=full
Authorization: Bearer <token>
If-None-Match: "rev-42-8d2f4a0c"
```

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `include` | 否 | `summary`（默认，裁剪事件/任务细节）或 `full` |
| `sinceRevision` | 否 | 只返回该 revision 之后的变更摘要（增量恢复） |

### 6.2 响应 200

```json
{
  "contract": "world-state",
  "stateVersion": "1.0",
  "identity": {
    "userId": "usr_demo-7f3c9a2e",
    "courseId": "course.linear-algebra",
    "worldId": "world.rank-basin",
    "chapterId": "chapter.01.rank-basin",
    "sessionId": "ses_01JQ8Z3K4M5N6P7Q8R9S0T1V2W"
  },
  "world": {
    "worldVersion": "1.0.0",
    "specHash": "sha256:2da170f8...",
    "specSchemaVersion": "world-spec/1.0"
  },
  "revision": 42,
  "parentRevision": 41,
  "updatedAt": "2026-12-06T09:41:18.000Z",
  "checksum": "sha256:8d2f4a0c...",
  "player": { "...": "见 world-state-schema.json" },
  "quests": [ { "questId": "quest.01.pivot-record", "status": "active" } ],
  "...": "完整对象见 world-state-schema.json"
}
```

### 6.3 响应头

```http
ETag: "rev-42-8d2f4a0c"
Cache-Control: private, no-cache
X-World-Version: 1.0.0
X-Spec-Hash: sha256:2da170f8...
```

### 6.4 错误

| 状态 | code | 触发 |
| --- | --- | --- |
| 304 | — | `If-None-Match` 命中 |
| 401 | `unauthenticated` | 无令牌 |
| 403 | `isolation_violation` | 访问他人状态 |
| 404 | `state_not_found` | 尚无存档；调用 `ResumeWorld` 新建 |
| 410 | `world_retired` | 世界已归档 |

---

## 7. SaveWorldState

### 7.1 请求

```http
PUT /api/v1/worlds/world.rank-basin/state
Authorization: Bearer <token>
If-Match: "rev-42-8d2f4a0c"
Idempotency-Key: 018f3c2c-...
Content-Type: application/json
```

```json
{
  "baseRevision": 42,
  "clientSeq": 118,
  "sessionId": "ses_01JQ8Z3K4M5N6P7Q8R9S0T1V2W",
  "saveReason": "exit",
  "state": {
    "contract": "world-state",
    "stateVersion": "1.0",
    "identity": { "...": "必须与令牌解析出的身份一致" },
    "world": { "worldVersion": "1.0.0", "specHash": "sha256:2da170f8...", "specSchemaVersion": "world-spec/1.0" },
    "revision": 42,
    "parentRevision": 41,
    "createdAt": "2026-12-05T21:10:00.000Z",
    "updatedAt": "2026-12-06T09:41:18.000Z",
    "checksum": "sha256:8d2f4a0c...",
    "save": { "lastReason": "exit", "lastSavedAt": "2026-12-06T09:41:18.000Z", "source": "client", "clientSeq": 118, "snapshotId": "snap_...", "journalOffset": 375 },
    "player": { "...": "完整" },
    "chapters": [],
    "buildings": [],
    "npcs": [],
    "quests": [],
    "activities": [],
    "inventory": { "items": [], "rewards": [] },
    "evidenceRefs": [],
    "worldEvents": [],
    "learningLinks": { "lastSyncedRevision": 42, "lastLearningRevision": 17, "pendingEventIds": [], "linkedQuestIds": [], "linkedActivityIds": [] },
    "flags": {},
    "stats": { "playTimeSeconds": 1840, "saveCount": 118, "sessionCount": 3, "lastPlayedAt": "2026-12-06T09:41:18.000Z" }
  }
}
```

### 7.2 响应 200

```json
{
  "revision": 43,
  "parentRevision": 42,
  "etag": "\"rev-43-1a2b3c4d\"",
  "checksum": "sha256:1a2b3c4d...",
  "updatedAt": "2026-12-06T09:41:20.000Z",
  "ack": {
    "clientSeq": 118,
    "journalOffset": 376
  },
  "warnings": [
    { "code": "player_position_clamped", "message": "位置超出当前区域边界，已夹取到最近安全点" }
  ]
}
```

### 7.3 服务端规则

1. `If-Match` 与 `baseRevision`（若提供）都必须匹配当前 revision；
2. `identity.userId` 必须等于令牌用户，`worldId` 必须等于路径；
3. `identity.courseId` 必须与 registry 中的绑定一致；
4. `world.specHash` 必须等于该 `worldVersion` 的 spec 哈希；
5. 客户端不能把 `revision` 改大或改小；服务端重算；
6. `checksum` 由服务端重算并覆盖；
7. 快照写入成功后才返回 200；
8. `saveReason` 枚举见 schema；`migration/recovery` 只能由服务端产生。

### 7.4 错误

| 状态 | code | 触发 |
| --- | --- | --- |
| 403 | `isolation_violation` | 身份不匹配 |
| 409 | `revision_conflict` | baseRevision 过期 |
| 409 | `session_conflict` | 会话租约被其他会话持有 |
| 409 | `state_migrated` | 世界已迁移，旧结构不可写 |
| 412 | `spec_hash_mismatch` | spec 哈希不一致 |
| 412 | `precondition_failed` | 缺 `If-Match` 且无 `baseRevision` |
| 413 | `payload_too_large` | 超过 512 KB |
| 422 | `validation_failed` | Schema/语义校验失败 |
| 429 | `rate_limited` | 写入过频 |
| 503 | `state_corrupt` | 存储损坏，拒绝覆盖 |

---

## 8. GetLearningProgress

### 8.1 请求

```http
GET /api/v1/learning/course.linear-algebra?chapterId=chapter.01.rank-basin&include=full
Authorization: Bearer <token>
If-None-Match: "lrev-17-1a3c5e7b"
```

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `courseId` | 是 | 路径参数 |
| `chapterId` | 否 | 只看某章节聚合 |
| `userId` | 否 | 仅 `author/admin/observer` 查询指定学生时使用；`owner` 只能读自己，传其他 `userId` 返回 `403 isolation_violation` |
| `include` | 否 | `summary`（默认）或 `full` |

### 8.2 响应 200

```json
{
  "contract": "learning-progress",
  "progressVersion": "1.0",
  "identity": {
    "userId": "usr_demo-7f3c9a2e",
    "courseId": "course.linear-algebra",
    "worldId": "world.rank-basin"
  },
  "course": {
    "contentVersion": "course-4ea24b4b9cf6b52c",
    "learningDesignId": "ld-a9a6332975cb",
    "chapterIds": ["chapter.01.rank-basin"]
  },
  "revision": 17,
  "updatedAt": "2026-12-06T09:41:20.000Z",
  "checksum": "sha256:1a3c5e7b...",
  "masteryModel": { "name": "beta-ewma", "version": "1.0.0", "params": { "priorAlpha": 2, "priorBeta": 2, "decayPerDay": 0.02 } },
  "knowledge": [
    { "knowledgePointId": "kp.rank-definition", "status": "mastered", "mastery": 0.82, "confidence": 0.74 }
  ],
  "objectives": [],
  "attempts": [],
  "errors": [],
  "hints": [],
  "experiments": [],
  "reviews": [],
  "time": { "totalSeconds": 1840, "byChapter": { "chapter.01.rank-basin": 1840 }, "byActivity": {}, "lastActiveAt": "2026-12-06T09:41:20.000Z", "sessionCount": 3 },
  "worldLinks": { "worldId": "world.rank-basin", "lastWorldStateRevision": 42, "linkedQuestIds": [], "linkedActivityIds": [], "lastSyncedAt": "2026-12-06T09:41:20.000Z" }
}
```

### 8.3 权限与错误

- `owner` 可读自己的；`author/admin` 可读课程聚合（不含其他学生明细，除非 `learning:read:cohort` 且脱敏）。教师/观察者读取指定学生必须显式带 `userId`，并校验该学生已选课；不得通过 `courseId` 枚举学生。
- `404 learning_not_found`：尚未创建；调用 `CreateWorld` 或 `ResumeWorld` 初始化。
- `403 isolation_violation`、`401 unauthenticated`、`304 not_modified`。

---

## 9. UpdateLearningProgress

### 9.1 用途

合并学习聚合。**不用于提交原始答题事件**（原始事件走 `POST /learning/{courseId}/events`）。服务端对掌握度、计数、复习计划有最终计算权；客户端提交的聚合只作为增量建议。

### 9.2 请求

```http
PUT /api/v1/learning/course.linear-algebra
Authorization: Bearer <token>
If-Match: "lrev-17-1a3c5e7b"
Idempotency-Key: 018f3c2d-...
```

```json
{
  "baseRevision": 17,
  "clientSeq": 22,
  "sessionId": "ses_01JQ8Z3K4M5N6P7Q8R9S0T1V2W",
  "mergeMode": "aggregate",
  "progress": {
    "knowledge": [
      {
        "knowledgePointId": "kp.row-ops-invariance",
        "mastery": 0.68,
        "confidence": 0.61,
        "exposures": 4,
        "correctCount": 3,
        "incorrectCount": 1,
        "hintCount": 2,
        "objectiveIds": ["goal.1", "goal.2"],
        "evidenceIds": ["ev.rank-record"]
      }
    ],
    "time": {
      "totalSeconds": 1840,
      "byChapter": { "chapter.01.rank-basin": 1840 },
      "byActivity": { "act.02.echelon-console": 978 },
      "sessionCount": 3
    }
  }
}
```

### 9.3 合并规则

| 字段 | 规则 |
| --- | --- |
| 计数器（exposures/correct/incorrect/hint） | 只增不减；服务端取 `max(client, server)` 并按事件重算 |
| `mastery/confidence` | 服务端用 `masteryModel` 重算；客户端值仅参考 |
| `evidenceIds` | 并集；不删除已有 |
| `attempts` | 只追加；按 `attemptId` 去重 |
| `errors` | 按 `errorTypeId + knowledgePointId` 聚合；`count` 取增量 |
| `reviews` | 只追加；不改历史结果 |
| `time` | 取增量累加；防重复按 `sessionId + clientSeq` |

### 9.4 响应 200

```json
{
  "revision": 18,
  "etag": "\"lrev-18-2b4d6f8a\"",
  "checksum": "sha256:2b4d6f8a...",
  "updatedAt": "2026-12-06T09:42:00.000Z",
  "ack": { "clientSeq": 22 },
  "recomputed": ["knowledge.mastery", "reviews.schedule"]
}
```

### 9.5 错误

`403 isolation_violation`、`409 revision_conflict`、`413 payload_too_large`（>1 MB）、`422 validation_failed`、`429 rate_limited`、`503 store_unavailable`。

---

## 10. SwitchWorld

### 10.1 请求

```http
POST /api/v1/worlds/world.rank-basin/switch
Authorization: Bearer <token>
Idempotency-Key: 018f3c2e-...
```

```json
{
  "targetWorldId": "world.newton-lab",
  "sessionId": "ses_01JQ8Z3K4M5N6P7Q8R9S0T1V2W",
  "saveCurrent": true,
  "client": { "platform": "windows", "appVersion": "0.1.0", "godotVersion": "4.7" }
}
```

### 10.2 响应 200

```json
{
  "from": {
    "worldId": "world.rank-basin",
    "savedRevision": 43,
    "savedAt": "2026-12-06T09:45:00.000Z"
  },
  "to": {
    "worldId": "world.newton-lab",
    "worldVersion": "1.0.0",
    "specHash": "sha256:...",
    "specUri": "/api/v1/worlds/world.newton-lab/versions/1.0.0/spec",
    "state": { "contract": "world-state", "revision": 8, "...": "完整状态" },
    "session": {
      "sessionId": "ses_01JQ8Z9A1B2C3D4E5F6G7H8J9K",
      "leaseExpiresAt": "2026-12-06T09:47:00.000Z",
      "heartbeatIntervalSeconds": 30
    },
    "migrationReport": {
      "required": false,
      "fromVersion": "1.0.0",
      "toVersion": "1.0.0",
      "appliedPatches": []
    }
  }
}
```

### 10.3 规则

1. 先保存当前世界；保存失败返回 `409 switch_blocked`，不得切换；
2. 关闭当前会话；
3. 目标世界必须属于同一 `userId` 且课程未归档；
4. 目标世界执行 `ResumeWorld` 同等逻辑（租约、迁移、恢复）；
5. 返回目标状态；不返回当前世界的完整状态（已保存）。

### 10.4 错误

| 状态 | code | 触发 |
| --- | --- | --- |
| 404 | `target_world_not_found` | 目标不存在 |
| 403 | `target_forbidden` | 未选课/无权限 |
| 409 | `switch_blocked` | 当前世界保存失败 |
| 409 | `session_conflict` | 目标世界有其他活跃会话 |
| 410 | `world_retired` | 目标已归档 |

---

## 11. ResumeWorld

### 11.1 请求

```http
POST /api/v1/worlds/world.rank-basin/resume
Authorization: Bearer <token>
Idempotency-Key: 018f3c2f-...
```

```json
{
  "sessionId": "ses_01JQ8Z3K4M5N6P7Q8R9S0T1V2W",
  "lastKnownRevision": 42,
  "mode": "resume",
  "takeover": false,
  "client": {
    "platform": "windows",
    "appVersion": "0.1.0",
    "godotVersion": "4.7",
    "buildHash": "godot-web-20261206"
  }
}
```

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `sessionId` | 否 | 上次会话；用于接管/恢复 |
| `lastKnownRevision` | 否 | 客户端本地 revision；用于增量/冲突提示 |
| `mode` | 否 | `resume`（默认）或 `new`（新会话，不删存档） |
| `takeover` | 否 | 为 true 时允许接管过期/其他会话租约（需二次确认） |
| `client` | 是 | 版本门禁依据 |

### 11.2 响应 200

```json
{
  "world": {
    "worldId": "world.rank-basin",
    "worldVersion": "1.0.0",
    "specSchemaVersion": "world-spec/1.0",
    "specHash": "sha256:2da170f8...",
    "specUri": "/api/v1/worlds/world.rank-basin/versions/1.0.0/spec"
  },
  "state": { "contract": "world-state", "revision": 42, "...": "完整状态" },
  "session": {
    "sessionId": "ses_01JQ8Z3K4M5N6P7Q8R9S0T1V2W",
    "leaseExpiresAt": "2026-12-06T09:47:00.000Z",
    "heartbeatIntervalSeconds": 30
  },
  "migrationReport": {
    "required": false,
    "fromVersion": "1.0.0",
    "toVersion": "1.0.0",
    "appliedPatches": [],
    "warnings": []
  },
  "pendingPatch": null,
  "recovered": false,
  "isNew": false,
  "serverTime": "2026-12-06T09:45:00.000Z",
  "clientCompatibility": {
    "minAppVersion": "0.1.0",
    "minGodotVersion": "4.7",
    "stateVersion": "1.0"
  }
}
```

### 11.3 迁移与恢复行为

| 情况 | 行为 |
| --- | --- |
| 无存档（该用户首次进入共享世界） | 按 spec 出生点创建 `WorldState` revision=1，同时创建空 `LearningProgress` revision=1；返回 `isNew:true` |
| 有 state 无 progress（旧数据/导入） | 补建空 progress，返回 `warnings:["learning_progress_initialized"]`；不覆盖已有 state |
| 存档版本 = 当前 | 直接返回 |
| 存档版本 < 当前 | 执行迁移链；先备份，失败返回 `422 migration_failed` + 报告 |
| 存档版本 > 当前（客户端回退） | 拒绝；`409 state_version_ahead`，提示升级客户端 |
| 租约被占用 | `409 session_conflict`；`takeover=true` 时接管并记录审计 |
| 上次异常退出 | `recovered:true`，返回重放后 revision + `skippedEvents` |
| 客户端过旧 | `412 client_outdated`，返回最低版本 |

### 11.4 错误

`401`、`403 isolation_violation`、`404 world_not_found`、`409 session_conflict`、`409 state_version_ahead`、`410 world_retired`、`412 client_outdated`、`422 migration_failed`、`503 state_corrupt`。

---

## 12. ApplyWorldPatch

### 12.1 用途

发布/回滚世界补丁，并调度存档迁移。**这是唯一会移动 `currentVersion` 的接口。**

### 12.2 请求

```http
POST /api/v1/worlds/world.rank-basin/patches
Authorization: Bearer <token>
Idempotency-Key: 018f3c30-...
```

```json
{
  "patchId": "patch.001",
  "fromVersion": "1.0.0",
  "toVersion": "1.1.0",
  "mode": "apply",
  "migrationPolicy": "lazy",
  "operations": [
    {
      "op": "add.entity",
      "targetType": "quest",
      "targetId": "quest.02.pivot-witness",
      "value": { "questId": "quest.02.pivot-witness", "title": "主元见证", "...": "完整任务" },
      "guard": { "requiresChapter": "chapter.02.echelon-core" }
    },
    {
      "op": "update.entity",
      "targetType": "npc",
      "targetId": "npc.alan",
      "changes": { "dialogueTopics": ["..."] },
      "guard": { "preserveRuntimeState": true }
    }
  ],
  "notes": "新增第二章，不修改既有任务"
}
```

回滚：

```json
{
  "patchId": "patch.002",
  "mode": "rollback",
  "rollbackTo": "1.0.0",
  "rollbackStateMode": "restore_pre_migration",
  "notes": "1.1.0 出现阻塞问题，回滚"
}
```

### 12.3 响应 202

```json
{
  "patchId": "patch.001",
  "status": "staged",
  "worldId": "world.rank-basin",
  "fromVersion": "1.0.0",
  "toVersion": "1.1.0",
  "impact": {
    "affectedUsers": 128,
    "referencedObjects": {
      "quests": ["quest.01.pivot-record"],
      "regions": ["region.pivot-gallery"],
      "npc": ["npc.cheng"]
    },
    "blockedOperations": [],
    "warnings": ["3 份存档仍停留在 quest.00，迁移将保留其状态"]
  },
  "migration": {
    "strategy": "lazy",
    "chain": ["1.0.0→1.0.1", "1.0.1→1.1.0"],
    "estimatedUsers": 128
  },
  "dryRun": false
}
```

`mode=dry_run` 返回 `200`，`status:"validated"`，包含 impact 与阻断项，不写文件、不移动指针。

### 12.4 规则

1. `fromVersion` 必须等于当前版本；`toVersion` 必须已通过 `UpdateWorld` 发布；
2. 补丁不允许直接设置玩家位置、不允许删除仍被存档引用的对象；
3. 影响分析发现阻塞项时返回 `422 patch_blocked`，不发布；
4. `migrationPolicy=lazy`：玩家下次 `ResumeWorld` 迁移；`eager`：后台任务批量迁移；
5. 发布后写 audit、移动 `currentVersion`、失效 manifest 缓存；
6. 回滚不得删除 LearningProgress；`restore_pre_migration` 只恢复 WorldState。

### 12.5 错误

| 状态 | code | 触发 |
| --- | --- | --- |
| 403 | `forbidden` | 无 `world:publish` 权限 |
| 404 | `version_not_found` | toVersion 未发布 |
| 409 | `patch_conflict` | patchId 已存在/fromVersion 不是当前 |
| 422 | `patch_invalid` | 操作结构错误 |
| 422 | `referenced_object` | 删除仍被存档引用的对象 |
| 422 | `patch_blocked` | 影响分析有阻断项 |
| 422 | `migration_failed` | 干跑迁移失败 |
| 429 | `rate_limited` | 发布过频 |

---

## 13. GetWorldVersion

### 13.1 请求

```http
GET /api/v1/worlds/world.rank-basin/versions/1.0.0
Authorization: Bearer <token>
```

### 13.2 响应 200

```json
{
  "worldId": "world.rank-basin",
  "worldVersion": "1.0.0",
  "status": "current",
  "changeClass": "patch",
  "specSchemaVersion": "world-spec/1.0",
  "specHash": "sha256:2da170f8f685be7c8afc6a29332b96627f95a159f381140b498d306dea092094",
  "specUri": "/api/v1/worlds/world.rank-basin/versions/1.0.0/spec",
  "createdAt": "2026-12-05T20:00:00.000Z",
  "createdBy": "service.world-pipeline",
  "compatibility": {
    "minAppVersion": "0.1.0",
    "minStateVersion": "1.0",
    "backwardCompatible": true
  },
  "migrations": [
    { "from": "0.9.0", "to": "1.0.0", "adapter": "migrate-0.9-to-1.0", "required": false }
  ],
  "rollbackable": true,
  "stats": {
    "usersOnVersion": 128,
    "usersPendingMigration": 3
  }
}
```

### 13.3 错误

`404 version_not_found`、`410 version_retired`、`403 forbidden`。

---

## 14. 补充接口

### 14.1 `POST /api/v1/worlds/{worldId}/state/events`

增量世界事件，S0 主通道。

```json
{
  "sessionId": "ses_...",
  "baseRevision": 42,
  "clientSeq": 119,
  "events": [
    {
      "eventId": "evt_01JQ8Z6E5F7G9H1J2K3M4N5P6Q",
      "type": "quest.objective_completed",
      "at": "2026-12-06T09:41:18.000Z",
      "payload": { "questId": "quest.01.pivot-record", "objective": "submit" }
    }
  ]
}
```

响应：

```json
{
  "ackSeq": 119,
  "revision": 43,
  "appliedEventIds": ["evt_01JQ8Z6E5F7G9H1J2K3M4N5P6Q"],
  "duplicates": []
}
```

限制：单批 ≤ 100 条 / 64 KB；`eventId` 30 天去重；`clientSeq` 必须单调。

### 14.2 `POST /api/v1/learning/{courseId}/events`

增量学习事件（attempt、hint、error、time、experiment）。

```json
{
  "sessionId": "ses_...",
  "worldId": "world.rank-basin",
  "baseRevision": 17,
  "clientSeq": 23,
  "events": [
    {
      "eventId": "lev_01JQ8Z6C1D3E5F7G9H1J2K3M4N",
      "type": "attempt.completed",
      "at": "2026-12-06T09:41:18.000Z",
      "attempt": {
        "attemptId": "att_01JQ8Z6B9C1D3E5F7G9H1J2K3M",
        "activityId": "act.02.echelon-console",
        "result": "completed",
        "score": 1,
        "durationSeconds": 978,
        "hintCount": 2,
        "errorTypeIds": ["err.zero-scale"],
        "evaluationRef": "eval-05feb56c-ef3d-42ce-a6ac-48ba16e7e767",
        "verified": true
      }
    }
  ]
}
```

响应 `{ackSeq, revision, appliedEventIds, recomputed}`。服务端负责掌握度重算与 attempt 落盘；客户端不得直接改掌握度。

### 14.3 `POST /api/v1/sessions/{sessionId}/heartbeat`

```json
{ "clientSeq": 119, "status": "active" }
```

响应 `{sessionId, leaseExpiresAt, serverTime}`；租约过期返回 `409 session_expired`。

### 14.4 `POST /api/v1/sessions/{sessionId}/close`

```json
{ "reason": "exit", "lastRevision": 43 }
```

响应 `204`；重复关闭幂等。

### 14.5 `GET /api/v1/worlds`

世界列表（切换器/课程目录）：

```json
{
  "worlds": [
    {
      "worldId": "world.rank-basin",
      "courseId": "course.linear-algebra",
      "title": "秩域 · 主元盆地",
      "currentVersion": "1.0.0",
      "lastPlayedAt": "2026-12-06T09:41:18.000Z",
      "progress": 0.62,
      "chapterId": "chapter.01.rank-basin",
      "status": "active"
    }
  ],
  "nextCursor": null
}
```

### 14.6 `GET /api/v1/worlds/{worldId}/versions/{worldVersion}/spec`

返回不可变 WorldSpec：

```http
Cache-Control: public, max-age=31536000, immutable
ETag: "sha256-2da170f8f685be7c8afc6a29332b96627f95a159f381140b498d306dea092094"
```

支持 `If-None-Match` → `304`。

---

## 15. 完整调用序列（创建 → 退出 → 重进 → 更新）

```text
1. POST /worlds                                  → 201 worldId/worldVersion/state/learning/session
2. POST /worlds/{worldId}/resume                  → 200 state + spec + session
3. GET  /worlds/{worldId}/versions/{v}/spec      → 200 WorldSpec（可缓存）
4. POST /worlds/{worldId}/state/events            → 200 ack（任务/活动）
5. POST /learning/{courseId}/events               → 200 ack（attempt/hint）
6. PUT  /worlds/{worldId}/state                   → 200 revision+1（退出快照）
7. POST /sessions/{sessionId}/close               → 204
8. POST /worlds/{worldId}/resume                  → 200 恢复
9. POST /worlds/{worldId}/switch                  → 200 目标世界
10. POST /worlds/{worldId}/versions               → 201 新版本 staged
11. POST /worlds/{worldId}/patches                → 202 发布/迁移
12. GET  /worlds/{worldId}/versions/{v}           → 200 版本/兼容/迁移链
```

---

## 16. 错误处理建议（客户端）

| 场景 | 客户端策略 |
| --- | --- |
| `401` | 清理本地令牌，跳登录；保留 outbox |
| `403 isolation_violation` | 停止重试，提示无权限；记录 requestId |
| `409 revision_conflict` | 拉取最新状态，合并本地未确认事件，重新提交 |
| `409 session_conflict` | 提示“其他设备正在游玩”；用户确认后 `takeover=true` |
| `409 state_migrated` | 重新 `ResumeWorld`，丢弃旧结构的内存状态 |
| `412 client_outdated` | 阻止进入，提示升级客户端 |
| `413` | 拆分事件批；全量状态改用 `state/events` 增量 |
| `422 migration_failed` | 停在安全菜单，展示迁移报告，联系管理员 |
| `429` | 按 `Retry-After` 指数退避；S0 重试优先 |
| `503 state_corrupt` | 禁止写入；提示联系支持；不要自动新建存档 |

---

## 17. 与现有接口的兼容

| 现有接口 | 关系 |
| --- | --- |
| `POST /api/learning-evaluation` | 继续可用；新持久层通过导入脚本/桥接把记录转为 `LearningProgress.attempt`，不改变原接口 |
| `GET /api/latest` | 不变；仍返回最近一次生成结果 |
| `POST /api/classroom` | 不变；生成后可调用 `CreateWorld` 注册世界 |
| `GET /api/health` | 不变；新增 `/api/v1/health` 可返回持久层状态（可选） |

**不改变**任何现有 `/api/*` 请求/响应；`/api/v1/*` 为新增命名空间。

---

## 18. 验收清单

- [ ] 11 个主接口全部有请求/响应示例、权限、错误码；
- [ ] 所有写接口都有 CAS 或幂等策略；
- [ ] 所有读接口支持 ETag/304；
- [ ] 跨用户/跨世界访问均返回 `403 isolation_violation`；
- [ ] `SwitchWorld` 保存失败时不切换；
- [ ] `ResumeWorld` 覆盖新建、恢复、迁移、租约冲突、客户端过旧；
- [ ] `ApplyWorldPatch` 支持 dry-run、apply、rollback；
- [ ] 错误码与 `save-policy.md`、`version-migration.md` 一致；
- [ ] 示例字段与三份 JSON Schema 一致。
