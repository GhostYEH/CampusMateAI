# 缓存策略（Cache Strategy）

> 文档版本：1.0　|　适用：WorldSpec 1.0 / WorldState 1.0 / LearningProgress 1.0　|　状态：设计冻结
> 前提：当前后端没有 Redis/Memcached；默认使用**进程内 LRU + HTTP 缓存 + 客户端本地缓存**。Redis 只在多实例部署时作为可选 L2，不进入当前交付。

---

## 1. 目标与非目标

### 1.1 目标

- 让 `GetWorld` / `GetWorldState` / `GetLearningProgress` 的 p95 读取不落到磁盘；
- 让不可变 WorldSpec 可以被长期缓存，避免每次进入世界都传输 150 KB；
- 写后读一致：保存成功后，同一用户立刻读到新 revision；
- 防止缓存击穿、雪崩、脏读和跨用户串数据；
- 多实例部署时可平滑替换为 Redis，而不改业务代码。

### 1.2 非目标

- 缓存不是事实源：任何缓存丢失都必须能从文件/数据库重建；
- 不缓存鉴权结果超过 60 秒；
- 不缓存完整 journal、attempt 事件流、资产二进制；
- 不用缓存替代 revision/CAS 校验。

---

## 2. 缓存对象分类

| 对象 | 可变性 | 是否缓存 | 缓存位置 | 理由 |
| --- | --- | --- | --- | --- |
| WorldSpec 快照 | 不可变 | 是，长期 | 进程 LRU + CDN/HTTP + 客户端 | 150 KB，读多写极少；内容哈希寻址 |
| World manifest（版本列表/当前指针） | 低频变化 | 是，5 分钟 | 进程 LRU | 发布/回滚时失效 |
| WorldIdentity / 角色 | 低频变化 | 是，10 分钟 | 进程 LRU | 权限判断需要；角色变更主动失效 |
| WorldState 最新快照 | 高频变化 | 是，写穿 + 30 秒 | 进程 LRU | 读取热点；写入必须回源校验 revision |
| LearningProgress 聚合 | 中频变化 | 是，60 秒 | 进程 LRU | 读取热点；写入回源 |
| attempt 不可变文档 | 不可变 | 是，长期 | 进程 LRU（小）+ 对象存储 | 按 attemptId 读取 |
| Asset manifest | 内容哈希不可变 | 是，长期 | 进程 LRU + CDN | 135 KB 左右 |
| Session 租约 | 高频变化 | 是，租约时长 | 进程 LRU（权威在存储） | 心跳频繁；过期即失效 |
| Journal / 事件流 | 只追加 | 否（仅尾部窗口） | 不缓存 | 顺序读，缓存收益低 |
| 用户凭据/令牌 | 敏感 | 否 | 不缓存 | 安全 |
| 审计日志 | 只追加 | 否 | 不缓存 | 合规 |

---

## 3. 缓存层级

```mermaid
flowchart LR
  C["Godot / Web 客户端<br/>lastKnownRevision · spec 文件 · outbox"] -->|ETag / If-None-Match| E["CDN / 静态层<br/>不可变 spec · asset manifest"]
  C -->|API| P["Persistence API 进程"]
  P --> L1["L1 进程 LRU<br/>immutable 64 MB + mutable 64 MB"]
  L1 -->|miss| F["File Store / SQLite / Postgres"]
  L1 -.->|多实例可选| L2["L2 Redis<br/>当前不启用"]
  E -->|immutable| C
```

| 层级 | 内容 | 命中目标 | 失效方式 |
| --- | --- | --- | --- |
| L0 客户端 | 当前 WorldState 摘要、spec 文件、outbox | 恢复时减少 1 次全量请求 | 服务端 revision 变化 / 手动刷新 |
| L1 进程 LRU | spec、manifest、identity、state、progress | 读请求 ≥ 90% | TTL + 写穿 + 主动失效 |
| L2 CDN/HTTP | 不可变 spec、asset manifest、静态资产 | spec 下载 ≥ 95% | 内容哈希变更即新 URL |
| L3 Redis（可选） | 与 L1 同键 | 多实例共享 | TTL + 发布订阅失效 |

---

## 4. 键规范与 TTL

### 4.1 键格式

```text
spec:{worldId}:{worldVersion}
manifest:{worldId}
identity:{userId}:{worldId}
state:{userId}:{worldId}
learning:{userId}:{courseId}
attempt:{userId}:{attemptId}
asset-manifest:{manifestHash}
session:{sessionId}
registry:course:{courseId}
registry:world:{worldId}
```

- 所有键必须包含隔离维度（`userId`/`worldId`/`courseId`），禁止只用 `worldId` 缓存用户状态；
- 键长度 ≤ 200 字符；不含邮箱、姓名、令牌；
- 多租户环境可在前缀加 `tenant:{tenantId}:`，当前单租户不需要。

### 4.2 TTL

| 键 | TTL | 说明 |
| --- | --- | --- |
| `spec:*` | ∞（LRU 淘汰） | 内容不可变；新版本新键 |
| `manifest:{worldId}` | 5 min | 发布/回滚主动失效 |
| `identity:*` | 10 min | 角色变更主动失效 |
| `state:*` | 30 s | 写穿更新；CAS 必须回源 |
| `learning:*` | 60 s | 写穿更新 |
| `attempt:*` | ∞（LRU 淘汰） | 不可变 |
| `asset-manifest:*` | ∞（LRU 淘汰） | 内容哈希寻址 |
| `session:*` | 租约剩余时间 | 心跳续期时刷新 |
| `registry:*` | 5 min | 世界列表/课程绑定 |
| 负缓存（不存在） | 30 s | 防止穿透；创建后主动删除 |

### 4.3 HTTP 缓存头

| 资源 | Cache-Control | ETag | 说明 |
| --- | --- | --- | --- |
| `GET /worlds/{id}/versions/{v}/spec` | `public, max-age=31536000, immutable` | `"sha256-<hash>"` | 内容寻址，永不原地变 |
| `GET /worlds/{id}`（manifest） | `private, max-age=60` | `"manifest-<hash8>"` | 当前指针会变 |
| `GET /worlds/{id}/state` | `private, no-cache` | `"rev-42-<checksum8>"` | 必须每次校验 |
| `GET /learning/{courseId}` | `private, no-cache` | `"lrev-17-<checksum8>"` | 必须每次校验 |
| `GET /worlds/{id}/versions` | `private, max-age=60` | 弱 ETag | 版本列表 |

> `no-cache` 不是不缓存，而是每次使用前必须向服务端验证；配合 `If-None-Match` 返回 304，可显著减少传输。

---

## 5. 一致性模型

### 5.1 不可变对象

WorldSpec、asset manifest、attempt 文档一旦写入永不修改：

- 缓存可以永久保留，直到 LRU 淘汰；
- 新版本使用新键，不存在“旧缓存失效”问题；
- `specHash` 同时作为内容校验和 ETag。

### 5.2 可变对象：写穿（write-through）

```text
saveState():
  1. 在锁内读取权威 state
  2. CAS 校验 baseRevision
  3. 写临时文件 + fsync + rename
  4. 更新 L1 `state:{userId}:{worldId}` 为新对象
  5. 返回新 revision

readState():
  1. 查 L1；命中且 `cached.revision >= minRevision` → 返回
  2. miss → 读权威存储 → 回填 L1 → 返回
```

- **CAS 不允许只看缓存**：`baseRevision` 必须与权威存储的最新 revision 比较；缓存只用于读加速。
- 写成功后立即更新缓存，避免“写后读旧值”。
- 写失败不更新缓存；旧缓存保留到 TTL 过期。

### 5.3 学习账本

- `UpdateLearningProgress` 成功后更新 `learning:{userId}:{courseId}`；
- attempt 文档写入后缓存 `attempt:*`；
- 聚合计算（掌握度）在服务端完成，不在客户端缓存里做二次计算。

### 5.4 会话与租约

- 会话租约的权威在存储层（`sessions/<id>.json`）；
- 缓存只保存“当前租约持有者”，TTL = 租约剩余时间；
- 心跳续期时更新缓存 TTL；
- 接管（takeover）时主动删除旧键并写审计。

---

## 6. 失效矩阵

| 事件 | 失效键 | 方式 |
| --- | --- | --- |
| 保存 WorldState | `state:{userId}:{worldId}` | 写穿更新 |
| 学习账本更新 | `learning:{userId}:{courseId}` | 写穿更新 |
| 创建世界 | `registry:world:{worldId}`, `registry:course:{courseId}` | 删除 |
| 发布新版本（UpdateWorld） | `manifest:{worldId}`, `registry:world:{worldId}` | 删除 |
| 应用补丁（ApplyWorldPatch） | `manifest:{worldId}`, `state:*`（受影响用户）、`spec` 新键 | 删除 + 懒加载 |
| 回滚 | `manifest:{worldId}`, `registry:world:{worldId}` | 删除 |
| 角色/选课变更 | `identity:{userId}:{worldId}` | 删除 |
| 会话接管/关闭 | `session:{sessionId}` | 删除 |
| 资产 manifest 更新 | 不失效旧键；新 `manifestHash` 新键 | 版本化 |
| 用户删除 | 所有 `state/learning/identity/session` 前缀 | 前缀删除（后台任务） |

---

## 7. 缓存击穿、雪崩、穿透

| 问题 | 方案 |
| --- | --- |
| 热点 key 过期瞬间大量回源 | **单飞（single-flight）**：同一 key 只允许一个回源 Promise，其他请求 await 结果 |
| 大量 key 同时过期 | TTL 加 ±10% 随机抖动；spec 永不过期 |
| 查询不存在的世界/用户 | 负缓存 30 秒；创建后主动删除 |
| 缓存层故障 | 降级直读存储；记录 `cache_degraded`，不影响正确性 |
| 大对象反复序列化 | 缓存已解析对象（不可变），不缓存 JSON 字符串再每次 parse |
| LRU 被大对象污染 | 单条上限 1 MB；spec 与 state 分池 |

单飞伪代码：

```text
async function getOrLoad(key, loader):
  if cache.has(key): return cache.get(key)
  if inflight.has(key): return inflight.get(key)
  const p = loader().then(v => { cache.set(key, v, ttl); return v })
                     .finally(() => inflight.delete(key))
  inflight.set(key, p)
  return p
```

---

## 8. 容量与淘汰

### 8.1 默认容量

| 池 | 容量 | 内容 | 淘汰 |
| --- | --- | --- | --- |
| immutable | 64 MB | spec、asset manifest、attempt | LRU |
| mutable | 64 MB | state、learning、identity、manifest | LRU |
| 单条上限 | 1 MB | 超过不缓存，直接回源 | — |

### 8.2 估算

- WorldSpec 约 150 KB；1,000 个世界 × 3 个常用版本 = 450 MB，超过 64 MB，因此只缓存热点世界；冷世界回源。
- WorldState 约 20–80 KB；128 MB 可容纳约 1,600–6,400 份热点状态。
- 10,000 DAU、每人 2 个世界，活跃 10%：约 2,000 份状态 ≈ 100–160 MB；需要按实际命中率调池大小或启用 Redis。
- 资产 manifest 135 KB × 20 个版本 ≈ 2.7 MB，可全量缓存。

### 8.3 淘汰策略

- LRU + 访问计数；spec 池优先保留当前 `currentVersion`；
- 迁移/回滚期间临时提高 spec 池容量，避免新版本频繁回源；
- 不在请求路径做全量清理；后台每 60 秒清理过期键。

---

## 9. 多实例与 Redis 预留

当前不启用 Redis。若部署多实例：

| 问题 | 方案 |
| --- | --- |
| L1 各自为政 | 引入 L2 Redis，键与 TTL 相同 |
| 写后其他实例读旧 | 写穿 L2 + 发布 `state.updated` 事件；其他实例删除 L1 |
| 会话租约 | 必须用 Redis 原子 `SET NX PX` 或数据库行锁，不能只用进程锁 |
| 缓存一致性 | 以存储层 revision 为准；L2 只做加速 |
| 故障降级 | Redis 不可用 → 直读存储；不影响正确性 |

Redis 键示例：

```text
l2:state:{userId}:{worldId}     TTL 30s
l2:learning:{userId}:{courseId} TTL 60s
l2:session:{sessionId}          TTL lease
```

> 引入 Redis 属于 P2/P3 扩容，不在本次交付范围；接口 `CachePort` 已预留。

---

## 10. 安全与隐私

- 缓存键不得包含邮箱、手机号、姓名、令牌；
- 用户状态缓存必须带 `userId`，禁止跨用户命中；
- 进程内缓存不落盘；Redis 若启用必须加密连接、禁止公网；
- 学习数据属于敏感数据，日志中只记录 `userId` 哈希前缀，不记录答题正文；
- 调试接口不得导出缓存内容；
- 用户删除账号时，按前缀清理 `state/learning/identity/session` 缓存并记录审计。

---

## 11. 监控指标

| 指标 | 目标 | 说明 |
| --- | --- | --- |
| `cache_hit_ratio{pool}` | immutable ≥ 95%，mutable ≥ 80% | 低于目标先看容量 |
| `cache_load_duration_ms` | p95 < 20 ms | 回源耗时 |
| `cache_singleflight_wait_ms` | p95 < 50 ms | 击穿保护 |
| `cache_evictions_total` | 平稳 | 突增说明容量不足 |
| `cache_degraded_total` | 0 | 缓存故障降级次数 |
| `etag_304_ratio` | ≥ 60% | 客户端条件请求效果 |
| `spec_download_bytes` | 下降趋势 | 内容寻址生效 |

---

## 12. 测试用例

| 编号 | 场景 | 预期 |
| --- | --- | --- |
| C1 | 连续两次 GetWorld 同一版本 | 第二次命中 L1，不读磁盘 |
| C2 | 保存后立即 GetWorldState | 返回新 revision，不返回旧缓存 |
| C3 | 两个用户同一 worldId | 各自命中自己的 state 键，不串数据 |
| C4 | 发布新版本 | manifest 失效；旧 spec 仍可按版本读取 |
| C5 | 回滚 | 当前指针失效；旧 spec 命中 |
| C6 | 热点 key 过期并发 100 请求 | 只回源 1 次（单飞） |
| C7 | 缓存进程重启 | 全部 miss，直读存储，结果正确 |
| C8 | 负缓存后创建世界 | 创建后立即读到，不等待 30 秒 |
| C9 | Redis 故障（未来） | 降级直读，错误率不升高 |
| C10 | 用户删除 | 前缀缓存清理，无残留 |

---

## 13. 与其他文档的关系

- 数据合同：`world-state-schema.json`、`learning-progress-schema.json`；
- 保存协议：`save-policy.md`；
- 接口 ETag/304：`api-contract.md`；
- 物理存储：`database-design.md`；
- 多实例升级：`database-design.md` 的 PostgreSQL/Redis 章节。
