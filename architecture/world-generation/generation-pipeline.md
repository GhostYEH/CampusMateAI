# 世界生成流水线

> 版本：1.0.0  
> 适用范围：从用户输入到 Godot 加载的完整生成链  
> 上游合同：`world-design/01-chapter-spec.md`、`world-design/02-world-spec.md`、`architecture/schema/schema-common.json`  
> 下游运行时：`godot-client`（只读，不修改）

## 0. 一句话定义

世界生成系统（World Generation System，WGS）把「课程 + 学习材料」编译成**一门课程一个、可持续扩展的课程世界**，并输出 Godot 现有 `WorldAdapter` 可以直接读取的 `world-spec.json`。章节不是新地图，而是课程世界的一个**模块 + 补丁**。

它不手工设计某一关，也不生成 Godot 场景代码；它生成的是**结构化世界数据、增量补丁、验证报告和运行时视图**。

---

## 1. 输入、输出与边界

### 1.1 输入

```json
{
  "course": "大学物理",
  "chapter": "经典力学：质点动力学",
  "sourceText": "教材章节、讲义或教师材料（可选）",
  "audience": "undergraduate",
  "durationMinutes": 90,
  "language": "zh-CN",
  "mode": "first-world | extend-world | add-region | modify-region",
  "idempotencyKey": "由调用方或 S0 计算"
}
```

`course` 决定 `worldId`；`chapter` 决定 `chapterId` 与模块 ID。没有 `chapter` 时，按课程的第一章处理。

### 1.2 输出

| 产物 | 说明 | 是否进入运行时 |
|---|---|---|
| `CourseWorldManifest` | 课程世界的身份、模块、章节、补丁、版本索引 | 否 |
| `LearningDesign` / `LearningPlan` | 复用现有 Agent A 合同，不新增字段 | 否 |
| `GameDesignSpec` | 复用现有 Agent B 合同，不新增字段 | 否 |
| `WorldPlan` | Agent C 的语义空间规划，不含精确坐标 | 否 |
| `WorldSpec 2.0` | 通用语义世界文档，`schemaVersion: world-spec/2.0` | 否（系统记录） |
| `WorldPatch` | 增量补丁，含新增/修改/删除/依赖/版本/回滚 | 否 |
| `ValidationReport` | 八层验证结果与修复建议 | 否 |
| `RuntimeView 1.0` | 现有 Godot 读取的扁平合同，`schemaVersion: world-spec/1.0` | 是 |
| `asset-manifest.json` | 运行时资产清单，只含被引用且可解析的资产 | 是 |
| `style-profile.json` | 调色、相机、材质角色 | 是 |
| `GenerationRecord` | 本次运行的分阶段 token、耗时、缓存、重试 | 否 |

### 1.3 硬边界

- **不修改 `godot-client`**：不加脚本、不改场景、不改 `WorldAdapter`。只替换 `data/world-spec.json` 与 `data/asset-manifest.json`。
- **不重写 Learning Design / Game Design**：`world-design-app/lib/learning-design.js`、`game-design.js` 作为黑盒服务消费；不修改其 Schema、Prompt 或校验器。
- **不重新设计《秩域·主元盆地》**：现有 `WorldSpec-矩阵的秩.json` 作为线性代数世界的 v1.0.0 基线，原样登记，不重绘、不改名、不重排。
- **不生成真实 Godot 场景代码**：本文只定义数据合同、接口和流程；不产出 `.gd`、`.tscn`。
- **不把模板当固定地图**：模板只给空间语法和约束，具体结构由教学内容决定（见 `world-template-system.md`）。

---

## 2. 六个关键设计决定

| # | 决定 | 原因 |
|---|---|---|
| 1 | **一门课程 = 一个持久世界**；章节 = 模块 + 补丁 | 避免每节课重生成地图；玩家进度、NPC 关系、世界状态可累积 |
| 2 | **LLM 只做语义决策**；几何、检索、校验、装配全部程序化 | 坐标和碰撞不适合让模型猜；程序更快、更稳、更便宜 |
| 3 | **资产库永不进入 Prompt**；Agent D 是数据库检索服务 | 资产清单 135 KB，整包注入一次就抵消整章预算 |
| 4 | **先验证、后发布**；修复是定向的，不是整世界重来 | 避免「一个门不可达 → 重生成七个区域」 |
| 5 | **运行期合同不变**：编译器输出 `world-spec/1.0` 兼容视图 | Godot 零改动，两个课程共用同一 Runtime |
| 6 | **幂等键 + 内容寻址缓存**：重复请求 0 次 LLM | 同一输入重复生成、重新进入世界都不应再花钱 |

---

## 3. 系统组件

```mermaid
flowchart LR
  API["Generation API<br/>提交 / 查询 / 补丁"] --> ORC["Orchestrator<br/>状态机 · 预算 · 重试 · 锁"]
  ORC --> A["Agent A<br/>Learning Designer"]
  ORC --> B["Agent B<br/>Game Designer"]
  ORC --> C["Agent C<br/>World Architect"]
  ORC --> D["Agent D<br/>Asset Matcher"]
  A --> AS[("Artifact Store<br/>内容寻址")]
  B --> AS
  C --> AS
  D --> ADB[("Asset DB<br/>manifest + catalog")]
  ORC --> CWS[("Course World Store<br/>manifest / modules / patches")]
  ORC --> VAL["World Validator<br/>八层校验（V8 可选）"]
  VAL --> AS
  CWS --> COMP["Runtime Compiler<br/>2.0 → 1.0 投影"]
  COMP --> BUNDLE["RuntimeBundle<br/>world-spec.json + manifest"]
  BUNDLE --> GODOT["Godot WorldAdapter<br/>WorldManager → Builders"]
  ORC --> REC["GenerationRecord<br/>token / 耗时 / 缓存"]
```

| 组件 | 职责 | 实现 | 是否 LLM |
|---|---|---|---|
| Orchestrator | 阶段推进、幂等、缓存、预算、重试、检查点、世界锁 | 程序状态机 | 否 |
| Agent A | 解析材料、知识点、先修、目标、难点、评估标准 | 现有 Learning Design 服务 + 校验器 | 是，1 次 |
| Agent B | 知识点 → 任务、教学方式、实验/探索/解谜/对话、剧情与奖励 | 现有 Game Design 服务 + 校验器 | 是，1 次 |
| Agent C | 世界主题、区域图、建筑/地标/NPC/任务落点 | LLM 语义规划 + 布局求解器 | 是，1 次 |
| Agent D | 资产查询、匹配、替代、缺失请求 | 数据库检索 + 规则引擎 | 否 |
| World Validator | Schema、资产、空间、教学映射、任务逻辑、性能、幂等 | 程序校验器 + 可选语义抽查 | 否（可选小模型） |
| Runtime Compiler | 模块合并、2.0 → 1.0 投影、规范化、哈希 | 程序 | 否 |

---

## 4. 数据契约

### 4.1 复用的既有合同（不改）

| 合同 | 生产方 | WGS 消费的字段 | 说明 |
|---|---|---|---|
| `LearningDesign` | Agent A / 现有服务 | `designId`、`basicInformation`、`learningObjectives`、`knowledgeStructure`、`misconceptions`、`assessmentDesign`、`quality` | 不复制知识点；`kp.*`、`goal.N` 原样引用 |
| `LearningPlan` | Agent A / 现有服务 | `knowledgePoints[].content`、`goals[].worldAffordance`、`goals[].evidenceRubric`、`lessonFlow` | 世界规划需要的教学上下文 |
| `GameDesignSpec` | Agent B / 现有服务 | `gameDesignId`、`gameSetting`、`missions`、`levels`、`gameTasks`、`gameObjects`、`rewards`、`mechanicPlan`、`sceneInterface` | 不复制任务正文；`task.N` 原样引用 |
| `SceneDesignSpec` | 现有 Scene Design（可选） | `sceneDesignId`、`grammar`、`biome`、`blockout`、`taskBindings`、`assets` | 仅用于室内/单个活动局部布局，不承担宏观世界 |

> 现有 `schema-common.json` 已定义公共类型：`id`、`worldId`、`version`、`condition`、`effect`、`revision`、`provenance`、`quality`、`extensions`。WGS 的新合同全部 `$ref` 这些定义，不重复造一套 ID/版本/条件语法。

### 4.2 `WorldPlan`（Agent C 输出，无精确坐标）

```ts
interface WorldPlan {
  planVersion: "1.0";
  worldId: string;                 // world.force-field
  chapterId: string;               // chap.ph.newton
  grammar: string;                 // grammar.laboratory
  biome: string;                   // biome.industrial-basin
  themeStatement: string;          // ≤ 80 字
  spatialThesis: string;           // 一句话：空间如何服务教学
  regions: Array<{
    regionId: string;              // region.vector-plaza
    role: "entry" | "hub" | "teaching" | "exploration" | "challenge" | "climax";
    name: string;
    teachingPurpose: string;       // ≤ 120 字
    kpIds: string[];
    objectiveIds: string[];
    sizeClass: "S" | "M" | "L";
    distanceClass: "near" | "mid" | "far";
    adjacency: string[];           // 只写 regionId，不写坐标
    landmark?: { name: string; conceptRef: string };
    interior?: { required: boolean; function: string };
  }>;
  links: Array<{
    linkId: string;                // path.spectral-bridge
    from: string;
    to: string;
    kind: "main" | "branch" | "loop" | "portal";
    distanceClass: "near" | "mid" | "far";
    gate?: { type: "quest" | "assessment" | "item"; ref: string };
  }>;
  anchors: {
    spawnRegionId: string;
    climaxRegionId: string;
    npcSlots: Array<{ npcId: string; regionId: string; role: string }>;
  };
  decisions: string[];             // ≤ 5 条，每条 ≤ 20 字
  unresolved: Array<{ field: string; reason: string }>;
}
```

**约束**：`WorldPlan` 不出现 `[x, y, z]`、不出现 `assetId`、不出现对话正文。坐标由 S5 布局求解器生成；资产由 S7 绑定；对白由模板/缓存生成。

`role` 是语义角色，映射到 Grammar 槽位：`entry→entry`、`hub→hub`、`teaching/challenge→teaching`、`exploration→optional`、`climax→climax`。

### 4.3 `WorldSpec 2.0` 与 `RuntimeView 1.0`

| 文档 | `schemaVersion` | 用途 | 消费者 |
|---|---|---|---|
| `WorldSpec 2.0` | `world-spec/2.0` | 系统记录：模块化、可修订、可补丁、含 `revision` 与 `provenance` | WGS、Validator、未来的通用 Runtime |
| `RuntimeView 1.0` | `world-spec/1.0` | 现有 Godot 的扁平合同：`regions[]`、`buildings[]`、`npcs[]`、`quests[]` 等 | `godot-client/scripts/autoload/WorldAdapter.gd` |

**投影规则**：

1. 2.0 是唯一事实源；1.0 是只读投影，不反向写回。
2. 1.0 必须保留 `WorldAdapter._validate()` 要求的全部顶层字段（见第 8 节）。
3. 新生成/新版本的 1.0 数组按 ID 排序，保证哈希稳定；`world.rank-basin` v1.0.0 基线视图直接复用源文件字节，不重排，以保证与既有 JSON 字节级一致。
4. 2.0 的 `revision`、`modules`、`quality`、`extensions` 不进入 1.0 的必填字段，必要时放入 `extensions`。
5. 《秩域》基线 v1.0.0 的 1.0 视图必须与 `WorldDesign-矩阵的秩/WorldSpec-矩阵的秩.json` 字节级一致；任何差异都视为投影缺陷（仅此基线要求字节级，其他世界按规范化哈希比较）。
6. `learningMappings` 保留 `regionIds[]`；可附加 `worldRegionId` 兼容单值查询，但两者都指向同一区域/室内。

### 4.4 `CourseWorldManifest`（课程世界索引）

```ts
interface CourseWorldManifest {
  manifestVersion: "1.0";
  worldId: string;                 // world.rank-basin
  courseId: string;                // course.linear-algebra
  title: string;
  language: string;
  status: "draft" | "active" | "frozen";
  worldVersion: string;            // 1.1.0
  worldStateSchemaVersion: string; // world-state/2.0
  saveRevision: number;            // 4
  identity: {
    theme: string;
    premise: string;
    macroGrammar: string;          // grammar.academy
    biome: string;                 // biome.historic-quarter
    styleProfileRef: string;       // sha256:...
  };
  spatial: {
    bounds: { x: [number, number]; y: [number, number]; z: [number, number] };
    originRegionId: string;
    reservedExpansion: Array<"north" | "south" | "east" | "west">;
  };
  modules: Array<{
    moduleId: string;              // mod.la.rank
    chapterId: string;
    kind: "core" | "chapter" | "link" | "shared";
    contentHash: string;
    dependencies: string[];
    objectCounts: Record<string, number>;
  }>;
  chapters: Array<{
    chapterId: string;
    title: string;
    learningDesignHash: string;
    gameDesignHash: string;
    moduleIds: string[];
    worldVersionAdded: string;
    status: "planned" | "generated" | "validated" | "published";
  }>;
  patches: Array<{ patchId: string; from: string; to: string; status: string }>;
  compiled: { runtimeViewHash: string; compiledAt: string };
  provenance: object;              // schema-common $defs/provenance
  quality: object;                 // schema-common $defs/quality
}
```

### 4.5 `WorldPatch` 与 `ValidationReport`

完整字段见 `incremental-generation.md` 与 `generation-validation.md`。这里只固定两条：

- `WorldPatch` 必须包含 `patchId`、`base`、`target`、`ops`、`dependencies`、`affectedModules`、`rollback`、`validation`。
- `ValidationReport` 必须包含 `reportId`、`specHash`、`status`、`summary`、`checks[]`、`repairPlan`。

### 4.6 `GenerationRecord`

```json
{
  "runId": "run.20261206.0001",
  "worldId": "world.force-field",
  "chapterId": "chap.ph.newton",
  "mode": "first-world",
  "idempotencyKey": "sha256:...",
  "stages": [
    {"stage": "S1", "model": "...", "inputTokens": 6100, "outputTokens": 9800, "cacheHit": false, "ms": 42000, "retries": 0}
  ],
  "totals": {"llmCalls": 5, "tokens": 57900, "ms": 196000, "cacheHitRate": 0.18},
  "validation": {"fatal": 0, "major": 0, "minor": 2},
  "artifacts": {"worldSpecV2": "sha256:...", "runtimeView": "sha256:...", "patch": null}
}
```

> `stages` 只展示 S1 一条；`totals` 对应物理首次生成的完整 5 次调用（见 `example-workflow.md`）。

---

## 5. 完整流程图：用户输入 → Godot 加载

```mermaid
flowchart TD
  U["用户输入<br/>课程 / 章节 / 教材"] --> S0["S0 Intake<br/>规范化 · 幂等键 · 预算"]
  S0 --> Q0{"L0 请求缓存命中？"}
  Q0 -- "是：重复请求 / 重新进入" --> LOAD["加载已有 WorldSpec + 存档<br/>0 次 LLM"]
  LOAD --> S11["S11 Godot WorldAdapter 加载<br/>WorldManager → Builders → 可玩地图"]
  Q0 -- "否" --> MODE{"生成模式"}
  MODE -- "首次世界" --> NEW["创建 CourseWorldManifest"]
  MODE -- "新章节 / 新区域 / 修改" --> CWM["加载 CWM + 模块索引 + 基线哈希"]

  NEW --> REUSE{"已有 LD / GD？"}
  CWM --> REUSE
  REUSE -- "否：新章节" --> S1["S1 Agent A 学习设计<br/>LLM · LearningDesign"]
  REUSE -- "是：新区域 / 修改" --> S3["S3 Grammar / Biome 选择<br/>规则引擎 + 可选小模型"]
  S1 --> G1{"G1 教学校验"}
  G1 -- "失败" --> R1["定向修复 A ≤2 次"]
  R1 --> G1
  G1 -- "通过" --> S2["S2 Agent B 游戏设计<br/>LLM · GameDesignSpec"]
  S2 --> G2{"G2 玩法校验"}
  G2 -- "失败" --> R2["定向修复 B ≤2 次"]
  R2 --> G2
  G2 -- "通过" --> S3
  S3 --> S4["S4 Agent C 世界规划<br/>LLM · 语义区域图（无坐标）"]
  S4 --> G3{"G3 规划校验"}
  G3 -- "失败" --> R3["定向修复 C ≤2 次"]
  R3 --> G3
  G3 -- "通过" --> S5["S5 布局求解器<br/>程序 · 多边形 / 路径 / 锚点"]
  S5 --> S6["S6 任务 / NPC 绑定<br/>模板 + 缓存"]
  S6 --> S7["S7 Agent D 资产匹配<br/>数据库检索 · 0 LLM"]
  S7 --> S8["S8 WorldSpec 汇编<br/>程序 · 2.0 + 1.0 Runtime View"]
  S8 --> G4{"G4 八层验证"}
  G4 -- "失败" --> RP["修复路由<br/>最小模块重生成<br/>≤2/阶段 · ≤6/世界"]
  RP --> S8
  G4 -- "通过" --> FIRST{"首次世界？"}
  FIRST -- "是" --> S10["S10 编译 RuntimeBundle<br/>world-spec.json + manifest"]
  FIRST -- "否" --> S9["S9 生成 WorldPatch<br/>新增 / 修改 / 删除 / 依赖"]
  S9 --> G5{"G5 Patch 验证<br/>含存档迁移 dry-run"}
  G5 -- "失败" --> RP
  G5 -- "通过" --> APPLY["原子应用 + 版本 +1<br/>快照 · 存档迁移"]
  APPLY --> S10
  S10 --> G6{"G6 Runtime 冒烟"}
  G6 -- "失败" --> RB["回滚到上一 Bundle"]
  RB --> S10
  G6 -- "通过" --> S11
```

**纯文本备用视图**：

```text
S0 输入/幂等
 ├─ L0 命中 → 直接加载已有世界（0 LLM）
 └─ 未命中
     ├─ 首次 → 建 CWM → A → G1 → B → G2
     └─ 增量 → 载入 CWM/模块 → [复用 LD/GD?] → (A→G1→B→G2) 或跳过
 → S3 Grammar/Biome → S4 C 语义规划 → G3 → S5 布局求解
 → S6 任务/NPC 绑定 → S7 D 资产匹配 → S8 汇编 → G4 八层验证
    ├─ 失败 → 定向修复路由 → 回到 S8（有界）
    └─ 通过 → 首次? → S10 编译 → G6 冒烟 → S11 Godot
                └ 增量 → S9 Patch → G5 → 原子应用 → S10
```

### 5.1 阶段表

| 阶段 | 输入 | 输出 | 执行者 | LLM | 缓存键 | 验证门 |
|---|---|---|---|---|---|---|
| S0 | 用户请求、教材 | 规范化请求、`idempotencyKey`、预算 | Orchestrator | 否 | `sha256(course+chapter+normalizedSourceHash+audience+duration+language+mode+pipelineVersion)` | G0 |
| S1 | 请求、教材摘录 | `LearningDesign` + `LearningPlan` | Agent A | 是，1 次 | `sha256(request+sourceHash+promptVersion+model+audience+duration+language)` | G1 |
| S2 | LD 投影、机制目录子集 | `GameDesignSpec` | Agent B | 是，1 次 | `sha256(ldHash+mechanicCatalogVersion+promptVersion+model+constraints)` | G2 |
| S3 | LD、GD、受众、时长、资产可用性 | `GrammarDecision`（grammar + biome + 备选） | 规则引擎（可选小模型） | 0–1 次小模型 | `sha256(ldHash+gdHash+grammarCatalogVersion)` | G3 前置 |
| S4 | GD 摘要、KP 空间 affordance、Grammar 约束 | `WorldPlan` | Agent C | 是，1 次 | `sha256(gdHash+grammarVersion+planPromptVersion+model)` | G3 |
| S5 | `WorldPlan`、尺寸类、距离类 | `WorldLayout`（多边形/路径/锚点） | Layout Solver | 否 | `sha256(planHash+solverVersion+seed)` | G3 空间部分 |
| S6 | GD 任务、WorldPlan、NPC 原型 | `QuestBinding`、`NPCPlacement`、对白引用 | Binder + 模板缓存 | 否（新人格 0–1 小模型） | `sha256(gdHash+planHash+templateVersion)` | G4 |
| S7 | 资产需求列表、Asset DB | `AssetBinding[]`、`MissingAssetRequest[]` | Agent D | 否 | `sha256(requirementsHash+assetDbVersion)` | G4 资产层 |
| S8 | 模块、WorldPlan、绑定、样式 | `WorldSpec 2.0` + `RuntimeView 1.0` | Compiler | 否 | `sha256(moduleHashes+compilerVersion)` | G4 |
| S9 | 基线、变更模块、目标版本 | `WorldPatch` | Compiler | 否 | `sha256(baseHash+opsHash+patchVersion)` | G5 |
| S10 | 通过验证的 spec、资产清单 | `RuntimeBundle` | Compiler | 否 | `sha256(specHash+manifestHash)` | G6 |
| S11 | Bundle + 存档 | 可玩世界 | Godot | 否 | — | 冒烟 |

> 首次世界 S3 用 LD/GD 选择 Grammar/Biome；扩展场景先继承 `CourseWorldManifest.identity.macroGrammar`，只有内容强冲突才重选，因此 S3 可以是 0 token。

---

## 6. 关键阶段说明

### 6.1 S0：幂等键与预算

`idempotencyKey = sha256(courseId | chapterId | normalizedSourceHash | audience | duration | language | mode | pipelineVersion)`。同一个键再次提交时，直接返回已存在的 `WorldSpec`/`WorldPatch`，不调用任何模型。预算在 S0 写入 `GenerationRecord`：单章 token 上限、单世界上限、重试上限。

### 6.2 S3：主题与 Grammar 选择

先由规则引擎按「知识形态 × 教学法 × 时长 × 受众 × 资产可用性」打分，取前 3 个候选；只有 top1 与 top2 分差小于 0.08 时才调用一次小模型做 tie-break。输出只有 `grammarId`、`biomeId`、`rationale`（≤ 40 字）三个字段。详细规则见 `world-template-system.md`。

### 6.3 S4 / S5：语义与几何分离

Agent C 只输出**区域图**：每个区域做什么、和谁相邻、属于近/中/远哪一层、放什么地标。它不输出坐标。布局求解器按 Grammar 的拓扑约束、尺寸类、距离类，用确定性算法生成多边形、路径点、建筑 footprint、NPC/传送门锚点。这样既省 token，又避免「模型写出穿墙坐标」。

### 6.4 S6：任务与 NPC 绑定

Agent B 已经产出任务、对象、奖励和机制；S6 不再让 LLM 重写任务，而是做四件事：

1. 把 `gameTasks` 映射到 `regionId` / `interactableId`；
2. 从 12 个任务模板中选型（观察、分类、组装、排序、预测、测量、诊断、修复、建造、路线、教回、终审）；
3. 从对话缓存中取 NPC 台词，按 `{kpName}`、`{formula}`、`{misconception}` 等槽位填充；
4. 生成 `quests[]`、`activities[]`、`interactables[]`、`learningMappings[]`。

### 6.5 S7：资产匹配

Agent D 拿到的是**需求列表**，不是整个世界：`{semanticRole, category, dimensions, styleTags, kit, priority}`。它查询 `asset-manifest.json` + `asset-catalog.json` 的联合索引，按 kit、类别、标签、尺寸、许可、预算打分，返回每个需求的前 3 个候选。模型不参与常规匹配；只有候选分差过小且语义歧义时，才做一次批量小模型裁决。详见 `agent-responsibilities.md`。

### 6.6 S8：汇编与 Runtime View

Compiler 按模块依赖顺序合并对象，检查 ID 冲突，写入 `revision`，规范化为排序后的 JSON，计算 `specHash`，再投影出 1.0 扁平视图。投影只做字段映射和数组展开，不改变语义。

### 6.7 S9：补丁而不是重生成

增量模式不重新输出整份 `WorldSpec`，只输出 `WorldPatch`：新增哪些区域、修改哪条路径、删除哪些道具、依赖哪些旧补丁、目标版本、存档迁移和回滚方案。详见 `incremental-generation.md`。

---

## 7. 六种运行场景

| 场景 | 触发 | LLM 调用 | 主要动作 | 输出 |
|---|---|---|---|---|
| 首次世界生成 | 新课程、第一章 | 4–5 次（A/B/C + 可选主题） | 建 CWM、全量规划、全量资产匹配、全量验证 | `WorldSpec 1.0.0` + Bundle |
| 新章节生成 | 同课程、下一章 | 3–4 次（A/B/C） | 复用 CWM/Grammar/样式；新增模块；生成 Patch | `WorldPatch` + `1.1.0` |
| 新区域扩展 | 同章节、加探索区 | 1 次（C 的 region brief） | 复用 LD/GD；只规划新区域；补路径与资产 | `WorldPatch` + `1.x.0`（minor +1） |
| 修改已有区域 | 修导航/换主题/补内容 | 0–1 次 | 参数化编辑或单区域重规划；基线哈希校验 | `WorldPatch` + `1.0.x` |
| NPC 对话 | 运行时玩家交互 | 0–1 次小模型 | 检索人格 + KP 事实 + 提示层级；模板填充；缓存 | 对白文本 |
| 重新进入已有世界 | 玩家再次打开 | 0 次 | 加载存档；检查版本；必要时应用已批准补丁 | 直接进入 |

每种的详细步骤、输入输出、失败处理见 `incremental-generation.md`。

---

## 8. 与 Godot Runtime 的桥接（不改客户端）

### 8.1 运行时读取链

```text
res://data/world-spec.json          ← RuntimeView 1.0
        │
        ▼
WorldAdapter.gd                     ← 校验 / 建索引 / 提供 get_*()
        │
        ▼
WorldManager.gd                     ← 按 region / building / interior 构建
        ├── TerrainBuilder.gd
        ├── SceneryBuilder.gd
        ├── BuildingLoader.gd
        ├── InteriorBuilder.gd
        ├── NPCManager.gd
        └── QuestManager.gd
```

`WorldAdapter` 只认字段，不认学科。它不检查「这是线性代数还是物理」，只检查：

- 必填顶层字段是否存在；
- 各对象数组是否存在、ID 是否唯一；
- `assetReferences` 是否能在 `asset-manifest.json` 找到；
- `learningMappings` 是否指向已知区域（客户端只检查 `worldRegionId`/`regionId`；1.0 的 `regionIds[]` 由 WGS V1-07 检查）；
- 计数是否与《秩域》基线一致（**仅 warning，不阻断**）。

### 8.2 RuntimeView 1.0 必填字段

`schemaVersion`、`worldId`、`worldVersion`、`title`、`worldTheme`、`worldPremise`、`coordinateSystem`、`worldScale`、`regions`、`terrain`、`paths`、`buildings`、`interiors`、`landmarks`、`npcs`、`quests`、`activities`、`interactables`、`spawnPoints`、`portals`、`navigation`、`assetReferences`、`missingAssets`、`learningMappings`、`assessmentPlan`、`telemetry`、`performanceBudget`、`artDirection`、`provenance`。

### 8.3 部署方式（发布阶段）

| 步骤 | 动作 | 是否改代码 |
|---|---|---|
| 1 | 把 Bundle 内 `RuntimeView 1.0` 替换到 `godot-client/data/world-spec.json` | 否 |
| 2 | 把 Bundle 内资产清单替换到 `godot-client/data/asset-manifest.json`（保留 `{"assets":[...]}` 顶层结构） | 否 |
| 3 | 确认 `assets/models/<slug>.glb` 存在；缺失的用 `missingAssets` 声明 | 否 |
| 4 | 启动 Godot，`WorldAdapter` 校验通过，进入冒烟 | 否 |

> 当前客户端一次只读一个 `world-spec.json`。因此「切换课程世界」是数据文件切换，不是代码分支。多世界同时驻留、跨世界流式加载属于未来 Runtime 能力，不在本次范围。

### 8.4 兼容性说明

- `WorldAdapter` 里有一组《秩域》基线计数（7 区域 / 5 建筑 / 3 室内 / 6 NPC / 7 任务 / 9 活动 / 23 交互物 / 6 传送门 / 54 资产）。物理世界不会凑这些数字；它会触发 **warning**，但 `validation.ok` 仍为 `true`。这是允许的，不要为了消 warning 扭曲内容。
- 如果未来要让计数完全数据驱动，应作为独立的 Runtime Change Request 处理，不在本架构内修改 `godot-client`。

---

## 9. 服务接口（规划）

| 方法 | 路径 | 作用 | 幂等 |
|---|---|---|---|
| `POST` | `/v1/worlds:generate` | 首次生成课程世界 | `Idempotency-Key` |
| `POST` | `/v1/worlds/{worldId}:extend` | 新章节 / 新区域 | `Idempotency-Key` |
| `POST` | `/v1/worlds/{worldId}/patches:validate` | 只验证补丁，不应用 | 是 |
| `POST` | `/v1/worlds/{worldId}/patches:apply` | 原子应用补丁 | `patchId` |
| `POST` | `/v1/worlds/{worldId}:compile` | 编译 RuntimeBundle | `specHash` |
| `GET` | `/v1/worlds/{worldId}` | 返回 CWM + 版本 + 质量 | 是 |
| `GET` | `/v1/worlds/{worldId}/bundles/{version}` | 下载 Bundle | 是 |
| `POST` | `/v1/dialogue:respond` | 运行时 NPC 对话 | 可缓存 |
| `GET` | `/v1/assets:search` | 资产检索（内部） | 是 |

统一响应包：

```json
{
  "ok": true,
  "runId": "run.20261206.0001",
  "worldId": "world.force-field",
  "worldVersion": "1.0.0",
  "artifacts": {"runtimeView": "sha256:...", "report": "sha256:..."},
  "warnings": []
}
```

---

## 10. 预算与质量目标

> 以下为设计目标，不是实测值；实测由 `GenerationRecord` 汇总。

| 场景 | LLM 调用 | Token（估算） | 延迟（估算） | 缓存命中 |
|---|---:|---:|---:|---:|
| 首次世界 | 4–5 | 55–75k | 4–6 min | 0–20% |
| 新章节 | 3–4 | 40–55k | 3–5 min | 40–70% |
| 新区域 | 1 | 12–18k | 1–2 min | 70–85% |
| 修改区域 | 0–1 | 3–8k | < 1 min | 80–95% |
| NPC 对话 | 0–1 小 | 0.4–1.2k | < 1.5 s | ≥ 80% |
| 重新进入 | 0 | 0 | < 1 s | 100% |

质量目标：知识点覆盖 100%，目标覆盖 100%，可达性 100%，任务 DAG 无环 100%，首轮验证通过率 ≥ 75%，修复后 fatal 清零 ≥ 99%，Runtime 冒烟通过 100%。

---

## 11. 与现有系统的关系

| 现有资产 | 本架构怎么用 | 是否修改 |
|---|---|---|
| `world-design-app/lib/learning-design.js` | Agent A 的实现，黑盒调用 | 否 |
| `world-design-app/lib/game-design.js` | Agent B 的实现，黑盒调用 | 否 |
| `world-design-app/lib/scene-design.js` | 可选：室内/单活动局部布局编译器 | 否 |
| `world-design/02-world-spec.md` | `world-spec/1.0` 运行时合同 | 否 |
| `WorldDesign-矩阵的秩/WorldSpec-矩阵的秩.json` | 线性代数世界 v1.0.0 基线，只读登记 | 否 |
| `godot-client` | Runtime，唯一消费者 | 否 |
| `architecture/schema/schema-common.json` | 公共类型定义，`$ref` 引用 | 否 |
| `godot-client/data/asset-manifest.json` | Agent D 的运行时资产索引；生成期只读，发布时由部署脚本替换为 Bundle 内清单 | 否（只读，代码不改） |
| `world-design-app/content/asset-catalog.json` | Agent D 的语义/kit 索引 | 否（只读） |

---

## 12. 非目标

- 不做教材全文理解；只读取章节相关片段与结构化摘要。
- 不做实时多人、跨世界流式加载、运行时地形生成。
- 不生成 Godot 场景、脚本、Shader。
- 不用 LLM 做坐标、碰撞、可达性、资产存在性判断。
- 不为每门课写一套专用代码；所有课程共用同一合同。

---

## 13. 验收清单

- [ ] 输入「大学物理·经典力学」能走完 S0–S11，产出可加载的 `world-spec.json`。
- [ ] 输入「线性代数·矩阵的秩」识别为既有世界，不重生成，只登记基线。
- [ ] 输入「线性代数·特征值与特征向量」只产出 `WorldPatch`，已完成的秩章节任务与玩家位置不丢失。
- [ ] 所有 LLM 阶段的输出都是可 Schema 校验的 JSON，无长篇解释。
- [ ] 资产库不出现在任何 Prompt 中；Agent D 的查询有缓存。
- [ ] 八层验证报告可定位到对象 ID 与修复 owner。
- [ ] 两个世界共用同一 `WorldAdapter`，无需改 `godot-client`。
- [ ] 同一 `idempotencyKey` 重复提交，第二次 0 次 LLM。
