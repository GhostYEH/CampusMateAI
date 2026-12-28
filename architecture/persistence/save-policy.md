# 保存与恢复策略（Save Policy）

> 文档版本：1.0　|　适用：WorldState 1.0 / LearningProgress 1.0　|　状态：设计冻结
> 目标：在不增加服务器高频写负担的前提下，保证“退出不丢、崩溃能恢复、切场景不丢、学习证据不丢”。

---

## 1. 边界

### 1.1 本策略负责

- `WorldState` 的自动保存、检查点、退出保存、场景切换保存、任务/活动完成保存；
- `LearningProgress` 的批量提交与结算提交；
- 异常退出后的恢复、会话租约、冲突处理；
- 保存限流、合并、重试、退避、监控与验收。

### 1.2 本策略不负责

- WorldSpec 的发布（见 `version-migration.md`）；
- 资产上传/下载（见 `database-design.md` 的对象存储部分）；
- 用户登录与权限（由网关/用户系统负责）；
- 世界设计生成（现有 world-design 流水线）。

---

## 2. 保存对象：什么必须存，什么不能存

| 数据 | 归属 | 保存方式 | 说明 |
| --- | --- | --- | --- |
| 任务状态与目标勾选 | WorldState | S0 事件 + 快照 | 最重要的可回滚事实 |
| 活动完成/提交结果 | WorldState + LearningProgress | S0 世界事件 + S2 学习 attempt | 先学习账本，后世界状态；两侧用 `learningEventId` 关联 |
| 物品/奖励 | WorldState | S0 事件 + 快照 | `rewardId` 幂等，重复提交不重复发 |
| 建筑解锁/门状态 | WorldState | S1 检查点 | 任务完成时顺带 S0 |
| NPC 对话标记/状态 | WorldState | S1 检查点 | 对话选项完成时立即 S0 |
| 玩家位置/朝向/场景 | WorldState | S1 检查点 | 不按帧写 |
| 当前区域/室内 ID | WorldState | S1 检查点 | 场景切换强制写 |
| 世界事件流 | WorldState.journal | S0 追加 | 只追加，不重写 |
| 知识点掌握/错误/提示/复习/时长 | LearningProgress | S2 批量 + 结算 | 不与世界状态混写 |
| 完整答题操作事件 | LearningProgress.attempt | S2 单独不可变文档 | 不塞进聚合大文档 |
| 相机矩阵、渲染状态、动画帧 | 不保存 | — | 可由位置和客户端重建 |
| 3D 模型/贴图/音频字节 | 不保存 | — | 只存 assetId/hash |
| 临时 UI 开关 | 不保存（可选 flags） | — | 除非它影响世界事实 |

---

## 3. 保存分级

| 级别 | 名称 | 包含数据 | 触发 | 频率上限 | 单次载荷 | 持久性要求 | 失败处理 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **S0** | 关键事件 | 任务接取/完成、目标勾选、活动完成、证据提交、物品/奖励、章节解锁、NPC 关键对话 | 事件发生立即 | 60 次/分钟/会话（突发 10） | ≤ 8 KB/事件 | 服务端确认前不向玩家显示“已保存”；fsync | 指数退避重试；写 outbox；不丢 |
| **S1** | 检查点 | 玩家位置/朝向、场景/区域、建筑门状态、NPC 普通状态、相机模式 | 15 秒去抖；位移 > 2 m；朝向变化 > 15°；场景切换；退出；切世界 | 4 次/分钟/会话 | ≤ 64 KB 增量 | 服务端快照；组提交 | 合并到下一次；退出时强制 |
| **S2** | 学习批 | attempt、提示、错误、学习时长、实验观察 | 15–30 秒批；活动结束；退出；切换世界 | 4 次/分钟/会话 | ≤ 64 KB/批；≤ 100 事件 | 学习账本落盘；attempt 单独不可变 | 重放 outbox；按 eventId 去重 |
| **S3** | 延迟 | 复习计划重算、统计、审计、缓存预热 | 会话结束/后台 | 1 次/会话 | ≤ 256 KB | 可重算 | 失败只记日志，不影响玩家 |

> **原则**：S0 不允许被 S1/S2 阻塞；S2 可以在网络差时延迟，但不能丢失；S3 允许丢弃。

---

## 4. 触发矩阵

| 触发 | 保存内容 | 级别 | 是否阻塞游戏 | 备注 |
| --- | --- | --- | --- | --- |
| 自动保存定时器 | 位置、场景、NPC、建筑 | S1 | 否 | 后台异步；失败不打断 |
| 退出游戏/关闭窗口 | 全量 WorldState + 学习批 | S1 + S2 | 是（最多 3 秒） | 超时写 outbox |
| 切后台/暂停 | 全量 WorldState + 学习批 | S1 + S2 | 否 | 移动端必须 |
| 场景切换（室内/室外/传送门） | 位置、returnAnchor、场景 ID | S1 | 是（加载前） | 防止加载后旧场景状态丢失 |
| 任务接取/完成/目标勾选 | quest 事件 | S0 | 否（乐观 UI） | 失败回滚 UI 或标记“待同步” |
| 活动完成/提交 | 学习 attempt + 世界 activity/evidence | S0 + S2 | 否 | 先学习、后世界；世界失败可重试 |
| 获得物品/奖励 | inventory/reward 事件 | S0 | 否 | `rewardId` 幂等 |
| 章节解锁 | chapter 事件 | S0 | 否 | 与任务完成同事务 |
| 切换课程世界 | 当前世界 S1+S2，再 resume 目标 | S0/S1/S2 | 是 | 保存失败则阻止切换 |
| 世界补丁发布 | 迁移前备份 + 迁移后快照 | 服务端 | 否（下次进入） | 见 `version-migration.md` |
| 会话心跳 | 租约续期，不写状态 | — | 否 | 30 秒一次 |

---

## 5. 客户端保存算法

### 5.1 状态机

```text
IDLE
  └─(markDirty)→ DIRTY
DIRTY
  └─(debounce 15s / 位移阈值 / 场景切换 / 退出)→ FLUSHING
FLUSHING
  ├─(2xx)→ SAVED → IDLE
  ├─(409 revision_conflict)→ MERGE → DIRTY
  ├─(429/5xx/network)→ BACKOFF → DIRTY（保留 dirty 标记）
  └─(401/403)→ STOP（提示重新登录，不丢本地 outbox）
```

### 5.2 伪代码

```text
class SaveController:
  dirty = { player:false, world:false, learning:false }
  lastCheckpointAt = 0
  lastSentPosition = player.position
  outbox = LocalOutbox(worldId)

  onPlayerMoved(pos, facing):
    if distance(pos, lastSentPosition) >= 2.0 or angleChanged(facing) >= 15°:
      dirty.player = true
    if now - lastCheckpointAt >= 15s and dirty.player:
      checkpoint("autosave")

  onQuestChanged(event):
    enqueueS0(event)                 # 不等待检查点
    dirty.world = true

  onActivityCompleted(result):
    enqueueLearning(result)          # 先学习
    enqueueS0(worldEvent(result))    # 后世界
    dirty.learning = true
    dirty.world = true

  onSceneTransition(target):
    await checkpoint("scene_transition")   # 阻塞加载
    loadScene(target)

  onExit():
    await flushLearning("exit")
    await saveSnapshot("exit")             # 3s 超时
    closeSession()

  checkpoint(reason):
    if inFlight: return
    body = buildDelta(dirty)
    body.baseRevision = state.revision
    body.clientSeq = ++clientSeq
    try:
      resp = PUT /worlds/{id}/state { body, saveReason: reason }
      applyServerRevision(resp)
      dirty = {}
      lastCheckpointAt = now
      outbox.clearAcked(body.clientSeq)
    catch Conflict as e:
      merge(e.currentState)                # 服务端为准，合并本地未确认事件
    catch Network as e:
      outbox.append(body)                  # 下次启动补传
      scheduleBackoff()
```

### 5.3 客户端本地文件

```text
user://world-session.json          # worldId, userId, sessionId, lastKnownRevision, specHash
user://save-outbox/<worldId>.jsonl # 未确认事件，一行一条
user://worlds/<worldId>/<version>.json  # 下载的 spec 缓存（可选）
```

- outbox 只保留**未确认**事件；收到 `ack.clientSeq` 后截断。
- outbox 上限 5,000 条 / 7 天；超过后停止自动补传，提示“需要人工恢复”。
- 本地不缓存完整 WorldState 以外的敏感信息；不缓存学习账本全文。

---

## 6. 服务端提交协议

### 6.1 全量快照 `PUT /worlds/{worldId}/state`

请求头：

```http
Authorization: Bearer <token>
If-Match: "rev-42-8d2f4a0c"
Idempotency-Key: 018f3c2a-...
Content-Type: application/json
```

请求体关键字段：

```json
{
  "baseRevision": 42,
  "clientSeq": 118,
  "saveReason": "exit",
  "sessionId": "ses_01JQ8Z3K4M5N6P7Q8R9S0T1V2W",
  "state": { "...": "WorldState 1.0" }
}
```

服务端事务：

```text
withLock(userId, worldId):
  current = readState()
  if request.baseRevision != current.revision: 409 revision_conflict
  if request.state.identity != current.identity: 403 isolation_violation
  next = normalize(request.state)
  next.revision = current.revision + 1
  next.parentRevision = current.revision
  next.updatedAt = now()
  next.checksum = sha256(canonicalJSON(next without checksum))
  next.save = { lastReason, lastSavedAt, source:"client", clientSeq, snapshotId, journalOffset }
  writeTemp(next); fsync(temp); rename(temp, state.json)
  appendJournal({type:"state.snapshot", revision:next.revision, reason})
  updateCache(next)
  return 200 { revision: next.revision, etag: "rev-<n>", checksum, updatedAt }
```

### 6.2 增量事件 `POST /worlds/{worldId}/state/events`

```json
{
  "sessionId": "ses_...",
  "baseRevision": 42,
  "clientSeq": 119,
  "events": [
    {
      "eventId": "evt_01JQ...",
      "type": "quest.objective_completed",
      "at": "2026-12-06T09:41:18.000Z",
      "payload": { "questId": "quest.01.pivot-record", "objective": "submit" }
    }
  ]
}
```

服务端：

1. 按 `eventId` 去重（幂等表，保留 30 天）；
2. 校验 `clientSeq` 单调（允许等于上次，拒绝小于）；
3. 追加 journal（`fsync` 策略见 6.4）；
4. 在内存/最新快照上应用事件，更新 `revision+1`（不立即重写全量文件）；
5. 返回 `{ ackSeq, revision, appliedEventIds }`。

> 事件应用后，快照仍是旧 revision；读取时用“快照 + journal offset 之后的事件”重建。周期检查点会把事件折叠进新快照。

### 6.3 冲突处理

| 场景 | 返回 | 客户端行为 |
| --- | --- | --- |
| `If-Match` 与当前 revision 不符 | `409 revision_conflict` + `currentRevision` + `currentStateSummary` | 以服务端为准，重放本地未确认事件；不要覆盖服务端 |
| 同一会话 `clientSeq` 倒退 | `409 sequence_conflict` | 从 `ackSeq+1` 重发 |
| 另一会话持有租约 | `409 session_conflict` + `leaseOwner` | 提示“已在其他设备打开”；用户确认后 `takeover=true` |
| 事件 `eventId` 重复 | `200` + `duplicate:true` | 视为成功，清理 outbox |
| 请求体超过限制 | `413 payload_too_large` | 拆分事件批；S1 改发增量 |
| 版本已迁移，`baseRevision` 旧 | `409 state_migrated` + 新 revision | 重新 `ResumeWorld`，不要强写旧结构 |

### 6.4 持久化实现细节

- **组提交**：S0 事件单条 `fsync`；S1/S2 在 200 ms 窗口内合并一次 `fsync`；退出保存强制立即 `fsync`。
- **原子写**：`state.json.tmp.<pid>.<rand>` → `fsync` → `rename`；保留 `state.json.bak` 上一版。
- **journal**：`journal/YYYY-MM.jsonl`；每行一个 JSON；追加后 `fsync`（S0）或组提交（S1/S2）；损坏行从尾部截断并记录 audit。
- **校验和**：读取时校验；失败回退 `revisions/` 最新有效快照；再失败返回 `503 state_corrupt`，不自动新建空存档。
- **锁**：进程内 `Map<isolationKey, Mutex>`；跨进程 `locks/<key>.lock`（`wx`，含 pid/timestamp，30 秒过期）。

---

## 7. 异常退出与恢复

### 7.1 会话租约

| 参数 | 默认 | 说明 |
| --- | --- | --- |
| 心跳间隔 | 30 s | 客户端定时 |
| 租约时长 | 120 s | 超过未心跳视为过期 |
| 接管宽限 | 10 s | 新会话可 takeover，旧会话迟到写入拒绝 |
| 会话记录保留 | 30 天 | 用于审计与恢复 |

### 7.2 恢复流程

```text
ResumeWorld(userId, worldId):
  identity = registry.get(userId, worldId)
  state = readLatestValidSnapshot()          # 校验 checksum
  if state == null: return 503 state_corrupt
  if state.worldVersion != registry.currentVersion:
      state = migration.migrate(state, targetVersion)   # 见 version-migration.md
  journal = readJournalSince(state.save.journalOffset)
  state = replay(state, journal)             # 只重放未折叠事件
  session = lease.acquireOrTakeover(...)
  return { state, spec, session, migrationReport, pendingPatch }
```

### 7.3 崩溃判定

- 会话 `status=active` 且 `leaseExpiresAt < now`，且 `state.save.lastReason != exit` → 标记 `recovery`。
- 恢复时：
  1. 以最近校验通过的快照为基线；
  2. 重放 `journalOffset` 之后的事件；
  3. 对无法重放的事件（引用已删除对象）写 `recovery.skipped` 审计，不静默丢弃；
  4. 返回 `recovered:true` + `recoveredAtRevision` + `skippedEvents`，客户端展示“已恢复到最近保存点”。

### 7.4 损坏与回退

| 故障 | 处理 |
| --- | --- |
| `state.json` 校验失败 | 回退 `revisions/rev-*.json` 最新有效；记录 `state.checksum_failed` |
| journal 尾部半行 | 截断到最后完整行；记录 `journal.truncated` |
| 所有快照损坏 | `503 state_corrupt`，禁止自动新建；管理员从备份恢复 |
| spec 哈希不匹配 | 拒绝加载；重新下载 spec；仍不匹配则 `412 spec_hash_mismatch` |
| 迁移失败 | 自动恢复 `pre-migration` 快照；返回 `409 migration_failed` + 报告 |

---

## 8. 避免高频保存压垮服务器

### 8.1 写入预算

| 指标 | 目标 |
| --- | --- |
| 单活跃会话稳态写入 | ≤ 6 次/分钟（心跳不算持久化写入） |
| S0 事件 | ≤ 60 次/分钟，突发 10 |
| S1 检查点 | ≤ 4 次/分钟 |
| S2 学习批 | ≤ 4 次/分钟 |
| 单节点文件存储并发写 | 目标 100 QPS，压测上限再定 |
| 单用户请求 | 120 次/分钟，突发 20 |

### 8.2 合并与去抖

- 同一 `(userId, worldId)` 的 S1 检查点在 5 秒窗口内合并为一次；
- 位置变化小于 2 m 且朝向变化小于 15° 不触发；
- 同一任务连续目标勾选合并为一个 S0 批（最多 8 个目标）；
- 学习提示在 30 秒窗口内聚合成一条 `hint.batch`；
- 场景切换中的连续传送门只保留最后一个目标。

### 8.3 限流与背压

```text
TokenBucket(userId):
  capacity = 120
  refill = 2/s
  cost: S0=1, S1=2, S2=2, S3=5
  if !take(cost): 429 { retryAfter, code:"rate_limited" }
```

- 优先级队列：S0 > S1 > S2 > S3；队列 > 1,000 事件或 > 5 MB 时，先拒绝 S3，再拒绝 S2，**永不丢 S0**。
- 429 返回 `Retry-After`（秒）；客户端指数退避 + 抖动（1s, 2s, 4s, 8s，上限 60s）。
- 请求体上限：WorldState 512 KB；事件批 64 KB / 100 条；LearningProgress 1 MB。
- 响应压缩：> 4 KB 使用 gzip（Node 内置 `zlib`）。

### 8.4 读放大控制

- `GetWorldState` 支持 `ETag`/`If-None-Match`，未变化返回 `304`；
- 客户端持有 `lastKnownRevision`，恢复时只请求增量（若服务端支持 `sinceRevision`）；
- 禁止客户端每次进入都拉全量 journal；只拉快照 + 必要增量。

---

## 9. 版本升级与回滚时的保存

### 9.1 迁移前备份

- 迁移前把当前 `state.json` 复制到 `revisions/pre-migration-<fromVersion>-<timestamp>.json`；
- 写入 `migration.json`：`fromVersion/toVersion/patchId/startedAt`；
- 迁移成功后写新快照，`save.lastReason=migration`；
- 迁移失败自动恢复备份，状态回到迁移前。

### 9.2 回滚

| 回滚类型 | 行为 | 学习账本 |
| --- | --- | --- |
| 指针回滚（spec 回到旧版本） | 只移动 `currentVersion`，不自动改已迁移存档 | 不变 |
| 存档回滚（恢复迁移前快照） | 用 `pre-migration` 快照覆盖 WorldState，revision+1 | 不变；已发生学习不撤销 |
| 强制重置（管理员） | 新存档从旧 spec 出生点开始；保留学习账本 | 不变；记录 audit |

> 任何回滚都**不能删除 LearningProgress**；世界回滚不是“学习作废”。

---

## 10. 保留、备份与审计

| 数据 | 保留 | 备份 |
| --- | --- | --- |
| 最新 WorldState | 永久 | 每日 |
| 周期快照 | 最近 20 个 revision | 每日打包 |
| 每日快照 | 7 天 | 每日 |
| 每周快照 | 4 周 | 每周 |
| 迁移前快照 | 直到下一个大版本 + 30 天 | 迁移时 |
| journal | 热 90 天；冷归档 2 年 | 每月 |
| LearningProgress | 账号生命周期 | 每日 |
| attempt 不可变文档 | 永久 | 每日增量 |
| 审计日志 | 1 年 | 每月 |

**审计事件**：`state.save`, `state.conflict`, `state.corrupt`, `session.takeover`, `migration.start/success/fail`, `rollback`, `patch.apply`, `isolation.violation`。

---

## 11. 监控与 SLO

| 指标 | 目标 | 告警 |
| --- | --- | --- |
| 保存成功率 | ≥ 99.9% | 5 分钟 < 99% |
| 服务端保存 p95 | ≤ 150 ms | p95 > 300 ms |
| 服务端保存 p99 | ≤ 500 ms | p99 > 1 s |
| 冲突率 | < 1% | > 5% |
| journal 滞后 | < 5 s | > 30 s |
| 恢复成功率 | ≥ 99.5% | < 99% |
| 单节点写入 QPS | < 70% 容量 | > 80% 持续 5 分钟 |
| outbox 积压 | < 100 条/用户 | > 1,000 条 |

指标名建议：`persistence_save_total{result}`, `persistence_save_duration_ms`, `persistence_conflict_total`, `persistence_journal_lag_seconds`, `persistence_recovery_total{result}`, `persistence_outbox_backlog`.

---

## 12. 测试矩阵

| 编号 | 场景 | 步骤 | 预期 |
| --- | --- | --- | --- |
| T1 | 自动保存 | 移动 100 m，停留 20 s | 触发 1 次 S1；位置恢复一致 |
| T2 | 退出保存 | 任务完成后立即退出 | 重进任务完成、奖励不重复 |
| T3 | 场景切换 | 室外→室内→室外 | 两次切换各一次 checkpoint；returnAnchor 正确 |
| T4 | 任务完成 | 完成 quest.00 | S0 事件先落盘；奖励只发一次 |
| T5 | 学习提交 | 提交矩阵活动 | attempt 与世界 evidenceRef 都落盘；`learningEventId` 一致 |
| T6 | 崩溃恢复 | 提交后 kill -9 | 重进恢复到最后 S0；无重复奖励 |
| T7 | 并发冲突 | 两端同时改同一世界 | 后写者 409；合并后不丢事件 |
| T8 | 离线补传 | 断网完成 3 个任务，恢复网络 | outbox 顺序补传；服务端去重 |
| T9 | 版本迁移 | 旧存档进入新版本 | 迁移成功；旧任务/学习进度保留 |
| T10 | 回滚 | 迁移后回滚 | 世界回到旧版本；学习账本不变 |
| T11 | 限流 | 1 分钟发 200 个 S0 | 429 + Retry-After；S0 不丢 |
| T12 | 损坏恢复 | 篡改 state.json | 回退上一快照；告警；不静默新建 |
| T13 | 租约接管 | 两端同时进入 | 后进入者 409；takeover 后旧端写入被拒 |
| T14 | 大存档 | 512 KB 边界 | 413；客户端拆分或压缩 |
| T15 | 时钟偏差 | 客户端时间快 10 分钟 | 服务端时间权威；事件 at 仅作参考 |

---

## 13. 默认参数表

| 参数 | 默认值 | 可配置 |
| --- | --- | --- |
| 心跳间隔 | 30 s | 是 |
| 租约时长 | 120 s | 是 |
| S1 检查点间隔 | 15 s | 是 |
| 位置阈值 | 2 m | 是 |
| 朝向阈值 | 15° | 是 |
| S2 学习批间隔 | 30 s | 是 |
| 单批事件上限 | 100 条 / 64 KB | 是 |
| 全量快照间隔 | 5 min 或 100 事件 | 是 |
| 退出保存超时 | 3 s | 是 |
| outbox 上限 | 5,000 条 / 7 天 | 是 |
| 单用户限流 | 120 次/分钟，突发 20 | 是 |
| State 上限 | 512 KB | 是 |
| LearningProgress 上限 | 1 MB | 是 |
| 快照保留 | 20 revisions + 7 日 + 4 周 | 是 |
| 幂等键保留 | 24 h（事件 30 天） | 是 |

---

## 14. 与其他文档的关系

- 字段定义：`world-state-schema.json`、`learning-progress-schema.json`；
- 接口细节：`api-contract.md`；
- 版本迁移与回滚：`version-migration.md`；
- 物理存储与备份：`database-design.md`；
- 缓存与 ETag：`cache-strategy.md`；
- Godot 调用时序：`persistence-architecture.md` 第 11 节。
