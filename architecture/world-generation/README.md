# 世界生成架构（WGS）

> 版本：1.0.0  
> 日期：2026-12-06  
> 定位：从任意学习内容到可玩课程世界的通用生成架构；不含真实 Godot 场景代码。

## 0. 一句话

**一门课程 = 一个持久世界；一个章节 = 一个模块 + 一个补丁；Godot 运行时零改动。**

WGS 把「课程 + 教材」编译成结构化世界数据，输出现有 `godot-client` 可直接读取的 `world-spec.json`。它复用现有 Learning Design / Game Design 服务，不重写它们；把《秩域·主元盆地》作为线性代数世界的 v1.0.0 基线，不重新设计。

> 本文用 `WorldSpec x.y.z` 表示 `worldVersion`；`schemaVersion` 始终是 `world-spec/1.0`（运行时视图）或 `world-spec/2.0`（系统记录）。

---

## 1. 文档索引

| 文档 | 回答什么问题 |
|---|---|
| [`generation-pipeline.md`](./generation-pipeline.md) | 从用户输入到 Godot 加载的完整流程图、S0–S11 阶段、数据合同、服务接口 |
| [`agent-responsibilities.md`](./agent-responsibilities.md) | A/B/C/D 与 Validator 各自做什么、哪些用 LLM、哪些用程序/DB/规则/缓存 |
| [`token-optimization.md`](./token-optimization.md) | 10 项 Token 优化机制、缓存体系、幂等、上下文预算、成本对比 |
| [`world-template-system.md`](./world-template-system.md) | 8 种 World Grammar、7 种 Biome、槽位语法、布局求解、反固定地图保证 |
| [`incremental-generation.md`](./incremental-generation.md) | 模块模型、WorldPatch 全字段、六种场景、存档迁移、回滚、进度防火墙 |
| [`generation-validation.md`](./generation-validation.md) | 八层验证、68 条规则、ValidationReport、G0–G6、修复路由与重试预算 |
| [`failure-recovery.md`](./failure-recovery.md) | 失败分类、逐阶段降级、检查点、资产缺失阶梯、回滚、运行手册 |
| [`example-workflow.md`](./example-workflow.md) | 物理首次生成 + 线性代数增量补丁 + 同 Runtime 证明 + 成本对比 |

公共类型定义在 [`../schema/schema-common.json`](../schema/schema-common.json)，本架构只引用、不修改。

---

## 2. 五个核心决定

| # | 决定 | 收益 |
|---|---|---|
| 1 | 课程世界持久化，章节用 Patch 扩展 | 玩家进度、NPC 关系、世界状态可累积；不每节课重画地图 |
| 2 | LLM 只做语义；几何/检索/校验/装配程序化 | 坐标不穿模、资产不幻觉、验证可复现 |
| 3 | 资产库不进 Prompt；Agent D 是数据库检索 | 单次省 40k+ token，匹配 0 LLM |
| 4 | 先验证后发布；修复只动一个模块 | 避免「一个门不可达 → 重生成七个区域」 |
| 5 | 编译器输出 `world-spec/1.0` 兼容视图 | 物理与线代共用同一 `WorldAdapter`，不改客户端 |

---

## 3. 角色与成本

| 角色 | 实现 | 新章节调用 |
|---|---|---:|
| Orchestrator | 程序状态机 | 0 |
| Agent A Learning Designer | LLM + 现有校验器 | 1 |
| Agent B Game Designer | LLM + 现有编译器 | 1 |
| Agent C World Architect | LLM + 布局求解器 | 1 |
| Agent D Asset Matcher | 数据库 + 规则 | 0 |
| World Validator | 程序 + 可选语义抽查 | 0–1 小 |

| 场景 | LLM 调用 | Token（估算） |
|---|---:|---:|
| 首次世界 | 4–5 | 55–75k |
| 新章节 | 3–4 | 40–55k |
| 新区域 | 0–1 | 12–18k |
| 修改区域 | 0–1 | 3–8k |
| NPC 对话 | 0–1 小 | 0.4–1.2k |
| 重新进入 | 0 | 0 |

---

## 4. 六种运行场景

1. **首次世界**：建 `CourseWorldManifest`，A→B→C→D，全量验证，编译 Bundle。
2. **新章节**：复用世界身份/Grammar/样式；A/B 生成新章；C 只规划新增区域；输出 `add-chapter` Patch。
3. **新区域**：复用 LD/GD；C 只写一个 region brief；输出 `add-region` Patch。
4. **修改已有区域**：参数化编辑 0 次 LLM；语义重规划 1 次；基线哈希校验。
5. **NPC 对话**：运行时缓存 + 模板；新人格才 1 次小模型。
6. **重新进入**：0 次 LLM；加载存档，必要时应用已批准补丁。

---

## 5. 与现有系统的边界

| 现有资产 | 用法 | 是否修改 |
|---|---|---|
| `world-design-app/lib/learning-design.js` | Agent A 黑盒 | 否 |
| `world-design-app/lib/game-design.js` | Agent B 黑盒 | 否 |
| `world-design-app/lib/scene-design.js` | 可选室内局部布局 | 否 |
| `godot-client` | Runtime | 否 |
| `WorldDesign-矩阵的秩/WorldSpec-矩阵的秩.json` | 线性代数 v1.0.0 基线 | 否 |
| `architecture/schema/schema-common.json` | 公共类型 `$ref` | 否 |

---

## 6. 建议阅读顺序

1. 先看 `generation-pipeline.md` §5 的流程图，建立全局。
2. 再看 `agent-responsibilities.md` §0–§1，理解为什么只有 3 个常驻 LLM。
3. 再看 `token-optimization.md` §2，核对 10 项机制。
4. 实现前看 `incremental-generation.md` §2 与 `generation-validation.md` §2，确认字段与规则。
5. 验收时看 `example-workflow.md` §3 与 §5。

---

## 7. 验收口径

- 两个世界（物理 / 线代）都满足 `WorldAdapter` 必填字段；`errors == []`。
- 线代新章只产生 Patch；旧 7 区域与玩家进度不丢失。
- 资产库 0 次进入 Prompt；重复请求 0 次 LLM。
- 同一 Grammar 的两个世界签名距离 ≥ 0.30，不是换皮。
- 所有验证报告可定位到对象 ID 与修复 owner。
