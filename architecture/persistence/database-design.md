# 数据存储设计（Database Design）

> 文档版本：1.0　|　适用：WorldSpec / WorldState / LearningProgress / Asset / Cache　|　状态：设计冻结
> **前提（实测）**：当前后端是 Node.js 原生 `http`、零运行时依赖、JSON 文件存储；没有数据库、没有 ORM、没有用户系统。本设计**不引入新数据库**：默认文件存储；SQLite/PostgreSQL 只作为有触发条件的可选适配器，DDL 仅作预案。

---

## 1. 存储分层结论

| 数据类型 | 默认物理形态 | 逻辑形态 | 为什么 |
| --- | --- | --- | --- |
| 关系型元数据 | JSON 注册表 + 目录索引 | 关系表（course/world/version/chapter/patch/identity/session） | 需要唯一约束、外键、按世界/用户查询；当前量小，文件可承载 |
| JSON 世界文件 | `world-spec.json` 不可变快照 | 文档 | 150 KB 级、整读整写、按版本寻址；不适合拆表 |
| 用户游戏状态 | `state.json` + `revisions/*.json` + `journal/*.jsonl` | 文档 + 追加日志 | 频繁整读、按 revision 快照、需要回滚 |
| 用户学习记录 | `progress.json` + `attempts/*.json` + `events/*.jsonl` | 文档 + 不可变记录 | 聚合读多、attempt 只追加、需长期保留 |
| 资产文件 | `godot-client/assets` / 对象存储 | 二进制对象 | 体积大、共享、内容寻址；绝不能塞进用户存档 |
| 缓存 | 进程 LRU（未来 Redis） | 键值 | 读加速，可丢弃 |
| 审计/事件 | JSONL 按月分片 | 追加表 | 只追加、按时间归档 |

**一句话**：关系型只存“指针和约束”，JSON 存“世界与状态文档”，对象存储存“资产”，缓存只做加速。任何用户存档都不复制资产。

---

## 2. 当前文件存储布局

```text
world-design-app/data/persistence/
├── registry/
│   ├── courses.json                  # { courseId: { worldId, title, status, chapterIds } }
│   ├── worlds.json                   # { worldId: { courseId, currentVersion, status, ownerUserId } }
│   └── object-ref-index.json         # 可选：objectId -> [userId]（大规模时改表）
├── worlds/<worldId>/
│   ├── registry.json                 # 世界级注册：courseId / owner / status（非用户）
│   ├── manifest.json                 # 版本列表、当前版本、章节、兼容矩阵
│   ├── specs/<worldVersion>/
│   │   ├── world-spec.json           # 不可变快照
│   │   └── meta.json                 # specHash、schema、changeClass、createdBy、createdAt
│   ├── patches/<patchId>.json        # WorldPatch 文档
│   ├── migrations/<migrationId>.json # 世界级迁移记录
│   └── backups/<timestamp>/          # 发布前备份
├── users/<userId>/worlds/<worldId>/
│   ├── identity.json                 # 六元身份 + 当前会话绑定（每用户）
│   ├── state.json                    # 最新 WorldState 快照
│   ├── revisions/
│   │   ├── rev-000042.json           # 周期快照（可选 gzip）
│   │   └── pre-migration-1.0.0-20261206T101000Z.json
│   ├── journal/
│   │   └── 2026-12.jsonl             # 追加事件
│   └── sessions/<sessionId>.json
├── users/<userId>/learning/<courseId>/
│   ├── progress.json                 # LearningProgress 聚合
│   ├── attempts/<attemptId>.json     # 不可变 attempt
│   ├── events/2026-12.jsonl          # 学习事件
│   └── reviews.json                  # 复习计划（也可并入 progress）
├── assets/
│   ├── manifests/<manifestHash>.json
│   └── objects/<sha256>.<ext>        # 可选；当前复用 godot-client/assets
├── idempotency/<userId>/<key>.json   # 24h 幂等结果
├── locks/<userId>__<worldId>.lock    # 跨进程锁
└── audit/2026-12.jsonl               # 审计
```

### 2.1 文件命名

| 文件 | 命名 | 说明 |
| --- | --- | --- |
| 世界 spec | `specs/<semver>/world-spec.json` | 版本目录不可变 |
| 状态快照 | `state.json` / `revisions/rev-000042.json` | 6 位补零，便于排序 |
| 迁移前备份 | `pre-migration-<fromVersion>-<ISO>.json` | 只增不删 |
| journal | `journal/YYYY-MM.jsonl` | 按月分片 |
| attempt | `attempts/<attemptId>.json` | 不可变 |
| 幂等 | `idempotency/<userId>/<sha256(key)>.json` | 不直接用原始 key 做文件名 |

### 2.2 原子写协议

```text
1. acquire in-process mutex (isolationKey)
2. acquire cross-process lock file (wx, pid + timestamp, 30s stale)
3. write <target>.tmp.<pid>.<rand>
4. fsync(file)
5. rename(tmp, target)          # Windows 失败重试 3 次
6. fsync(dir)                  # 尽力而为
7. release lock
```

- 退出保存：`fsync` 立即执行；自动保存：200 ms 组提交。
- 每次写前保留 `target.bak`；读取失败回退。
- `checksum` 写入文档；读取时重算。

### 2.3 校验和规范化

```text
canonicalJSON(value):
  - 对象键按字典序排序
  - 数组保持顺序
  - 去除 undefined / 不写 NaN
  - 字符串 UTF-8，不转义非 ASCII
  - 不包含 checksum 字段本身
checksum = "sha256:" + hex(sha256(canonicalJSON(document without checksum)))
```

---

## 3. 逻辑关系模型

```mermaid
erDiagram
  COURSE_WORLD ||--|| WORLD : binds
  WORLD ||--o{ WORLD_VERSION : publishes
  WORLD ||--o{ WORLD_CHAPTER : contains
  WORLD ||--o{ WORLD_PATCH : receives
  WORLD_PATCH ||--o{ PATCH_APPLICATION : applies
  USER_IDENTITY }o--|| WORLD : owns
  USER_IDENTITY ||--o{ WORLD_STATE : has
  WORLD_STATE ||--o{ WORLD_STATE_REVISION : snapshots
  WORLD_STATE ||--o{ WORLD_EVENT : emits
  WORLD_STATE ||--o{ SESSION : opens
  USER_IDENTITY ||--o{ LEARNING_PROGRESS : learns
  LEARNING_PROGRESS ||--o{ LEARNING_ATTEMPT : records
  LEARNING_PROGRESS ||--o{ LEARNING_ERROR : aggregates
  LEARNING_PROGRESS ||--o{ LEARNING_REVIEW : schedules
  WORLD_VERSION ||--o{ ASSET_MANIFEST : references
  ASSET_MANIFEST ||--o{ ASSET_OBJECT : contains
```

> `USER_IDENTITY` 是持久层内部映射，不是账号表；账号/密码/令牌由现有或未来用户系统负责，本层只存 `userId`。

---

## 4. 逻辑表定义

### 4.1 世界与版本

#### `course_world`

| 列 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `course_id` | text | PK | `course.linear-algebra` |
| `world_id` | text | UNIQUE, NOT NULL | 1:1 绑定 |
| `owner_user_id` | text | NOT NULL | 创建者/所有者 |
| `title` | text | NOT NULL | 课程标题 |
| `content_version` | text | NULL | 现有 `course-...` 指纹 |
| `learning_design_id` | text | NULL | `ld-...` |
| `status` | text | CHECK | active/archived |
| `created_at` | timestamptz | NOT NULL | |
| `updated_at` | timestamptz | NOT NULL | |

索引：`UNIQUE(world_id)`、`INDEX(owner_user_id)`。

#### `world`

| 列 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `world_id` | text | PK | `world.rank-basin` |
| `course_id` | text | FK → course_world | |
| `title` | text | NOT NULL | |
| `spec_schema_version` | text | NOT NULL | `world-spec/1.0` |
| `current_version` | text | NOT NULL | 可移动指针 |
| `status` | text | CHECK | active/deprecated/archived |
| `created_at` | timestamptz | NOT NULL | |
| `updated_at` | timestamptz | NOT NULL | |

索引：`INDEX(course_id)`、`INDEX(status)`。

#### `world_version`

| 列 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `world_id` | text | PK part | |
| `world_version` | text | PK part | semver |
| `spec_schema_version` | text | NOT NULL | |
| `spec_hash` | text | NOT NULL | `sha256:...` |
| `spec_uri` | text | NOT NULL | 文件/对象地址 |
| `change_class` | text | CHECK | patch/minor/major |
| `status` | text | CHECK | staged/current/superseded/retired |
| `compatibility` | jsonb | NULL | minAppVersion/minStateVersion |
| `created_at` | timestamptz | NOT NULL | |
| `created_by` | text | NOT NULL | |

主键：`(world_id, world_version)`；索引：`UNIQUE(spec_hash)`、`INDEX(world_id, status)`。

#### `world_chapter`

| 列 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `world_id` | text | PK part | |
| `chapter_id` | text | PK part | `chapter.01...` |
| `title` | text | NOT NULL | |
| `ordinal` | int | NOT NULL | |
| `status` | text | CHECK | locked/available/active/completed |
| `region_ids` | jsonb | NOT NULL | 数组 |
| `quest_ids` | jsonb | NOT NULL | 数组 |
| `unlock_rule` | jsonb | NOT NULL | 解锁条件 |
| `added_in_version` | text | NOT NULL | |

主键：`(world_id, chapter_id)`；索引：`INDEX(world_id, ordinal)`。

#### `world_patch`

| 列 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `patch_id` | text | PK | `patch.001` |
| `world_id` | text | NOT NULL | |
| `from_version` | text | NOT NULL | |
| `to_version` | text | NOT NULL | |
| `change_class` | text | CHECK | patch/minor/major |
| `status` | text | CHECK | staged/applied/rolled_back/failed |
| `operations` | jsonb | NOT NULL | 语义操作 |
| `migrations` | jsonb | NULL | 迁移链 |
| `impact` | jsonb | NULL | 影响报告 |
| `created_at` | timestamptz | NOT NULL | |
| `applied_at` | timestamptz | NULL | |

索引：`INDEX(world_id, status)`、`UNIQUE(world_id, from_version, to_version)`。

#### `patch_application`

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `application_id` | text PK | |
| `patch_id` | text FK | |
| `world_id` | text | |
| `status` | text | queued/running/success/partial/failed |
| `impact` | jsonb | 受影响用户、阻断项 |
| `started_at` / `completed_at` | timestamptz | |
| `report` | jsonb | 汇总报告 |

### 4.2 身份、状态、会话

#### `user_identity`

| 列 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `user_id` | text | PK part | `usr_...` |
| `world_id` | text | PK part | |
| `course_id` | text | NOT NULL | |
| `role` | text | CHECK | owner/collaborator/observer/service |
| `status` | text | CHECK | active/archived/deleted |
| `isolation_key` | text | UNIQUE | `userId::worldId` |
| `created_at` / `updated_at` | timestamptz | |

主键：`(user_id, world_id)`；索引：`INDEX(world_id)`、`INDEX(course_id, user_id)`。

#### `world_state`

| 列 | 类型 | 约束 | 说明 |
| --- | --- | --- | --- |
| `user_id` | text | PK part | |
| `world_id` | text | PK part | |
| `revision` | bigint | NOT NULL | 单调递增 |
| `state_version` | text | NOT NULL | |
| `world_version` | text | NOT NULL | 存档基于的世界版本 |
| `spec_hash` | text | NOT NULL | |
| `payload` | jsonb | NOT NULL | 完整 WorldState |
| `checksum` | text | NOT NULL | |
| `updated_at` | timestamptz | NOT NULL | |

主键：`(user_id, world_id)`；索引：`INDEX(world_id, updated_at)`、`INDEX(world_version)`。

> 大文档可拆 `payload_uri` 指向对象存储；DB 只存元数据。当前 512 KB 以内直接 JSON。

#### `world_state_revision`

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `user_id` / `world_id` / `revision` | PK | |
| `reason` | text | autosave/exit/migration/... |
| `payload_uri` | text | 快照文件/对象 |
| `checksum` | text | |
| `created_at` | timestamptz | |

索引：`INDEX(user_id, world_id, created_at)`。

#### `world_event`

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `event_id` | text PK | 客户端 ULID |
| `user_id` / `world_id` | text | |
| `session_id` | text | |
| `seq` | bigint | 服务端分配 |
| `type` | text | quest.* / activity.* |
| `payload` | jsonb | 事件体 |
| `at` | timestamptz | 客户端时间，仅参考 |
| `created_at` | timestamptz | 服务端时间 |

索引：`UNIQUE(user_id, world_id, seq)`、`INDEX(user_id, world_id, created_at)`。

#### `session`

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `session_id` | text PK | |
| `user_id` / `world_id` | text | |
| `status` | text | active/idle/closed/expired |
| `client` | jsonb | platform/appVersion/godotVersion |
| `started_at` / `last_heartbeat_at` / `lease_expires_at` / `ended_at` | timestamptz | |
| `resume_count` | int | |

索引：`INDEX(user_id, world_id, status)`、`INDEX(lease_expires_at)`。

### 4.3 学习

#### `learning_progress`

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `user_id` / `course_id` | PK | |
| `world_id` | text | |
| `revision` | bigint | |
| `progress_version` | text | |
| `payload` | jsonb | 聚合 |
| `checksum` | text | |
| `updated_at` | timestamptz | |

主键：`(user_id, course_id)`；索引：`INDEX(user_id, updated_at)`。

#### `learning_attempt`

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `attempt_id` | text PK | |
| `user_id` / `course_id` | text | |
| `world_id` | text | |
| `activity_id` | text | |
| `quest_id` / `chapter_id` | text | |
| `session_id` | text | |
| `result` | jsonb | 结算摘要/评估 |
| `evaluation_ref` | text | 现有 eval-ID |
| `verified` | boolean | |
| `created_at` | timestamptz | |

索引：`INDEX(user_id, course_id, created_at)`、`INDEX(activity_id)`。

#### `learning_error`

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `id` | text PK | |
| `user_id` / `course_id` | text | |
| `knowledge_point_id` | text | |
| `error_type_id` | text | |
| `count` | int | |
| `first_at` / `last_at` | timestamptz | |
| `resolved` | boolean | |

唯一：`(user_id, course_id, knowledge_point_id, error_type_id)`。

#### `learning_review`

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `review_id` | text PK | |
| `user_id` / `course_id` | text | |
| `knowledge_point_id` | text | |
| `scheduled_at` / `completed_at` | timestamptz | |
| `result` | text | pass/partial/fail |
| `interval_days` | int | |
| `ease_factor` | numeric | |

索引：`INDEX(user_id, course_id, scheduled_at)`。

### 4.4 资产、幂等、审计、引用

#### `asset_manifest`

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `manifest_hash` | text PK | `sha256:...` |
| `uri` | text | manifest 文件 |
| `payload` | jsonb | 资产清单 |
| `created_at` | timestamptz | |

#### `asset_object`

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `asset_id` | text PK part | `env.wall-low-01` |
| `content_hash` | text PK part | `sha256:...` |
| `uri` | text | 对象存储/静态路径 |
| `bytes` | bigint | |
| `mime` | text | model/gltf-binary |
| `license` | text | CC0 等 |
| `manifest_hash` | text FK | |

主键：`(asset_id, content_hash)`；索引：`INDEX(content_hash)`。

#### `object_ref_index`

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `world_id` / `object_type` / `object_id` | PK part | 被引用对象 |
| `user_id` | PK part | 引用者 |
| `ref_type` | text | quest/activity/player/evidence |
| `updated_at` | timestamptz | |

用途：补丁删除前的引用扫描。文件存储阶段可先用 `registry/object-ref-index.json`，规模大时改此表。

#### `idempotency_key`

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `user_id` / `key` | PK | |
| `request_hash` | text | 防同键不同体 |
| `response_status` | int | |
| `response_body` | jsonb | |
| `expires_at` | timestamptz | 24h |

#### `audit_log`

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `audit_id` | text PK | |
| `user_id` / `world_id` | text | |
| `action` | text | world.create/patch.apply/rollback/... |
| `target` | text | |
| `detail` | jsonb | |
| `at` | timestamptz | |

索引：`INDEX(world_id, at)`、`INDEX(user_id, at)`。

#### `world_migration`

| 列 | 类型 | 说明 |
| --- | --- | --- |
| `migration_id` | text PK | |
| `world_id` / `user_id` | text | |
| `from_version` / `to_version` | text | |
| `status` | text | running/success/failed |
| `report` | jsonb | 变更/警告/跳过 |
| `started_at` / `completed_at` | timestamptz | |

---

## 5. 关系型 vs JSON vs 对象 vs 缓存

| 数据 | 关系型 | JSON 文件 | 对象存储 | 缓存 |
| --- | --- | --- | --- | --- |
| 课程/世界绑定 | ✅ 主表 | 注册表镜像 | — | 5 min |
| WorldSpec 内容 | 只存元数据/哈希 | ✅ 不可变快照 | 可选（大 spec） | 长期 |
| 章节绑定 | ✅ 行 | manifest 镜像 | — | 随 manifest |
| WorldState 最新 | 元数据 + 可选 payload | ✅ 主存储 | 大文档可选 | 30 s |
| WorldState 历史 | ✅ 索引 | ✅ 快照文件 | ✅ 冷备 | 否 |
| 世界事件 | ✅ 追加行 | ✅ JSONL | 冷归档 | 否 |
| LearningProgress | 元数据 | ✅ 聚合文档 | — | 60 s |
| attempt | ✅ 行 | ✅ 不可变 JSON | 可选 | 短期 |
| 资产 | ✅ 元数据 | manifest | ✅ 二进制 | CDN |
| 幂等 | ✅ 行/文件 | ✅ | — | 短期 |
| 审计 | ✅ 行 | ✅ JSONL | — | 否 |

**禁止**：

- 把 GLB/贴图/音频存进 `world_state.payload`；
- 把完整 attempt 事件塞进 `learning_progress.payload`；
- 把 WorldSpec 拆成逐对象表（导致版本快照不可复现）；
- 把用户状态只存缓存（缓存不是事实源）。

---

## 6. 可选 SQLite 方案（P1，当前不启用）

适用：单机、日活 5,000–50,000、需要事务/索引；Node 22 内置 `node:sqlite`，无需 npm 依赖。

### 6.1 配置

```sql
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
```

### 6.2 核心 DDL（节选）

```sql
CREATE TABLE course_world (
  course_id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL UNIQUE,
  owner_user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  content_version TEXT,
  learning_design_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('active','archived')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE world (
  world_id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES course_world(course_id),
  title TEXT NOT NULL,
  spec_schema_version TEXT NOT NULL,
  current_version TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','deprecated','archived')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE world_version (
  world_id TEXT NOT NULL REFERENCES world(world_id),
  world_version TEXT NOT NULL,
  spec_schema_version TEXT NOT NULL,
  spec_hash TEXT NOT NULL,
  spec_uri TEXT NOT NULL,
  change_class TEXT NOT NULL CHECK (change_class IN ('patch','minor','major')),
  status TEXT NOT NULL CHECK (status IN ('staged','current','superseded','retired')),
  compatibility TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  PRIMARY KEY (world_id, world_version)
) STRICT;

CREATE TABLE world_state (
  user_id TEXT NOT NULL,
  world_id TEXT NOT NULL REFERENCES world(world_id),
  revision INTEGER NOT NULL,
  state_version TEXT NOT NULL,
  world_version TEXT NOT NULL,
  spec_hash TEXT NOT NULL,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  checksum TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, world_id)
) STRICT;

CREATE TABLE learning_progress (
  user_id TEXT NOT NULL,
  course_id TEXT NOT NULL,
  world_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  progress_version TEXT NOT NULL,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  checksum TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, course_id)
) STRICT;

CREATE INDEX idx_world_state_world ON world_state(world_id, updated_at);
CREATE INDEX idx_learning_user ON learning_progress(user_id, updated_at);
```

### 6.3 并发

- SQLite 单写者：用 `BEGIN IMMEDIATE` 包住“读当前 revision → CAS → 写新 revision”；
- WAL 允许并发读；
- 写事务保持短（< 50 ms），大 payload 走文件/对象；
- 多进程写同一 SQLite 需共享文件锁；不建议多实例。

### 6.4 容量

- 单库建议 < 50 GB；状态 512 KB × 100k ≈ 50 GB，接近上限；
- 超过则拆库（按 worldId 哈希）或升级 PostgreSQL；
- JSON1 可用时用 `json_extract(payload, '$.revision')` 做校验/查询，但不要在大文档上建表达式索引。

---

## 7. 可选 PostgreSQL 方案（P2，当前不启用）

适用：多实例、跨区、行级安全、审计合规。

### 7.1 类型与索引

```sql
CREATE TABLE world_state (
  user_id text NOT NULL,
  world_id text NOT NULL,
  revision bigint NOT NULL,
  state_version text NOT NULL,
  world_version text NOT NULL,
  spec_hash text NOT NULL,
  payload jsonb NOT NULL,
  checksum text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, world_id)
);

CREATE INDEX idx_world_state_world ON world_state (world_id, updated_at DESC);
CREATE INDEX idx_world_state_version ON world_state (world_version);
```

- `jsonb` 不建 GIN 索引，除非确实按 payload 内字段查询；
- 大 payload > 1 MB 建议拆 `payload_uri`，DB 只存元数据；
- `world_event` 按月分区：

```sql
CREATE TABLE world_event (
  event_id text NOT NULL,
  user_id text NOT NULL,
  world_id text NOT NULL,
  session_id text NOT NULL,
  seq bigint NOT NULL,
  type text NOT NULL,
  payload jsonb NOT NULL,
  at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, created_at)
) PARTITION BY RANGE (created_at);
```

### 7.2 行级安全（RLS）

```sql
ALTER TABLE world_state ENABLE ROW LEVEL SECURITY;

CREATE POLICY world_state_owner ON world_state
  USING (user_id = current_setting('app.user_id', true))
  WITH CHECK (user_id = current_setting('app.user_id', true));

ALTER TABLE learning_progress ENABLE ROW LEVEL SECURITY;

CREATE POLICY learning_owner ON learning_progress
  USING (user_id = current_setting('app.user_id', true))
  WITH CHECK (user_id = current_setting('app.user_id', true));
```

- 服务端连接后执行 `SET app.user_id = ...`；
- 管理员/教师读取走单独只读角色 + 视图，不用 owner 连接；
- 禁止应用层拼接 SQL 绕过 RLS。

### 7.3 事务边界

```text
BEGIN;
  SELECT revision FROM world_state WHERE user_id=$1 AND world_id=$2 FOR UPDATE;
  -- 校验 baseRevision
  UPDATE world_state SET revision=$3, payload=$4, checksum=$5, updated_at=now()
   WHERE user_id=$1 AND world_id=$2 AND revision=$old;
  INSERT INTO world_state_revision(...);
COMMIT;
```

- 用 `FOR UPDATE` 或 `UPDATE ... WHERE revision=$old` 做 CAS；
- 事件追加与状态快照可在同一事务；
- 学习账本与世界状态**不跨库事务**；用 `learningEventId` 最终一致。

---

## 8. 资产与对象存储

### 8.1 当前

- `godot-client/assets/models/*.glb`；
- `godot-client/data/asset-manifest.json`（约 135 KB）；
- `WorldSpec.assetReferences[]` 只存 `assetId`；
- `WorldAdapter.get_asset_path(assetId)` 解析到 `res://assets/models/<slug>.glb`。

### 8.2 目标

```text
asset_manifest (manifestHash, version)
  └── asset_object (assetId, contentHash, uri, bytes, mime, license)
```

- 内容寻址：`sha256` 作为对象键；
- 同一模型被多门课程引用，只存一份；
- 世界版本只引用 `manifestHash + assetId`；
- 客户端按 `specHash` 校验 spec，按 `manifestHash` 校验资产清单。

### 8.3 对象存储迁移条件

| 条件 | 动作 |
| --- | --- |
| 资产 > 10 GB | 迁移到 S3/MinIO |
| 多区域部署 | 前置 CDN |
| 需要签名 URL | 对象存储直链 + 短期签名 |
| 本地磁盘 < 20% | 先清理未引用对象，再迁移 |

**不迁移**：用户存档、学习账本、JSON spec（这些继续走文件/DB）。

---

## 9. 缓存数据

| 缓存 | 内容 | 位置 | TTL |
| --- | --- | --- | --- |
| L1 immutable | spec、asset manifest、attempt | 进程 LRU 64 MB | ∞ / LRU |
| L1 mutable | state、learning、identity、manifest | 进程 LRU 64 MB | 30–600 s |
| L2 CDN | spec、静态资产 | CDN/HTTP | 1 年 immutable |
| L2 Redis（可选） | state/learning/session | Redis | 同 L1 |
| 客户端 | spec 文件、lastRevision、outbox | `user://` | 本地 |

详见 `cache-strategy.md`。缓存数据**不入库、不备份**，可随时重建。

---

## 10. 容量估算

假设：100,000 用户 × 平均 5 门课程 = 500,000 个 `(user, world)`。

| 数据 | 单份估算 | 数量 | 小计 |
| --- | --- | --- | --- |
| WorldSpec | 150 KB | 1,000 世界 × 5 版本 | 750 MB |
| WorldState 最新 | 40 KB | 500,000 | 20 GB |
| WorldState 快照（20 份） | 40 KB | 10,000,000 | 400 GB（可压缩/分层） |
| LearningProgress | 80 KB | 500,000 | 40 GB |
| attempt | 5 KB | 10,000,000 | 50 GB |
| journal | 1 KB/事件 | 100,000,000 | 100 GB（90 天热） |
| 资产 | — | — | 5–20 GB |
| 索引/审计 | — | — | 20 GB |

**结论**：

- 文件存储适合单机 MVP；快照保留 20 份会快速膨胀，实际按“最近 20 + 每日 7 + 每周 4”分层，冷快照压缩/对象存储。
- SQLite 适合 < 50 GB 热数据；超过用 PostgreSQL。
- 资产始终独立，不随用户数线性增长。

---

## 11. 备份与恢复

| 对象 | 方式 | 频率 | 保留 | 恢复演练 |
| --- | --- | --- | --- | --- |
| 文件存储 | tar/rsync 增量 | 每日 | 7 日 + 4 周 | 每月 |
| SQLite | `VACUUM INTO` / `.backup` | 每小时 | 24 小时 + 7 日 | 每月 |
| PostgreSQL | 基础备份 + WAL 归档 | 持续 | 7 日 PITR | 每季度 |
| 对象存储 | 版本化 + 跨区复制 | 持续 | 30 日 | 每季度 |
| 迁移前 | 单存档复制 | 每次迁移 | 到下个大版本 + 30 天 | 每次迁移 |

**恢复顺序**：注册表 → world/version → state 最新 → revisions → learning progress → attempts → journal → 缓存重建。

**RPO/RTO 目标**：

- 文件存储：RPO ≤ 24 h，RTO ≤ 2 h；
- SQLite：RPO ≤ 1 h，RTO ≤ 1 h；
- PostgreSQL：RPO ≤ 5 min，RTO ≤ 30 min。

---

## 12. 从现有数据导入

### 12.1 现有资产

| 现有 | 导入目标 | 方式 |
| --- | --- | --- |
| `godot-client/data/world-spec.json` | `worlds/world.rank-basin/specs/1.0.0/world-spec.json` | 复制 + 计算 `specHash` |
| `WorldDesign-矩阵的秩/WorldSpec-矩阵的秩.json` | 同上（若为同一版本） | 校验哈希后复制 |
| `world-design-app/data/classroom-pipeline/*.json` | `course.contentVersion` / 参考 | 只读引用，不复制大对象 |
| `world-design-app/data/learning-evaluations/course-*/eval-*.json` | `learning_attempt` / `evaluationRef` | 需显式 `courseVersion → userId/courseId` 映射 |
| `godot-client/data/asset-manifest.json` | `asset_manifest` | 计算 manifestHash，登记对象 |

### 12.2 导入步骤

1. 建 `course_world`：`course.linear-algebra ↔ world.rank-basin`；
2. 建 `world` + `world_version 1.0.0`；
3. 复制 spec，计算 `specHash`，写入 `meta.json`；
4. 建章节 `chapter.01.rank-basin`，绑定 region/quest；
5. 为每个有映射的用户建 `user_identity` + 初始 `world_state`（revision=1）；
6. 导入 eval 记录为 attempt，保留 `evaluationRef`；
7. 生成 `learning_progress` 聚合（掌握度先按已有 summary 初始化，后续事件重算）；
8. 校验：specHash、checksum、attempt 数、知识点覆盖。

### 12.3 不能自动导入的部分

- 旧 eval 没有 `userId`：必须提供映射表，否则只作为匿名样本；
- 旧 `GameState` 是内存状态，没有磁盘存档：无法导入玩家位置/任务进度；
- 旧 `courseVersion` 每次重新生成会变：不能作为稳定课程主键。

---

## 13. 数据保留与删除

| 数据 | 保留 | 删除策略 |
| --- | --- | --- |
| WorldSpec | 永久 | 无引用 + 30 天后归档 |
| WorldState 最新 | 账号生命周期 | 账号删除级联 |
| 快照/journal | 分层保留 | 过期清理 |
| LearningProgress | 账号生命周期 | 账号删除级联；可匿名化统计 |
| attempt | 永久（教学证据） | 账号删除时匿名化/删除 |
| 审计 | 1 年 | 到期归档 |
| 资产 | 永久 | 无引用 + 30 天回收 |
| 缓存 | 易失 | TTL/LRU |

**账号删除**：

1. 标记 `user_identity.status=deleted`；
2. 删除/匿名化 `world_state`、`learning_progress`、`attempt`；
3. 保留聚合统计（无 userId）；
4. 清理缓存、outbox、session；
5. 写审计 `user.delete`。

---

## 14. 运维检查清单

- [ ] 磁盘剩余 > 20%；快照增长率在预算内；
- [ ] `state.json` 校验和每日抽检；
- [ ] journal 分片按月，冷归档可读；
- [ ] 锁文件无残留（> 30 秒自动清理）；
- [ ] 迁移前备份存在且可恢复；
- [ ] 对象引用索引与实际存档一致；
- [ ] SQLite 启用 WAL，`busy_timeout` 合理；
- [ ] PostgreSQL RLS 生效，应用账号无超级权限；
- [ ] 备份恢复演练每季度一次；
- [ ] 资产 manifest 哈希与 spec 引用一致。

---

## 15. 与其他文档的关系

- 总体架构：`persistence-architecture.md`；
- 保存协议：`save-policy.md`；
- 接口：`api-contract.md`；
- 版本与迁移：`version-migration.md`；
- 缓存：`cache-strategy.md`；
- 数据合同：三份 JSON Schema。
