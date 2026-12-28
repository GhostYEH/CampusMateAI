# Token 优化

> 版本：1.0.0  
> 目标：让 token 消耗与「新增教学内容」成正比，而不是与资产库大小、世界体积、历史章节数量成正比。

## 0. 一句话原则

**能查的不生成，能算的不调用，能缓存的不重发，能增量改的不整份重写。**

---

## 1. 度量口径

每章记录四个数：

| 指标 | 含义 | 采集位置 |
|---|---|---|
| `llmCalls` | 实际模型调用次数（重试另计） | `GenerationRecord.stages[]` |
| `tokensIn/Out` | 每阶段输入/输出 token | 模型响应 usage |
| `cacheHitRate` | L0–L5 命中率 | Orchestrator |
| `tokensPerNewKP` | 总 token ÷ 新增知识点数 | 汇总计算 |

> 估算口径：JSON/中文混合文本按 **1 token ≈ 3 bytes** 保守折算；实际以模型 usage 为准。本文所有数字是预算目标，不是实测值。

---

## 2. 十个机制总表

| # | 机制 | 解决什么浪费 | 主要落点 | 预期节省 |
|---|---|---|---|---|
| 1 | 资产库不进 Prompt | 每次生成都塞 135 KB manifest | S7 Agent D | 单次 40k+ token |
| 2 | 资产数据库检索 | 让模型「记住」资产 | Asset DB + 评分 | 匹配 0 token |
| 3 | 世界生成结果缓存 | 同一输入重复生成 | L0/L1/L5 | 重复请求 100% |
| 4 | 同课程章节增量 | 每章重生成整世界 | CWM + Patch | 60–75% |
| 5 | 只重生成变化模块 | 一个门错重画全图 | 模块哈希 | 修复 70–90% |
| 6 | 结构化 JSON | 长篇解释、重复叙述 | Schema 输出 | 30–50% 输出 |
| 7 | 固定规则程序化 | 让模型做可达性/预算 | Validator | 硬检查 0 token |
| 8 | NPC 对白缓存 | 每个 NPC 每次重写 | 对白缓存 | 80%+ 对话 |
| 9 | 任务模板复用 | 每个任务从零创作 | 12 个模板 | 任务 0 token |
| 10 | 幂等处理 | 重试/刷新导致重复计费 | Idempotency Key | 重复 100% |

---

## 3. 机制 1：不向模型发送完整资产库

### 问题

`godot-client/data/asset-manifest.json` 约 135 KB（≈45k token），`asset-catalog.json` 约 75 KB（≈25k token）。只注入 manifest 一次就 45k；两个都注入约 70k；如果 A/B/C 各注入一次，一章就烧掉 135–210k，还没开始设计。

### 做法

- Prompt 中**永不出现** `asset-manifest.json`、`asset-catalog.json` 原文。
- 只允许出现两类资产信息：
  1. **词汇级**：`{category, kit, styleTags}` 的枚举，≤ 1k token；
  2. **候选级**：D 检索后的 top-3，每条 ≤ 5 个字段，≤ 1.5k token。
- 资产选择由 S7 程序完成，结果作为 `AssetBinding` 注入 S8 汇编，不回流到 C 的 Prompt。

### 验证

- Prompt 审计：任何阶段 prompt 中出现 `asset-manifest` 原文即失败。
- `GenerationRecord` 中 S4 输入 token 不得因资产库变大而增长。

---

## 4. 机制 2：资产数据库检索

### 索引结构

```text
AssetIndex
├─ byId: assetId → {category, kit, tags, dimensions, triangles, license, glb}
├─ byKit: kit.* → assetId[]
├─ byCategory: category → assetId[]
├─ byTag: tag → assetId[]
└─ byDimension: size bucket → assetId[]
```

### 查询流程

```text
需求 {category, kit, tags, dimensions, priority}
 → byCategory ∩ byKit 过滤
 → 标签重合度打分
 → 尺寸比值过滤 [0.6, 1.6]
 → 许可过滤
 → 三角面/预算过滤
 → top-3
```

### 成本

- 常规匹配：0 LLM token，纯索引查询，< 10 ms/需求。
- 歧义裁决：仅当 top1 与 top2 分差 < 0.15，批量一次小模型，≤ 10 项，≤ 1.5k token。
- 负缓存：缺失请求 1 小时内不重复查。

---

## 5. 机制 3：世界生成结果缓存

### 缓存键

```text
stageHash = sha256(
  stageInputHash
  + stageConfigHash
  + promptVersion
  + modelVersion
  + schemaVersion
)
```

- `stageInputHash`：上游产物的规范化哈希（排序、去空白）。
- 命中则直接取 Artifact Store 中的 JSON，不再调用模型。
- 缓存不存自然语言日志，只存结构化产物与 `GenerationRecord` 摘要。

### 失效规则

| 变化 | 失效范围 |
|---|---|
| 教材段落变化 | A → B → C → D → 汇编 |
| 只改语言/受众/时长 | A → B → C → D |
| 只改 Grammar | C → D → 汇编 |
| 只改资产库 | D → 汇编 |
| 只改 Prompt | 对应阶段及其下游 |
| 只改补丁操作 | Patch → 验证 → 汇编 |

---

## 6. 机制 4/5：同课程增量与模块级重生成

### 模块哈希图

```text
mod.core (hub/entry/paths) ──┐
mod.la.rank (v1.0.0, 不变) ──┼──→ world.rank-basin 1.1.0
mod.la.eigen (新增) ─────────┘
```

- 每个模块有 `contentHash`；只有哈希变化的模块进入重生成。
- 新增章节只生成 `mod.la.eigen`，以及必要的 `mod.core` 路径连接补丁。
- 已完成的 `mod.la.rank` 不重跑 A/B/C，不重新匹配资产。

### 效果

| 操作 | 需要重跑的阶段 | 不需要重跑 |
|---|---|---|
| 新章节 | A（新章）→ B → C（增量）→ D（增量） | 旧章节 A/B/C/D、旧资产绑定 |
| 新区域 | C（单区域）→ D（增量） | A、B、旧区域 |
| 修改区域 | 0–1 次 C 或参数化编辑 | A、B、其他区域 |
| 修一个资产 | D（单需求） | A、B、C、其他资产 |

---

## 7. 机制 6：结构化 JSON，而不是长篇解释

### 规则

- 所有 LLM 输出必须通过 JSON Schema；未知字段拒绝。
- 禁止输出「首先……其次……综上所述」；只允许：
  - 结构化字段；
  - `decisions[]` ≤ 5 条，每条 ≤ 20 字；
  - `unresolved[]` 记录不确定项。
- `max_tokens` 按阶段硬限制；超限即失败，不静默续写。
- 修复时只传错误列表与目标片段，不传整份世界。

### 节省来源

| 反模式 | 结构化的替代 | 节省 |
|---|---|---|
| 用 800 字解释为什么这样分区 | `decisions: ["主路串联三座实验设施"]` | ~90% |
| 重复复述知识点全文 | 只写 `kpIds` 引用 | ~95% |
| 输出完整 WorldSpec | 只输出 Patch ops | 60–80% |
| 让模型写坐标 | 输出 `sizeClass`/`distanceClass`，求解器算 | ~100% 坐标 token |

---

## 8. 机制 7：固定规则用程序，不调用 LLM

以下规则**永远不交给模型**：

| # | 规则 | 实现 |
|---|---|---|
| 1 | ID 唯一 | 哈希集合 |
| 2 | 引用存在 | 图遍历 |
| 3 | 区域不重叠 | 多边形相交 |
| 4 | 路径连通 | A* / 并查集 |
| 5 | 传送门成对 | 配对表 |
| 6 | 出生点在可行走面 | 点在多边形内 |
| 7 | 主路宽度 | 几何检查 |
| 8 | 坡度/台阶 | 数值比较 |
| 9 | KP 覆盖 | 覆盖矩阵 |
| 10 | 目标覆盖 | 集合包含 |
| 11 | 误解有失败路径 | 引用检查 |
| 12 | 评估蓝图匹配 | ID/类型比对 |
| 13 | 交互多样性 | 相邻/比例统计 |
| 14 | 任务 DAG 无环 | 拓扑排序 |
| 15 | 门禁可满足 | 前置闭包 |
| 16 | 资产存在 | 索引查询 |
| 17 | 许可可分发 | 白名单 |
| 18 | 尺寸适配 | 比值区间 |
| 19 | 性能预算 | 求和/阈值 |
| 20 | 补丁基线哈希 | sha256 |
| 21 | 版本号递增 | semver 规则 |
| 22 | 存档迁移 dry-run | 迁移函数 |
| 23 | 数组顺序稳定 | 按 ID 排序 |
| 24 | 哈希可复现 | 规范化 JSON |

> 判断标准：如果一条规则能用 50 行代码写完，并且输入是结构化数据，就不要用模型。

---

## 9. 机制 8：NPC 对白缓存

### 缓存键

```text
dialogueKey = sha256(
  npcArchetype
  + knowledgePointId
  + intent
  + hintLevel
  + locale
  + personaVersion
)
```

### 对白维度

| 维度 | 取值 | 说明 |
|---|---|---|
| `intent` | explain / socratic / diagnose / hint / summarize | 讲解、追问、诊断、提示、总结 |
| `hintLevel` | L1 方向 / L2 具体 / L3 接近答案 / L4 演示或跳过 | 与现有提示阶梯一致 |
| `archetype` | guide / teacher / researcher / specialist / companion | 5 类 NPC 原型 |

### 槽位

`{kpName}`、`{formula}`、`{misconception}`、`{evidence}`、`{location}`、`{nextStep}`。

### 命中率

- 同一课程、同一原型、同一 KP：≥ 80%。
- 新 NPC 只有「人格首句 + 名字」需要一次小模型调用（≤ 1k token）；后续全部模板。
- 运行时自由问答才可选小模型，上下文 ≤ 1.2k token；默认关闭。

---

## 10. 机制 9：任务模板复用

Agent B 产出任务意图；S6 用 12 个模板做结构绑定，不再调用 LLM。

| 模板 | 学习者动作 | 典型机制 | 证据 |
|---|---|---|---|
| `orientation` | 移动、对话、看地图 | 导航 | 到达/对话完成 |
| `observe-classify` | 观察、分类 | 分类、匹配 | 分类结果 |
| `assemble` | 组装、连接 | 搭建、连线 | 结构成形 |
| `order` | 排序、排程 | 排序 | 顺序正确 |
| `predict-verify` | 预测、验证 | 调参、预测 | 预测 vs 实际 |
| `measure` | 测量、读数 | 量具、滑块 | 读数记录 |
| `diagnose` | 找故障、解释 | 诊断、对照 | 故障定位 |
| `repair` | 修复、替换 | 修复工序 | 状态恢复 |
| `build` | 建造、布置 | 放置、约束 | 成品满足约束 |
| `route` | 规划路径 | 路线、图 | 路径可达/最优 |
| `teach-back` | 讲给 NPC | 复述、追问 | 讲解评分 |
| `final-audit` | 无提示综合 | 混合判定 | 多题/多步 |

模板只固定「任务骨架 + 证据形式」，不固定题目内容；题目内容来自 B 的任务与 KP。

---

## 11. 机制 10：幂等处理

### 请求幂等

```text
idempotencyKey = sha256(
  courseId | chapterId | normalizedSourceHash | audience
  | duration | language | mode | pipelineVersion
)
```

- 已存在同键结果：直接返回，不调用模型。
- 生成中同键请求：返回 `202 + runId`，不重复启动。
- 失败后可重试，但重试次数计入预算。

### 补丁幂等

- `patchId` 全局唯一；`appliedPatches` 集合记录已应用。
- 同一 `patchId` 再次 apply：返回 `already-applied`，不重复写。
- 补丁操作使用 `expectedHash`；基线不符则拒绝，不做「猜着合并」。

### 确定性 ID（推荐命名）

- 区域：`region.<slug>`，slug 在课程世界内唯一；跨章节冲突时才加前缀，如 `region.eigen.spectral-tower`。
- 任务：`quest.<chapterNo>.<slug>`。
- 交互物：`int.<slug>`，区域前缀可选，如 `int.gallery.pivot-wall`。
- 不使用随机数；同一输入生成同一组 ID。

---

## 12. 上下文装配器（Context Assembler）

每个 LLM 调用前，由程序按固定顺序拼装上下文，并记录 `contextManifest`。

### 分段预算

| 段 | A | B | C | S3 |
|---|---:|---:|---:|---:|
| 稳定前缀（系统 + Schema + Grammar） | 2.5k | 3.0k | 2.5k | 1.0k |
| 任务输入（请求/投影） | 1.0k | 8.0k | 5.0k | 1.0k |
| 检索证据（教材/机制/KP） | 5.0k | 1.5k | 2.0k | 1.0k |
| 输出 Schema 提醒 | 1.5k | 1.3k | 1.0k | 0.5k |
| **输入合计** | **10k** | **13.8k** | **10.5k** | **3.5k** |
| **输出上限** | **12k** | **10k** | **3k** | **0.3k** |

### 拼装顺序

1. 稳定前缀（不变，利于 provider 前缀缓存）。
2. 任务输入（投影，不含全文）。
3. 检索证据（按相关度排序，带 sourceRef）。
4. 输出 Schema 提醒（只放本次需要的字段）。
5. 禁止项清单（短）。

### 截断策略

优先级：ID/目标/误解 > 规则/公式 > 例子 > 背景叙述。超预算时先删例子，再删背景，最后才删规则；不得截断 ID 列表。

### 投影而非全文

| 原始 | 投影 | 大小 |
|---|---|---|
| `LearningDesign` 42 KB | `LearningDigest`：目标、KP、误解、评估蓝图 | ~6k token |
| `GameDesignSpec` 60 KB | `GameDigest`：任务、对象、机制、叙事 | ~5k token |
| `asset-manifest` 135 KB | `AssetVocabulary`：category/kit/tag 枚举 | ~1k token |
| 教材章节 30 KB | 3–5 段检索摘录 | ~5k token |

---

## 13. 缓存体系 L0–L5

| 层 | 键 | 范围 | TTL | 失效 | 预期命中 |
|---|---|---|---|---|---|
| L0 请求 | `idempotencyKey` | 世界/章节 | 永久 | 输入变化 | 重复/重入 100% |
| L1 阶段产物 | `stageHash` | 阶段 | 永久 | 上游/Prompt/模型变化 | 增量 40–70% |
| L2 前缀 | 稳定前缀哈希 | 模型会话 | Provider 管理 | Prompt 编辑 | 同轮 80%+ |
| L3 资产查询 | `requirementHash + assetDbVersion` | 需求 | 24h | 资产库变化 | 70–90% |
| L4 对白 | `dialogueKey` | NPC/KP/意图 | 30d | 人格/KP 变化 | ≥80% |
| L5 Bundle | `specHash + manifestHash` | 构建 | 永久 | 编译变化 | 重入 100% |

**负缓存**：缺失资产请求 1h；失败的 Schema 修复 10min（避免立刻重复坏输出）。

---

## 14. 预算守卫

| 层级 | 上限 | 超限动作 |
|---|---:|---|
| 单阶段 A | 22k | 截断证据，重试一次 |
| 单阶段 B | 22k | 缩减机制子集 |
| 单阶段 C | 14k | 缩减 GD 摘要 |
| 单阶段 S3 | 4k | 直接走规则第一名 |
| 单世界（首次） | 80k | 暂停，要求审批 |
| 单世界（增量） | 60k | 暂停，要求审批 |
| 单次修复 | 6k | 只修一个模块 |
| 单世界重试 | 6 次 | 降级或人工 |

预算不是「花完为止」，而是「超过就停」；所有超限写入 `GenerationRecord` 并触发告警。

---

## 15. 估算对比

> 估算口径：1 token ≈ 3 bytes；naive 指「每次生成都把完整资产库 + 完整教材 + 完整上游 JSON 塞进 Prompt」。

| 场景 | Naive token | WGS token | 节省 | LLM 调用 |
|---|---:|---:|---:|---:|
| 首次世界 | ~240k | ~58k | ~76% | 4–5 |
| 新章节 | ~200k | ~48k | ~76% | 3–4 |
| 新区域 | ~80k | ~15k | ~81% | 1 |
| 修改区域 | ~40k | ~6k | ~85% | 0–1 |
| NPC 对话 | ~8k | ~1k | ~87% | 0–1 小 |
| 重新进入 | ~20k | 0 | 100% | 0 |

**节省的主要来源**：资产库不注入（约 40k/次）、上游 JSON 投影（约 20–30k/次）、增量补丁（约 60–100k/次）、缓存与幂等（重复请求 100%）。

---

## 16. 反模式清单

| 反模式 | 后果 | 正确做法 |
|---|---|---|
| 把 `asset-manifest.json` 放进 Prompt | 一次 40k+ token，且模型仍会选错 | D 检索 top-3 |
| 把整本教材塞进 A | 上下文超限、注意力稀释 | 检索 3–5 段 |
| 让 C 输出坐标 | 穿模、不可达、修复昂贵 | 语义图 + 求解器 |
| 每个 NPC 每次对话都调模型 | 成本随玩家行为爆炸 | 模板 + 缓存 |
| 每个任务从零生成 | 结构不稳定、token 高 | 12 个模板 |
| 一个验证错误重跑整条流水线 | 时间/成本翻倍 | 按 owner 定向修复 |
| 用模型判断资产是否存在 | 幻觉、许可风险 | 索引查询 |
| 没有幂等键 | 刷新/重试重复计费 | `idempotencyKey` |
| 让模型输出 Markdown 解释 | 解析失败、token 浪费 | JSON Schema |
| 所有课程共用一份硬编码地图 | 教学与空间脱节 | Grammar + 内容驱动布局 |

---

## 17. 观测与验收

### 每次生成必须记录

- 每阶段 `inputTokens`、`outputTokens`、`cacheHit`、`retries`、`ms`。
- `contextManifest`：每段来源、token 数、哈希。
- `tokensPerNewKP`：总 token ÷ 新增 KP 数。
- `repairTokens`：修复占总 token 比例。

### 验收阈值

| 指标 | 目标 |
|---|---|
| 首次世界 token | ≤ 80k |
| 新章节 token | ≤ 60k |
| 新区域 token | ≤ 20k |
| 重复请求 LLM 调用 | 0 |
| 资产库进入 Prompt | 0 次 |
| 对白缓存命中 | ≥ 80% |
| 修复 token 占比 | ≤ 25% |

### A/B 测试

- 同一章分别用「naive 全量」与「WGS」生成，比较 token、首轮验证通过率、修复次数、人工评分。
- 只比较结构化指标，不用「感觉更丰富」作为结论。
