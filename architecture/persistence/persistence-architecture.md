# 世界持久化架构（World Persistence Architecture）

> 文档版本：1.0　|　合同版本：identity 1.0 / state 1.0 / progress 1.0　|　状态：设计冻结，待接入实现
> 适用项目：AI 开放世界学习平台（每门课程一个独立世界）
> 交付边界：只做架构、数据合同、接口规范与迁移方案；**不修改 `godot-client`，不重写现有后端，不覆盖用户系统，不引入新数据库**。

---

## 0. 结论摘要

1. **三类数据彻底分账**：`WorldSpec`（世界设计，不可变）、`WorldState`（游戏状态，可回滚）、`LearningProgress`（学习状态，只追加、不随世界回滚）。三者用同一组身份键寻址，但拥有独立的版本轴、存储位置、写入频率和保留策略。
2. **当前后端没有数据库，也没有用户系统**。实测技术栈是 Node.js 原生 `http`、零运行时依赖、`data/` 下的 JSON 文件、Godot 4 客户端内置 `world-spec.json`。因此本方案**默认不引入数据库**：先以文件存储适配器落地，保留 `StoragePort` 接口；SQLite/PostgreSQL 只作为有明确触发条件的升级路径。
3. **世界设计不可变**：每次 AI 更新世界都产生新的 `worldVersion` 快照；玩家存档只记录它基于哪个版本，迁移时按补丁链升级，绝不原地改旧 spec。
4. **存档采用“快照 + 追加日志”**：低频全量快照保证可恢复，高频事件只追加、不重写全文档；通过 `revision`、`If-Match`、`eventId` 做并发与幂等。
5. **资产只存引用**：3D 模型、贴图、音频保存在共享资产库；WorldSpec 的 `assetReferences` 只存 `assetId`，资产清单单独提供 `contentHash`/URI，任何用户存档都不复制 GLB/贴图。
6. **Godot 接入只提要求，不改代码**：现有 `GameState.gd` 的内存字段逐项映射到 `WorldState`；新增 `SaveClient` 作为未来接入点；启动恢复、场景切换、退出、崩溃恢复、离线补传各有明确调用时序与验收用例。

---

## 1. 现状核查：设计不能建立在假设上

以下均为对当前仓库的实测，不是推测。

| 核查项 | 实测结果 | 证据位置 | 对持久化设计的影响 |
| --- | --- | --- | --- |
| 后端运行时 | Node.js 原生 `http`，`"type": "module"`，零运行时依赖；本机 Node `v22.23.2`，`package.json` 要求 `>=20.12` | `world-design-app/package.json`、`server.js` 第 1–80 行 | 持久化层必须零 npm 依赖可运行；可选 SQLite 适配器可利用 Node 22 内置 `node:sqlite`，但当前不启用 |
| 现有持久化 | `data/*.json`、`data/classroom-pipeline/*.json`、`data/learning-evaluations/course-<hash>/eval-<uuid>.json` | `server.js` 的 `saveArtifact/readArtifact`；`lib/learning-evaluation.js` | 已有“按课程哈希分目录”的学习记录；需要兼容导入，不应重写 |
| 数据库 | 未发现 RDBMS、ORM、迁移工具、连接串或 SQL 文件 | 全仓检索 `package.json / requirements / Cargo / *.sql` | **不引入新数据库**是硬约束；先文件存储，后按阈值升级 |
| 用户系统 | 后端没有登录、会话、`userId`、鉴权中间件；`learning-evaluation` 记录也不含用户 | `server.js` 无 auth 相关路由；`learning-evaluation.js` | 持久层不能自建账号体系；`userId` 由网关注入或未来用户系统映射；旧学习记录无法自动归属到人 |
| 课程身份 | 现有 `courseVersion` 是内容指纹：`course-[a-f0-9]{16}`，由 LearningDesign/GameDesign/SceneDesign/案例内容哈希得到 | `lib/classroom-pipeline.js` 的 `makeCourseVersion()` | `courseVersion` 只能做内容版本，不能当稳定 `courseId`；否则每次重生成都会变成“新课程” |
| 世界设计 | `godot-client/data/world-spec.json`，148,740 字节；`schemaVersion: world-spec/1.0`；`worldId: world.rank-basin`；`worldVersion: 1.0.0` | 实测文件；`WorldAdapter.gd` 的 `_validate()` | 现有 spec 已是完整世界合同；持久层只做不可变快照、哈希、章节绑定和补丁，不改其字段语义 |
| 游戏状态 | `GameState.gd` 是 Autoload 内存状态：`quest_state`、`evidence`、`inventory`、`player_outdoor_position`、`current_scene_id`、`current_interior_id`；退出即丢失 | `godot-client/scripts/autoload/GameState.gd` | 需要逐字段映射；`quest_state` 是当前唯一的任务事实源，必须优先持久化 |
| 资产 | `godot-client/data/asset-manifest.json`（135 KB）+ `godot-client/assets/models/*.glb`；世界 spec 只存 `assetId` | `WorldAdapter.gd` 的 `get_asset_path()` | 资产必须共享引用；WorldSpec 只存 `assetId`，哈希由 asset-manifest 提供，任何用户存档不复制资产字节 |
| 缓存 | 未发现 Redis/Memcached；只有进程内对象与浏览器缓存 | 全仓检索 | 默认进程内 LRU；Redis 只在多实例部署时作为可选层 |

**结论**：当前后端可以承载“单机、单进程、文件存储”的持久化 MVP，但不能直接承载多实例、高并发写入。本方案的第一阶段完全复用现有 Node 进程与文件系统；只有超过明确阈值时才启用 SQLite/PostgreSQL 适配器。

---

## 2. 设计原则

1. **Spec / State / Progress 三账分离**：任何一份文档只回答一类问题。世界设计不能混入玩家进度，玩家进度不能混入学习证据。
2. **WorldSpec 不可变**：已发布的 spec 版本只读；更新产生新版本；玩家存档记录 `worldVersion + specHash`。
3. **WorldState 可回滚，LearningProgress 不可回滚**：世界可以回退到旧版本，学习记录不能因为世界回滚而消失；回滚只影响世界呈现，不撤销学生已经发生的学习事实。
4. **快照保底、事件补充**：全量快照负责“能恢复”，事件日志负责“恢复得准”；高频变化不重写整份存档。
5. **服务端分配修订号**：客户端只提交 `baseRevision` 与 `clientSeq`；服务端用 CAS 拒绝过期写入，避免“最后写入者覆盖别人”。
6. **幂等优先**：所有写接口接受 `Idempotency-Key`；所有事件有 `eventId`；重复提交返回第一次结果，不重复发奖励。
7. **资产引用化**：WorldSpec 只出现 `assetId`；`contentHash`/`manifestHash` 在共享 asset-manifest 中；不出现模型二进制、贴图 base64、音频字节。
8. **渐进式改造**：新增 `lib/persistence/*` 与路由；不改生成流水线、不改 Godot 客户端、不改现有 API 的请求/响应形状。
9. **单一写者**：同一 `(userId, worldId)` 同时只允许一个活跃会话持有写租约；多端打开时后进入者必须显式接管。

---

## 3. 系统架构

![持久化总体架构](diagrams/persistence-architecture.png)

> 同一张图的 Mermaid 源如下，便于在文档工具中直接渲染与修改。

```mermaid
flowchart TB
  subgraph Clients["客户端"]
    G["Godot Runtime<br/>WorldAdapter + GameState + SaveClient(待接入)"]
    S["World Design Studio<br/>课程/世界生成与发布"]
    T["教师 / 管理员控制台<br/>只读学情与版本发布"]
  end

  subgraph Edge["接入层"]
    A["Auth Gateway / API Router<br/>身份解析 · 租户隔离 · 限流"]
  end

  subgraph Service["Persistence Service（Node，零依赖，进程内模块）"]
    I["Identity & Registry<br/>userId / courseId / worldId / chapterId"]
    P["Save Engine<br/>快照 · 日志 · revision · lease"]
    L["Learning Ledger<br/>掌握度 · 尝试 · 错误 · 复习"]
    M["Patch & Migration<br/>WorldPatch · 迁移链 · 回滚"]
    C["Cache<br/>LRU · ETag · 单飞"]
    R["Asset Resolver<br/>assetId → manifest → 共享对象"]
  end

  subgraph Store["存储层（当前默认）"]
    F["File Store<br/>data/persistence/**<br/>原子写 + 校验和"]
    O["共享资产库<br/>godot-client/assets + manifest<br/>（未来可替换为 S3/MinIO/CDN）"]
  end

  subgraph Optional["可选升级（当前不启用）"]
    Q["SQLite（node:sqlite）<br/>单机高并发"]
    DB["PostgreSQL<br/>多实例 / 行级安全"]
    RC["Redis<br/>跨进程缓存"]
  end

  G -->|HTTPS JSON| A
  S -->|HTTPS JSON| A
  T -->|HTTPS 只读| A
  A --> I
  A --> P
  A --> L
  A --> M
  P --> C
  L --> C
  I --> F
  P --> F
  L --> F
  M --> F
  M --> O
  R --> O
  F -.->|超过阈值| Q
  Q -.->|多实例| DB
  C -.->|多实例| RC
```

### 3.1 组件职责

| 组件 | 负责 | 不负责 |
| --- | --- | --- |
| Auth Gateway / API Router | 解析 `userId`、角色、租户；限流；请求 ID | 不存业务状态，不生成世界 |
| Identity & Registry | `courseId ↔ worldId` 绑定、章节注册、`isolationKey`、会话租约 | 不存学习正文，不存玩家位置 |
| Save Engine | `WorldState` 快照、journal、revision、CAS、崩溃恢复 | 不判断教学目标，不改 WorldSpec |
| Learning Ledger | `LearningProgress`、attempt、error、hint、review、学习时长 | 不存玩家位置、不存建筑解锁 |
| Patch & Migration | 新 spec 版本、语义补丁、影响分析、迁移链、回滚 | 不直接改玩家存档字段；迁移必须走适配器 |
| Cache | 热点 spec/state/progress、ETag、单飞、失效 | 不作为唯一事实源 |
| Asset Resolver | `assetId → contentHash → URI`，manifestHash 校验 | 不把资产写进存档 |
| File Store | 原子写、目录分区、校验和、备份 | 不解析业务语义 |

---

## 4. 数据分层与所有权

| 数据 | 内容 | 可变性 | 事实源 | 版本轴 | 存储 | 保留 |
| --- | --- | --- | --- | --- | --- | --- |
| **WorldSpec** | 地图、区域、建筑、NPC 初始配置、任务、活动、资产引用、世界版本、章节绑定 | 不可变；新版本替代 | 世界设计流水线 / 作者 | `worldVersion`（semver） | 每版本一个 JSON 快照，内容寻址 | 永久；无引用后可归档 |
| **WorldState** | 玩家位置、当前区域、建筑解锁、NPC 状态、任务、活动、物品奖励、世界事件 | 可变；可回滚 | 运行时 + 服务端校验 | `revision`（单调整数） | 最新快照 + 周期快照 + journal | 最近 20 个 revision + 每日 7 份 + 每周 4 份 |
| **LearningProgress** | 知识点掌握、答题结果、错误类型、提示、实验、复习、学习时间 | 只追加/聚合；**不随世界回滚** | 学习账本 | `revision`（单调整数） | 聚合文档 + 不可变 attempt 文档 | 账号生命周期；attempt 永久 |
| **WorldIdentity** | 六元身份、课程/世界注册、章节绑定、会话租约 | 少量可变 | Registry | `identityVersion` | 每个 `(userId, worldId)` 一份 | 账号生命周期 |
| **WorldPatch** | 版本差异、语义操作、影响报告、迁移记录 | 不可变（发布后） | 作者 / 管理员 | `patchId` | 独立 JSON | 永久 |
| **Asset** | GLB、贴图、音频、manifest | 内容不可变 | 资产流水线 | `contentHash` | 共享对象存储/静态目录 | 永久；按引用回收 |
| **Journal** | 世界事件、学习事件 | 只追加 | Save Engine / Ledger | `seq` | JSONL 按月分片 | 热 90 天，冷归档 2 年 |
| **Audit** | 发布、迁移、回滚、越权尝试 | 只追加 | 服务端 | `auditId` | JSONL / 表 | 1 年 |

### 4.1 唯一事实源规则

- 任务是否完成，只以 `WorldState.quests[].status` 为准；`LearningProgress` 不复制任务状态。
- 学习是否发生、错在哪里，只以 `LearningProgress.attempts/errors/hints` 为准；`WorldState` 只保留 `evidenceRefs` 与 `learningEventId`。
- 建筑是否解锁，只以 `WorldState.buildings[].unlocked` 为准；`WorldSpec` 里的初始开关只是默认值。
- NPC 初始位置只在 `WorldSpec`；运行时位移/NPC 状态覆盖只在 `WorldState.npcs[]`。
- 世界版本以 `WorldSpec` 快照与 `specHash` 为准；`world-registry.currentVersion` 只是可移动指针。

---

## 5. 世界身份系统

### 5.1 标识符

| 标识 | 示例 | 生成方 | 生命周期 | 说明 |
| --- | --- | --- | --- | --- |
| `userId` | `usr_demo-7f3c9a2e` | 用户系统/网关 | 账号级 | 持久层不保存密码、令牌、邮箱；只保存不可逆内部 ID |
| `courseId` | `course.linear-algebra` | 课程创建时 | 课程级，稳定 | 课程改名、重生成内容都不改变 |
| `worldId` | `world.rank-basin` | 课程创建时 | 课程级，稳定 | **一门课程一个世界**；章节增加不新建世界 |
| `worldVersion` | `1.0.0` | 世界发布时 | 版本级，不可变 | semver；补丁/新增章节/结构改版分别递增 |
| `chapterId` | `chapter.01.rank-basin` | 章节发布时 | 世界内稳定 | 同一 worldId 下多个章节；共享同一张地图 |
| `sessionId` | `ses_01JQ8Z3K4M5N6P7Q8R9S0T1V2W` | 进入世界时 | 会话级 | ULID；用于租约、幂等、事件归属 |
| `contentVersion` | `course-4ea24b4b9cf6b52c` | 生成流水线 | 内容级 | 现有 `courseVersion` 的兼容别名，不是主键 |

### 5.2 身份层级

```text
userId
└── courseId                    1:1  worldId
    └── worldId                 1:N  chapterId
        ├── worldVersion        1:N  不可变快照
        ├── chapterId           1:N  共享同一地图
        └── sessionId           1:N  每次进入/恢复
```

### 5.3 不变量（服务端必须校验）

| 编号 | 不变量 | 违反时 |
| --- | --- | --- |
| I1 | 一个 `courseId` 只能绑定一个 `worldId` | `409 course_world_conflict` |
| I2 | 一个 `(userId, worldId)` 只能有一份 WorldState | 唯一键冲突，拒绝创建第二份 |
| I3 | 一个 `(userId, courseId)` 只能有一份 LearningProgress | 唯一键冲突，拒绝创建第二份 |
| I4 | `worldVersion` 发布后不可修改；更新只能产生新版本 | `409 version_immutable` |
| I5 | 新增章节必须复用原 `worldId`；不得新建世界或复制地图 | `422 chapter_world_mismatch` |
| I6 | 同一 `(userId, worldId)` 同时只有一个活跃写会话 | `409 session_conflict`，需显式 `takeover` |
| I7 | 任何读写必须匹配 `isolationKey = userId::worldId` | `403 isolation_violation` |
| I8 | `WorldState.world.specHash` 必须等于所声明 `worldVersion` 的 spec 哈希 | `412 spec_hash_mismatch` |

### 5.4 章节规则

- `chapterId` 不是地图 ID。章节是**同一世界内的内容与解锁单元**。
- 新增章节时，`WorldSpec` 只允许：追加区域/建筑/NPC/任务/活动，或把已有区域标记为某章节可用；不得复制整张地图。
- 章节解锁条件写入 `world.chapters[].unlockRule`，运行时的章节状态写入 `WorldState.chapters[]`。
- 旧章节存档在新章节发布后仍然有效；新章节只是增加可访问内容，不重置旧任务。

### 5.5 与现有 `courseVersion` 的兼容

现有 `courseVersion` 是内容哈希。持久层把它映射为 `course.contentVersion`，仅用于：

- 导入旧 `learning-evaluations` 记录时追溯来源；
- 校验客户端加载的课程内容是否与存档同源；
- 在迁移报告中说明“这份存档来自哪次生成”。

**禁止**用 `courseVersion` 作为 `courseId`：重新生成课程会改变哈希，若当主键会导致玩家“换了一门课”，违背“同一课程世界稳定”的目标。

---

## 6. 完整数据流程

### 6.1 创建课程 → 创建世界

```mermaid
sequenceDiagram
  autonumber
  participant U as 用户/教师
  participant S as World Design Studio
  participant API as Persistence API
  participant REG as Identity & Registry
  participant SPEC as WorldSpec Store
  participant ST as Save Engine
  participant LP as Learning Ledger

  U->>S: 输入课程主题，生成 LearningDesign / GameDesign / SceneDesign
  S->>S: 编译 classroom-pipeline，得到 courseVersion + gameSpec + world-spec
  S->>API: POST /api/v1/worlds（courseId, worldId, spec, chapters, owner）
  API->>REG: 校验 courseId↔worldId 唯一、chapter 归属
  API->>SPEC: 写入不可变 spec 快照 + specHash
  API->>ST: 创建初始 WorldState（revision=1，出生点，章节初始态）
  API->>LP: 创建空 LearningProgress（revision=1）
  API-->>S: 201 { worldId, worldVersion, state, sessionId, specUri }
  S-->>U: 进入世界 / 分享课程
```

**关键点**

- `CreateWorld` 是幂等的：同一 `courseId` 重复创建返回已有世界，不重复写 spec、不重置存档。
- 初始 `WorldState` 的玩家位置来自 `WorldSpec.spawnPoints`，不是客户端上报。
- 初始 `LearningProgress` 为空，但保留 `masteryModel` 与 `worldLinks`，便于第一次答题即写入。

### 6.2 进入世界 / 恢复

1. 客户端读取本地 `user://world-session.json`（`userId`、`worldId`、`sessionId`、`lastKnownRevision`、未发送 outbox）。
2. 调用 `POST /api/v1/worlds/{worldId}/resume`，携带客户端版本、`lastKnownRevision`、`sessionId`（可选）。
3. 服务端：
   - 校验身份与 `isolationKey`；
   - 检查是否有活跃租约；有则返回 `409 session_conflict` 或按 `takeover=true` 接管；
   - 比较 `state.worldVersion` 与 `registry.currentVersion`；不一致则执行迁移链（见 `version-migration.md`）；
   - 返回 `state`、`spec` 引用、`migrationReport`、`pendingPatch`、新 `sessionId`、`leaseExpiresAt`。
4. 客户端按 `specHash` 选择：本地内置 spec 哈希一致则直接用；不一致则从 `specUri` 下载新 spec。
5. 按 `WorldState` 水合：玩家位置 → 章节 → 建筑 → NPC → 任务 → 活动 → 物品 → 证据索引。
6. 若 `player.relocation` 非空，先展示“世界已更新，你被安置在……”提示，再放开输入。
7. 启动自动保存定时器与心跳。

### 6.3 游戏过程中的写入

| 时刻 | 客户端动作 | 服务端动作 | 频率 |
| --- | --- | --- | --- |
| 任务接取/完成、目标勾选 | `POST /state/events`，`type=quest.*` | 追加 journal、更新 `quests[]`、分配 `seq` | 事件发生即写 |
| 活动完成/提交 | 先写学习事件，再写世界事件 | 学习账本落 attempt；世界状态写 `activity` + `evidenceRef` | 每次提交 |
| 玩家移动 | 本地采样，15 秒或有位移阈值时 `checkpoint` | 合并写入 `player`，不写 journal 全量 | ≤ 4 次/分钟 |
| 场景切换 | 切换前 `checkpoint(scene_transition)` | 先落盘再允许加载新场景 | 每次切换 |
| 提示使用 | 批量 `POST /learning/{courseId}/events` | 聚合 `hints`、更新掌握度 | 15–30 秒批 |
| 心跳 | `POST /sessions/{id}/heartbeat` | 续租、检测过期 | 30 秒 |

### 6.4 退出世界

1. 客户端捕获退出/切后台/关闭窗口。
2. 强制 `checkpoint(reason=exit)`，并 flush 学习事件。
3. 调用 `PUT /api/v1/worlds/{worldId}/state`，带 `baseRevision`、`clientSeq`、`saveReason=exit`。
4. 服务端写快照（临时文件 → fsync → rename），更新 revision，返回新 ETag。
5. 客户端调用 `POST /api/v1/sessions/{sessionId}/close`，服务端释放租约。
6. 若网络失败：写入本地 `user://save-outbox/<worldId>.jsonl`，下次启动先补传；服务端按 `eventId`/`clientSeq` 去重。

### 6.5 切换课程世界

`POST /api/v1/worlds/{worldId}/switch`：

1. 对当前世界执行一次 `checkpoint(switch_world)`；
2. 关闭当前会话；
3. 校验目标 `worldId` 属于同一 `userId` 且课程可访问；
4. 对目标世界执行 `resume` 逻辑，创建新 `sessionId`；
5. 返回目标 `state + spec + session`。

**不允许**在未保存当前世界的情况下直接切换；若保存失败，返回 `409 switch_blocked`，客户端提示重试。

### 6.6 世界更新（发布侧）

1. 作者在 Studio 修改世界，提交 `POST /worlds/{worldId}/versions`（`UpdateWorld`）：
   - 以 `baseVersion` 为基线；
   - 服务端校验 spec、计算 `specHash`、生成结构化 diff；
   - 写入新的不可变 spec 版本，状态 `staged`；
   - 不触碰任何玩家存档。
2. 管理员执行 `POST /worlds/{worldId}/patches`（`ApplyWorldPatch`）：
   - 影响分析：扫描存档引用、章节、任务、区域、资产；
   - 干跑迁移：fixture + 1% 样本；
   - 发布 `applied`，移动 `currentVersion`；
   - 玩家下次 `ResumeWorld` 时按迁移链升级。
3. 回滚：`ApplyWorldPatch` 带 `mode=rollback, toVersion=...`，移动指针并恢复迁移前快照；已迁移的存档按回滚策略处理（见 `version-migration.md`）。

---

## 7. 保存与恢复机制（摘要）

完整规则见 [`save-policy.md`](save-policy.md)，这里只给分层结论。

| 级别 | 数据 | 写入方式 | 目标延迟 | 失败处理 |
| --- | --- | --- | --- | --- |
| **S0 关键** | 任务状态、活动完成、证据提交、物品/奖励、章节解锁 | 事件追加，服务端确认后返回 | ≤ 2 s | 客户端重试 + 本地 outbox；不丢事件 |
| **S1 检查点** | 玩家位置/朝向、当前场景/区域、NPC 对话标记、建筑门状态 | 去抖快照，15 s 或有意义位移 | ≤ 5 s | 合并写入；失败降级为下次检查点 |
| **S2 批量** | 学习 attempt、提示、错误、学习时长 | 15–30 s 批或活动结束 | ≤ 30 s | 批量重放；按 eventId 去重 |
| **S3 延迟** | 复习计划、统计、审计 | 会话结束/后台 | 分钟级 | 可丢弃重算，不影响学习事实 |

**并发控制**：`If-Match: "rev-42-<checksum8>"`；不匹配返回 `409 revision_conflict` + 当前状态摘要，客户端合并后重试。**幂等**：`Idempotency-Key` 24 小时；事件 `eventId` 永久去重。**恢复**：最新快照 + journal 从 `journalOffset` 之后重放；损坏时回退到上一份校验通过的快照。

---

## 8. 世界版本管理（摘要）

完整规则、补丁格式、迁移链与回滚见 [`version-migration.md`](version-migration.md)。

- **WorldSpec 只读**：每个 `worldVersion` 一个内容寻址快照，`specHash` 写入身份、状态和 API 响应。
- **三种变更等级**：
  - `patch`：文案、资产替换、无状态影响的修复；自动应用。
  - `minor`：新增章节/区域/任务/NPC；自动迁移，保留旧进度。
  - `major`：删除/重命名 ID、地图拓扑变化、状态结构变化；必须迁移 + 人工发布门禁。
- **补丁是语义操作，不是裸 JSON Patch**：`add.entity / update.entity / deprecate.entity / retire.entity / add.chapter / update.chapter / replace.asset / update.learningMapping / add.alias`，每条带守卫和迁移动作。
- **五条硬约束**：
  1. 不覆盖玩家已完成的任务；
  2. 不重置学习进度；
  3. 不随意移动玩家（只能在原位置失效时回退到最近安全锚点，并告知玩家）；
  4. 不删除仍被存档引用的对象（改为 `deprecated`/`retired`，保留 ID 可解析）；
  5. 必须支持旧版本迁移与迁移前备份。

---

## 9. 存储与部署

### 9.1 当前默认：文件存储

```text
world-design-app/data/persistence/
├── registry/
│   ├── courses.json                 # courseId -> worldId / chapters / status
│   └── worlds.json                  # worldId -> currentVersion / owner / status
├── worlds/<worldId>/
│   ├── registry.json                # 世界级注册：courseId / owner / status（非用户）
│   ├── manifest.json                # 版本列表、当前版本、兼容矩阵
│   ├── specs/<worldVersion>/
│   │   ├── world-spec.json          # 不可变快照
│   │   └── meta.json                # specHash / schema / createdAt / changeClass
│   └── patches/<patchId>.json
├── users/<userId>/worlds/<worldId>/
│   ├── identity.json                # 六元身份 + 当前会话绑定（每用户）
│   ├── state.json                   # 最新 WorldState 快照
│   ├── revisions/rev-000042.json    # 周期快照（gzip 可选）
│   ├── journal/2026-12.jsonl        # 追加事件
│   └── sessions/<sessionId>.json
├── users/<userId>/learning/<courseId>/
│   ├── progress.json                # LearningProgress 聚合
│   ├── attempts/<attemptId>.json    # 不可变 attempt
│   └── events/2026-12.jsonl
├── assets/manifests/<manifestHash>.json
├── idempotency/<userId>/<key>.json
└── locks/<userId>__<worldId>.lock
```

- **原子写**：临时文件 → `fsync` → `rename`；退出保存强制 `fsync`，自动保存按 200 ms 组提交。
- **校验和**：每份快照写 `checksum`；读取时校验，失败自动回退上一份。
- **锁**：进程内 `Map` 互斥 + 跨进程 lock file（`wx`，30 秒过期）；Windows 下 rename 失败重试 3 次。
- **备份**：每日打包 `state.json + 最近 20 revisions`；迁移前额外备份 `pre-migration/`。

### 9.2 可选升级路径（当前不启用）

| 阶段 | 存储 | 触发条件 | 依赖 | 迁移方式 |
| --- | --- | --- | --- | --- |
| P0（现在） | File Store | 单机、日活 < 5,000、并发写 < 100 QPS | 无 | — |
| P1 | SQLite（`node:sqlite`，Node 22 内置） | 单机、日活 5,000–50,000、需要事务/索引 | 无 npm 依赖 | 同一 `StoragePort` 实现；一次性导入 JSON |
| P2 | PostgreSQL | 多实例、跨区、需要行级安全/审计 | 需部署数据库 | 按 `database-design.md` 逻辑表迁移 |
| 资产 | 本地静态 → S3/MinIO/CDN | 资产 > 10 GB 或需要多区域 | 对象存储 | manifest 不变，只换 URI 解析器 |
| 缓存 | 进程 LRU → Redis | 多实例共享缓存 | Redis | `CachePort` 替换 |

> 当前交付不安装、不启动任何数据库；上述 P1/P2 只是接口预留与容量预案。触发阈值需以真实压测为准。

---

## 10. API 总览

完整请求/响应/错误码见 [`api-contract.md`](api-contract.md)。

| 操作 | 方法与路径 | 用途 | 主要权限 |
| --- | --- | --- | --- |
| `CreateWorld` | `POST /api/v1/worlds` | 创建课程世界、初始状态、空学习账本 | `world:create` |
| `GetWorld` | `GET /api/v1/worlds/{worldId}` | 取不可变 WorldSpec / manifest | `world:read` |
| `UpdateWorld` | `POST /api/v1/worlds/{worldId}/versions` | 发布新世界版本（不迁移玩家） | `world:author` |
| `GetWorldState` | `GET /api/v1/worlds/{worldId}/state` | 取当前用户状态（ETag/304） | `state:read`（owner） |
| `SaveWorldState` | `PUT /api/v1/worlds/{worldId}/state` | 全量快照保存（退出/周期） | `state:write`（owner） |
| `GetLearningProgress` | `GET /api/v1/learning/{courseId}` | 取学习账本 | `learning:read`（owner/教师只读） |
| `UpdateLearningProgress` | `PUT /api/v1/learning/{courseId}` | 合并学习聚合（CAS） | `learning:write`（owner） |
| `SwitchWorld` | `POST /api/v1/worlds/{worldId}/switch` | 保存当前世界并进入目标世界 | `state:write` + 目标 `world:read` |
| `ResumeWorld` | `POST /api/v1/worlds/{worldId}/resume` | 恢复/新建会话、触发迁移 | `state:write`（owner） |
| `ApplyWorldPatch` | `POST /api/v1/worlds/{worldId}/patches` | 发布补丁/回滚并调度迁移 | `world:publish`（admin） |
| `GetWorldVersion` | `GET /api/v1/worlds/{worldId}/versions/{worldVersion}` | 查版本、兼容性、迁移链 | `world:read` |

补充接口（不属于 11 个主接口，但运行时必需）：

- `POST /api/v1/worlds/{worldId}/state/events`：增量世界事件；
- `POST /api/v1/learning/{courseId}/events`：增量学习事件；
- `POST /api/v1/sessions/{sessionId}/heartbeat`、`POST /api/v1/sessions/{sessionId}/close`；
- `GET /api/v1/worlds`：世界列表（切换器用）。

---

## 11. 与 Godot Runtime 的集成要求

> **本节只定义接入合同，不修改 `godot-client` 现有代码。** 现有客户端仍可继续用内置 `world-spec.json` 与内存 `GameState` 运行；接入持久化时按以下要求新增 `SaveClient` Autoload 并改造调用点。

### 11.1 现有状态字段映射

| 现有 Godot 字段 | 目标字段 | 说明 |
| --- | --- | --- |
| `GameState.current_scene_id` | `WorldState.player.sceneId` | 当前室外区域或室内场景 |
| `GameState.current_interior_id` | `WorldState.player.interiorId` | 室内为空则 `null` |
| `GameState.player_outdoor_position` | `WorldState.player.position` | `Vector3` → `[x,y,z]` |
| `GameState.outdoor_return_position` | `WorldState.player.returnAnchor.position` | 出室内时恢复 |
| `GameState.returning_from_interior` | `WorldState.player.returnAnchor != null` | 不单独存布尔 |
| `GameState.quest_state` | `WorldState.quests[]` | `status` + `objectives` 逐项映射 |
| `GameState.evidence` | `WorldState.evidenceRefs[]` + `LearningProgress.attempts[]` | 世界只存索引；完整证据进学习账本 |
| `GameState.inventory` | `WorldState.inventory.items[]` | `Array[String]` → `{itemId,count,...}` |
| `GameState.session_started` | `WorldState.save` / `session.status` | 由服务端会话管理 |
| `QuestManager` 状态变更 | `world event: quest.status_changed` | 事件驱动，不每帧轮询 |
| `SceneRouter` 场景切换 | `checkpoint(scene_transition)` | 切换前调用 |
| `PortalInteractable` 进入/退出 | `checkpoint` + `world event: portal.used` | 室内外都覆盖 |
| `NPCInteractable` 对话标记 | `WorldState.npcs[].dialogueFlags` | 不改变任务事实 |
| `StationInteractable` 活动完成 | `world event: activity.completed` + 学习 attempt | 先学习、后世界 |
| `BuildingLoader` 门/解锁 | `WorldState.buildings[]` | 覆盖 spec 默认值 |

### 11.2 启动 / 恢复时序

```text
SaveClient.resume()
  1. 读取 user://world-session.json
  2. POST /api/v1/worlds/{worldId}/resume
  3. 若 migrationReport.required：展示迁移说明；失败则停在安全菜单
  4. 校验 specHash；不匹配则下载 spec 到 user://worlds/<worldId>/<version>.json
  5. WorldAdapter 从该 spec 构建世界
  6. 按 WorldState 水合：player → chapters → buildings → npcs → quests → activities → inventory
  7. 若 relocation 非空：展示提示，确认后落位
  8. 启动 30s 心跳、15s 检查点、30s 学习批
```

### 11.3 退出 / 切场景 / 崩溃

- **退出**：`_notification(NOTIFICATION_WM_CLOSE_REQUEST)` / `NOTIFICATION_APPLICATION_PAUSED` → `SaveClient.flush("exit")`；HTTP 超时 3 秒；失败写 outbox。
- **切场景**：`SceneRouter` 发起加载前 `await SaveClient.checkpoint("scene_transition")`；室内退出必须先写 `returnAnchor`。
- **崩溃恢复**：客户端启动时若发现 `user://save-outbox/*.jsonl` 非空，先补传再 `resume`；服务端按 `eventId` 去重。服务端若发现租约过期且 `state.save.lastReason != exit`，标记 `recovery`，返回最近快照 + journal 重放结果。

### 11.4 离线与补传

- 本地 outbox 格式：每行一个 JSON 事件，字段与服务端 `state/events` 一致，额外带 `clientSeq`。
- 补传顺序：先学习事件，后世界事件；同一 `eventId` 只成功一次。
- 补传超过 7 天或超过 5,000 条：拒绝自动补传，转为“需要人工恢复”提示，避免旧事件污染新世界。

### 11.5 版本门禁

- `ResumeWorld` 返回 `clientCompatibility: { minAppVersion, minGodotVersion, specSchemaVersion }`。
- 客户端版本低于 `minAppVersion` 时停止进入，展示升级提示；不得用旧客户端加载新 spec。
- `WorldState.stateVersion` 与客户端支持的 `stateVersion` 不匹配时，由服务端迁移；客户端不做结构迁移。

### 11.6 验收用例（必须通过）

| 编号 | 场景 | 预期 |
| --- | --- | --- |
| G1 | 完成任务 00 后强制杀进程，重进 | 任务 00 仍为 completed，徽章仍在，玩家位置在最后检查点 |
| G2 | 在室内退出，重进 | 回到室内原位置；退出室内回室外时回到 `returnAnchor` |
| G3 | 任务 01 提交证据后断网 | 学习 attempt 与世界 evidenceRef 至少一侧落盘；恢复后不重复发奖励 |
| G4 | 从世界 A 切到世界 B 再切回 | A 的位置/任务/NPC 状态完整；B 不受 A 影响 |
| G5 | 世界发布新增章节 | 旧存档进入后旧任务不重置；新章节按解锁条件出现 |
| G6 | 补丁删除玩家所在区域 | 玩家回到最近安全锚点，出现提示；不静默传送 |
| G7 | 旧客户端加载新 spec | 被 `minAppVersion` 拦截，不崩溃、不写坏存档 |
| G8 | 两端同时打开同一世界 | 后进入者收到 `409 session_conflict`；接管后旧端写入被拒绝 |

### 11.7 运行时禁止项

- 禁止每帧写存档或每帧调用持久化 API；
- 禁止在运行时调用 LLM 生成任务/对话（沿用现有 `buildNotes.runtimeRules`）；
- 禁止把 GLB、贴图、音频字节写入 WorldState；
- 禁止客户端自行分配 `revision` 或修改 `specHash`；
- 禁止用 `courseVersion` 代替 `courseId` 做世界寻址。

---

## 12. 与现有后端的兼容改造范围

### 12.1 新增，不重写

| 改动 | 位置 | 说明 |
| --- | --- | --- |
| 持久化模块 | `world-design-app/lib/persistence/`（新增） | `identity.js`、`state-store.js`、`learning-store.js`、`patch.js`、`cache.js`、`file-store.js`、`http-routes.js` |
| 路由挂载 | `server.js` 的 `handleApi()`（新增分支） | 只在 `/api/v1/*` 前缀下分发；现有 `/api/*` 路由不动 |
| 数据目录 | `world-design-app/data/persistence/`（新增） | 与现有 `data/*.json` 并存，不迁移、不覆盖 |
| Schema 校验 | `lib/persistence/schema-check.js`（新增） | 零依赖子集校验；不引入 ajv |
| 导入脚本 | `scripts/import-legacy-evaluations.mjs`（新增） | 需要显式 `courseVersion → userId/courseId` 映射表 |
| 静态 spec | `GET /api/v1/worlds/{id}/versions/{v}/spec` | 从 `data/persistence` 读取；不改变现有静态文件服务 |

### 12.2 明确不改

- 不改 `godot-client/` 任何文件；
- 不改现有生成接口 `/api/learning-design`、`/api/game-design`、`/api/scene-design`、`/api/classroom`、`/api/game-spec` 的请求/响应；
- 不改现有 `data/learning-evaluations` 的写入格式；
- 不覆盖现有用户系统（当前不存在；未来接入时只做 `userId` 映射）；
- 不引入 npm 运行时依赖、不引入数据库、不引入消息队列。

### 12.3 旧学习记录导入的真实限制

现有 `data/learning-evaluations/course-<hash>/eval-<uuid>.json` **没有 `userId`**。因此：

- 不能自动把旧记录归属到某个学生；只能：
  1. 提供显式映射表 `courseVersion → { userId, courseId, chapterId }` 后导入；
  2. 或作为匿名课程样本保留，不进入个人学习账本。
- 导入时保留原 `recordId` 为 `attempt.evaluationRef`，不重写事件；
- `summary` 映射到 `attempt.evaluationSummary`，`events` 保留在原记录中，不回填到 `LearningProgress` 大文档。

### 12.4 分阶段落地

| 阶段 | 范围 | 验收 |
| --- | --- | --- |
| P0 合同冻结 | 本目录 9 份合同文件（含 3 份 schema）+ 示例 + 架构图 | Schema 校验通过；API 评审通过 |
| P1 单机文件存储 | `FileStore` + 11 个接口 + Godot `SaveClient` 最小闭环 | G1–G4 通过；单节点压测 100 并发写 |
| P2 版本迁移 | `WorldPatch` + 迁移链 + 回滚 | G5–G7 通过；旧版本 fixture 全量迁移 |
| P3 扩容 | SQLite/Postgres/Redis 适配器（按阈值） | 多实例、故障切换、容量达标 |

---

## 13. 风险与开放问题

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| 当前无用户系统，`X-User-Id` 可伪造 | 越权读写 | 生产必须由网关签名/JWT 注入；开发模式显式开关，默认拒绝无身份请求 |
| Windows 文件 rename/锁行为差异 | 原子写失败、并发写冲突 | 重试 + lock file + 校验和；上线前在目标 Windows 版本压测 |
| 重新生成课程导致 `courseVersion` 变化 | 误判为新课程 | 稳定 `courseId` + `worldId`；`courseVersion` 只做内容追溯 |
| 世界 spec 由 LLM 生成，ID 可能漂移 | 旧存档引用失效 | 发布前引用完整性校验；删除改为 `deprecated`；迁移报告阻断 |
| 学习事件量增长 | 文件膨胀、写入放大 | 聚合账本 + 不可变 attempt 分离；journal 按月分片；90 天热存 |
| 多端同时游玩 | 状态互相覆盖 | 单写者租约 + CAS；后进入者显式接管 |
| 世界回滚与学习事实冲突 | 学生“白学”或重复奖励 | 学习账本不回滚；奖励按 `rewardId` 幂等；回滚只影响世界呈现 |
| 资产 manifest 版本不一致 | 模型错位/丢失 | `manifestHash + integrity.sha256` 双校验；缺失时用程序化占位并登记 |

**待确认问题**（不阻塞合同冻结）：

1. 生产环境由哪个网关提供 `userId`/JWT？现有仓库没有答案。
2. 课程是世界级共享，还是每个学生一份世界副本？本方案按“课程世界共享、玩家状态按用户隔离”设计；若要求每人独立世界副本，`worldId` 需要加用户维度，存储成本会显著上升。
3. 教师是否需要查看班级聚合学情？本方案只预留 `learning:read:cohort` 权限位，未设计聚合表。
4. 世界更新是否需要学生确认后才迁移？当前设计为“下次进入自动迁移 + 迁移说明”，可在 P2 增加确认门。

---

## 14. 交付索引

| 文件 | 内容 |
| --- | --- |
| [`persistence-architecture.md`](persistence-architecture.md) | 本文件：现状、原则、架构、身份、数据流、Godot 集成 |
| [`world-identity-schema.json`](world-identity-schema.json) | 六元身份、课程/世界注册、章节绑定、会话租约 |
| [`world-state-schema.json`](world-state-schema.json) | 玩家位置、建筑、NPC、任务、活动、物品、事件、学习链接 |
| [`learning-progress-schema.json`](learning-progress-schema.json) | 知识点掌握、尝试、错误、提示、实验、复习、时长 |
| [`save-policy.md`](save-policy.md) | 保存分级、触发、频率、恢复、限流、测试矩阵 |
| [`api-contract.md`](api-contract.md) | 11 个主接口 + 事件/心跳接口的请求、响应、权限、错误 |
| [`version-migration.md`](version-migration.md) | WorldPatch、迁移链、章节新增、玩家位置保护、回滚 |
| [`cache-strategy.md`](cache-strategy.md) | 缓存层级、键、TTL、失效、ETag、单飞、容量 |
| [`database-design.md`](database-design.md) | 当前文件存储布局、逻辑关系模型、SQLite/Postgres 预案 |
| [`samples/`](samples/) | 三份与真实矩阵世界一致的示例存档 |
| [`tools/validate-schemas.mjs`](tools/validate-schemas.mjs) | 零依赖 Schema 子集校验器 |
| [`diagrams/persistence-architecture.png`](diagrams/persistence-architecture.png) | 总体架构图 |
