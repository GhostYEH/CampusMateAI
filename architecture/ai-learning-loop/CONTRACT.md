# AI Learning Loop — 跨 Agent 接口契约（冻结版 v1）

- 冻结时间：2026-12-06
- 冻结者：Integration Lead（主 Agent / Organizer）
- 状态：**本文件是并行开发的唯一接口真相源。三个 Agent 的实现必须严格按此签名与数据形状对齐；需要变更必须先向主 Agent 申请，不得各自另立一套。**
- 运行时：Node ESM（`.mjs`），Node v22.23.2。禁止 CommonJS `require`。

---

## 0. 全局纪律

1. 已有五模块（Schema / World Generator / Asset Database / Persistence / Godot Runtime）**只做 Adapter 与增量**，禁止重写。
2. 不修改冻结文件：`architecture/schema/**`、六模板源 `architecture/world-templates/base-worlds/**/world-spec.json`、`architecture/asset-database/asset-index.json`、`godot-client/data/asset-manifest.json`、`godot-client/assets/models/**`、已有 bundle / 存档 / `godot-client/data/worlds.json`（发布由主 Agent 统一执行）。
3. 不读写、不打印、不覆盖任何 `.env` / API key。不得重启 8787 / 8777 / 3010。
4. 不触碰 `integration/visual-experience-audit/**`（外部美术审查正在独立运行）。
5. **LLM 不可用必须确定性回退**：不得因为 401 而失败或假装成功。LLM 只产出「语义文本」（标题、对话、任务描述、理由）；**不得生成 GDScript、坐标、几何、assetId**。
6. Token：真实 usage 缺失记 `unavailable`；调用失败记 `blocked`；确定性阶段记 `deterministic`。**任何情况不得把未知 token 记为 0。**
7. 所有产物写 JSON，UTF-8，2 空格缩进，键序稳定（便于 diff 与缓存哈希）。
8. 不安装新的 npm 依赖；只用 Node 内置模块 + 项目已有代码 + 系统 python。

---

## 1. 产物布局

产物统一落在 `<outDir>`，默认 `architecture/ai-learning-loop/build/<worldId>/`：

```
<outDir>/
  course-spec.json          # A
  course-input-report.json  # A：输入读取证据（格式/字数/警告）
  learning-design.json      # A：Learning Design 1.0
  learning-plan.json        # A：Learning Plan V2
  parse-report.json         # A：解析摘要 + missingInformation
  template-selection.json   # B：selected/scores/rationale/confidence/capacity/overflow
  game-design.json          # B：Game Design 1.0
  world-spec.json           # B：特化后的 WorldSpec（模板副本，不改坐标）
  bindings.json             # B：知识槽绑定 + 溢出 + 扩展建议
  asset-manifest.json       # B：复用 export_runtime_manifest
  bundle.json               # B：RuntimeWorldBundle
  patch.json                # B：仅 patch 模式
  asset-report.json         # C
  quality-report.json       # C
  token-ledger.jsonl        # C
  token-report.json         # C
  result.json               # 主 Agent CLI 汇总
```

---

## 2. CourseSpec 1.0（A 产出，B 消费）

Schema：`architecture/ai-learning-loop/schemas/course-spec.schema.json`（新建，**不放进** `architecture/schema/**`）。

```jsonc
{
  "schemaVersion": "course-spec/1.0",
  "courseId": "course.organic-chemistry",
  "courseName": "有机化学",
  "subject": "化学",
  "subjectArea": "chemistry",
  "educationLevel": "undergraduate",
  "description": "",
  "language": "zh-CN",
  "chapters": [
    {
      "chapterId": "chap.organic.bonding",
      "index": 1,
      "title": "第一章 化学键与分子结构",
      "summary": "",
      "topics": ["杂化轨道", "σ键与π键"],
      "learningObjectives": [
        { "objectiveId": "goal.organic.bonding.1", "statement": "能区分 sp3/sp2/sp 杂化", "cognitiveLevel": "understand" }
      ],
      "prerequisites": ["chap.organic.intro"],
      "difficulty": 2,
      "assessmentRequirements": ["杂化判断选择题"],
      "sourceReferences": [
        { "documentId": "doc.1", "locator": "第一章 第 2 节", "quote": "sp3 杂化形成四个等价轨道" }
      ]
    }
  ],
  "topics": [
    { "knowledgePointId": "kp.organic.hybridization", "title": "杂化轨道", "chapterId": "chap.organic.bonding",
      "cognitiveLevel": "understand", "kind": "concept", "sourceReferences": [] }
  ],
  "learningObjectives": [],
  "prerequisites": [],
  "difficulty": 2,
  "assessmentRequirements": [],
  "sourceReferences": [],
  "missingInformation": [],
  "parseMetadata": {
    "inputMode": "file",
    "documents": [ { "documentId": "doc.1", "path": "", "format": "md", "chars": 1234, "extraction": "native", "qualityWarning": null } ],
    "deterministic": true,
    "llmUsed": false,
    "warnings": []
  }
}
```

枚举：
- `subjectArea`：`mathematics|physics|chemistry|biology|history|literature|computer-science|engineering|language|general`
- `educationLevel`：`primary|junior|senior|undergraduate|graduate|vocational|general`
- `cognitiveLevel`：`remember|understand|apply|analyze|evaluate|create`
- `format`：`md|txt|json|csv|pdf|docx|pptx`
- `extraction`：`native|pdftotext|pypdf|python-docx|pptx-xml-basic`

硬性规则：
- 每个 topic / learningObjective 必须能回溯到 `sourceReferences`；**没有资料支撑的内容不得写入，改写入 `missingInformation`**。
- 章节数 < 1 或某章无目标 → 写 `missingInformation`，不得编造。
- `topics` 数量决定知识槽压力，至少 3 个。

---

## 3. 模块导出签名（冻结）

### Agent A — `course/course-parser.mjs`

```js
export async function readCourseInput(input, options = {}) -> {
  documents: [{ documentId, path, format, text, chars, extraction, qualityWarning }],
  sourceText: string,
  warnings: []
}

export async function parseCourse(args, options = {}) -> CourseSpec
//   args = { input, courseName?, subject?, educationLevel?, language?, courseId?, useLlm?: false }

export async function buildDesignFromCourseSpec(courseSpec, options = {}) -> {
  plan, design, audit, deterministic
}

// CLI：node course/course-parser.mjs --input <path|dir> --out <dir> [--course-name X] [--subject X] [--level X] [--json]
// 产出：course-spec.json / course-input-report.json / learning-plan.json / learning-design.json / parse-report.json
```

必须复用：
- `world-design-app/lib/learning-design.js` → `normalizeDesignInput` / `buildLearningDesign` / `auditLearningDesign` / `validateDesignPlanFields`
- `world-design-app/lib/schemas.js` → `LEARNING_PLAN_V2_SCHEMA`
- 不得新建第二套 Learning Design / Plan Schema。

### Agent B — `world/world-composer.mjs`

```js
export function selectTemplate(courseSpec, context = {}) -> {
  selected, scores: [{ templateId, total, dimensions: { subjectFit, activityFit, experimentNeed, spatialExpression, interactionFit, capacityFit, assetAvailability }, notes }],
  rationale: [], confidence, capacity: { knowledgeSlots, slotCapacity, totalCapacity, requiredSlots, requiredPoints, overflowPoints },
  overflow, needsUserConfirmation
}

export async function composeWorld(args, options = {}) -> {
  templateSelection, gameDesign, worldSpec, bindings, bundlePath, assetManifestPath, stages, llmUsed, tokenEntries
}
// args = { courseSpec, learningDesign, outDir, templateId, chapterId, mode, worldId, baseWorldId, useLlm }

// CLI：node world/world-composer.mjs --course-spec <f> --learning-design <f> --out <dir> [--template auto|tpl.x] [--chapter-id X] [--mode new|patch] [--json]
```

必须复用：`generate-world.mjs`、`compile-bundle.mjs`、`apply-patch.mjs`、`knowledge-binder.mjs`（新增 `knowledge-slot-binder.mjs` 扩展，旧文件保持兼容）、六模板 `base-worlds/**/world-spec.json`（**只读副本**）。

特化边界：只允许改写 `title / description / theme / flavorText / npc.role / npc.dialogue / quest.title|description|objective` 等**语义文本**；`position / rotation / scale / bounds / assetRef / geometry` 一律从模板原样继承，字节级不允许漂移。

### Agent C — 三个模块

```js
// asset/asset-retriever.mjs
export function auditBundleAssets(bundleOrPath, options = {}) -> {
  ok, bundleId, totalRefs, uniqueAssetIds, resolved,
  missing: [{ assetId, usedBy, reason }],
  checks: [{ assetId, fileExists, glbBytes, category, usageFit, scaleHints, orientationHint, hasMaterial, collisionState, license, flags }],
  summary: { resolvedRate, missingCount, categoryCount, duplicateRefs }
}
// node asset/asset-retriever.mjs --bundle <p> --out <r.json> [--json]

// quality/quality-control.mjs
export function evaluateQuality(bundleOrPath, options = {}) -> {
  ok, bundleId, metrics: [ { id, label, value, unit, threshold, status, method } ],
  summary: { pass, warn, fail, score },
  programmatic: true, visualAuditRequired: true
}
// 12 项：blank-area-ratio / building-density / road-connectivity / asset-duplication /
//       asset-category-variety / npc-distribution / missing-collision / model-face-count /
//       draw-calls / lod-status / region-reachability / structural-integrity
// node quality/quality-control.mjs --bundle <p> --out <r.json> [--json]

// token/token-cost.mjs
export function createLedger(ledgerPath) -> { record(entry), summarize(), entries() }
export function summarizeTokens(entries, options = {}) -> { byStage, byModel, totals, currency, unavailableCount, blockedCount, deterministicCount }
// entry: requestId, courseId, worldId, chapterId, generationStage, model, provider,
//   inputTokens, outputTokens, cachedTokens, retryTokens, estimatedCost, currency, timestamp, status
// node token/token-cost.mjs --ledger <jsonl> --out <report.json> [--json]
```

必须复用：`architecture/asset-database/asset-index.json`（只读）、`architecture/asset-database/tools/resolve_asset.py`、`architecture/schema/validate-world.mjs`、`architecture/world-generation/tools/token-ledger.mjs`（兼容旧字段 `ts/stage/prompt_tokens/completion_tokens/total_tokens`）。

---

## 4. 主 Agent CLI（对外唯一合同）

```
node architecture/ai-learning-loop/cli.mjs generate --input <course.json|md|txt|pdf|docx|pptx|dir>
    [--out <dir>] [--template auto|tpl.x] [--chapter <id>] [--publish] [--json]
node architecture/ai-learning-loop/cli.mjs patch --world <worldId> --input <new-chapter.md>
    [--out <dir>] [--publish] [--json]
node architecture/ai-learning-loop/cli.mjs inspect --input <course> [--json]
node architecture/ai-learning-loop/cli.mjs quality --bundle <bundle.json> --out <report.json>
node architecture/ai-learning-loop/cli.mjs tokens --ledger <jsonl> --out <report.json>
node architecture/ai-learning-loop/cli.mjs list-templates [--json]
```

`generate` 的 `result.json`（stdout 同构）：

```jsonc
{ "ok": true, "courseId": "...", "worldId": "...", "chapterId": "...", "template": "tpl.x",
  "bundlePath": "abs path", "validation": { "ok": true, "errors": 0, "warnings": 0 },
  "quality": { "ok": true, "pass": 10, "warn": 2, "fail": 0, "score": 0.91 },
  "assets": { "resolvedRate": 1, "missing": 0 },
  "tokenSummary": { "totalInput": null, "totalOutput": null, "status": "deterministic", "stages": 6 },
  "stages": [{ "name": "course-parse", "status": "done", "ms": 120, "cached": false }],
  "cached": false, "published": false }
```

缓存合同：同一 input 内容哈希 + 模板 + 课程 → 二次 generate 必须 `cached: true`、0 次 LLM 调用、0 次重新编译、不重置世界状态。

---

## 5. 状态语义

| 状态 | 含义 |
|---|---|
| `done` | 阶段真实执行并产出文件 |
| `cached` | 命中缓存，未重新执行 |
| `skipped-deterministic` | 该阶段不需要 LLM |
| `unavailable` | 需要 LLM/usage 但网关未返回 |
| `blocked` | 外部阻塞（如 401 invalid_api_key） |
| `failed` | 真实错误，写 error.message 并 exit 1 |

---

## 6. 验收对齐

| 验收 | 依赖产物 |
|---|---|
| A 线性代数只读 | 已有 `world.rank-basin` bundle，不得重生成 |
| B 大学物理同 Runtime | 已有 `world.physics.mechanics` rev1 bundle |
| C 全新课程（有机化学） | A→B→C 全链新建 worldId + bundle + Godot 加载 |
| D 新章节 patch | `patch.json`，rev n→n+1，旧图/进度不变 |
| E 缓存与成本 | `result.json.cached=true` + `token-report.json` 可核对 |

---

## 7. 修订记录（契约变更留痕）

### v1.1 — 2026-12-06（主 Agent 裁定，仅涉及 Agent C 的质量报告）

**变更**：`quality-report.json` 增加
- `metrics[].gate: true|false`——区分「结构性阻断指标」与「审美/密度提示指标」；
- `summary.gateFail` / `summary.advisoryFail`；
- `ok` 的定义改为 `gateFail === 0`（不再用 fail 总数）；
- 新增 `calibration` 块，记录阈值标定所用的基线 bundle 集合与每项 min/p50/max/threshold。

**原因**：初版阈值把 8 个**已验收基线**世界大面积判 fail（`tpl.academy` 空白率 0.9236、三个 bundle 的 `npc-distribution` 全为 0、`rank-basin` 类别丰富度 0.0926）。一个把全部已验收基线都判不通过的门禁不能作为"AI 生成是否合格"的判据，必须区分结构性问题与审美偏好，并用基线标定阈值。

**不受影响**：指标 id 集合不变（仍为 12 项）；`programmatic: true` / `visualAuditRequired: true` 不变；程序检查与人工视觉审查仍然分离。

**编排层适配**：`pipeline.mjs` 的门禁判定已改为「优先 `summary.gateFail === 0`，缺该字段时回退 `summary.fail === 0`」，且「报告成功产出」即视为阶段完成——质量不达标是**结果**，不是阶段错误。

### v1.2 — 2026-12-06（主 Agent 裁定：知识点类型枚举 + 绑定可追溯性）

**背景**：真实链路（A→B）首次联调时，`bindings.mappings = 0`，10 个知识点全部溢出。原因是 A 输出 `topics[].kind ∈ {concept, definition}`，而模板知识槽 `accepts ∈ {parameter, relation, process, procedure, structure, metacognition, any}`，两边零交集，兼容判定把全部知识点拒绝。后果违反用户硬要求「每个任务必须能够追溯到实际学习目标」。

**变更**：

1. `topics[].kind` 收敛为规范枚举（7 值）：
   `parameter | relation | process | procedure | structure | metacognition | concept`
   - `definition` **不再作为 kind 值**；`concept` 只作兜底。
   - Schema `course-spec.schema.json` 对该字段加 enum 校验。
   - A 侧按「标题 + 定义句 + 章节标题」关键词推断；B 侧必须再做一次 `normalizeKind()` 容错（跨版本/外部输入不可信）。

2. **绑定不变量**：
   - `bound === min(可绑定知识点数, 剩余容量)`，只有容量真正用尽才允许进 `overflow`；
   - 不得出现「有容量却 bound = 0」；
   - `concept` 与任意槽兼容但优先级最低（先让明确类型占位）。

3. **可追溯性（bundle 内必须存在）**：
   - `quests[].objectiveIds` 非空，指向 learning-design 中已存在的 `objectiveId`；
   - `activities[].objectiveIds` / `activities[].knowledgePointIds` 与所属槽位绑定一致；
   - `bundle.extensions.learningMappings` 必须写出，条目含 `knowledgePointId / slotId / objectiveId / evidenceId`，与旧 `compile-template-bundles` 的 learningMappings 兼容。

4. **语义质量**：
   - 同一世界内不同知识点的活动，`purpose` / `completionCriteria` / `learningEvidence` 不得共用同一句模板；
   - `worldPremise` / `mainStory` 必须是叙事段落，**禁止**拼接章节标题串或目标陈述串。

**验收断言（进入 END_TO_END_TEST_REPORT）**：
| 断言 | 期望 |
|---|---|
| organic-chemistry 10 KP / 容量 7 | `bound=7, overflow=3` |
| `quests[].objectiveIds` | 每个 quest 至少 1 个 |
| `bundle.extensions.learningMappings` | 长度 === bound |
| activities `purpose` 去重数 | === 已绑定 KP 数 |
| `worldPremise` / `mainStory` | 40–400 字，不含「；第」标题拼接痕迹 |

### v1.3 — 2026-12-06（固定世界骨架 / World Shell）

**背景**：`--map-agent` 每门课重新设计三处场所的坐标、朝向和连接，导致同一门课重生成地图不同、不同课无法共用同一世界模型。新增「固定世界骨架」层，把地图骨架从课程内容中拆出。

**变更（全部为增量字段 / 可选参数，不破坏既有调用）**：

1. 新增 `world/world-shells.json` 与 `map-designer.mjs` 的 `resolveWorldShell()` / `listWorldShells()`。
2. CLI `generate` 新增 `--world-shell fixed|random|shell.x`，默认 `fixed`；新增 `list-world-shells` 命令。
3. API `POST /api/ai-course/generate` 新增可选 `worldShell` 字段，默认 `fixed`；新增 `GET /api/ai-course/world-shells`。
4. `result.json` 新增 `worldShell` / `fixedMap` / `geometryHash`；`mapDesign` 新增 `shellId` / `shellHash` / `fixed`。
5. `bundle.worldSpec.extensions` 新增 `worldShell` 与 `geometryHash`。

**不变量**：同一 `shellId` 下，区域 bounds/polygon、建筑 footprint/entrances、路径 points、spawnPoints、portals、室内 layoutObjects、路块与布景位置必须逐字节一致；名称、任务、NPC、活动等内容字段不在几何指纹内。

**验收**：`node --test architecture/ai-learning-loop/tests/world-shell.test.mjs`（两门不同课程共用 `shell.campus-general`，几何指纹相等、内容不同）。

**不受影响**：六模板源、Schema、资产索引、发布流程、`random` 模式的旧行为均保持不变。

### v1.4 — 2026-12-06（全场景预制校园 / Master Campus）

**背景**：固定世界骨架只解决「同一门课不要每次换地图」，但轻量骨架仍只有 3 处场所。用户要求先预制一张全场景校园总图：所有建筑都放上，主线用到的三处开放，用不上的保留外观但锁门。

**变更（增量字段 / 可选参数，旧的 `fixed` / `random` 行为保留）**：

1. 新增 `world/world-shells-master.json`：13 个场所、6 种建筑资产、17 条连接、4 个课程变体（lab/archive/workshop/general），道路套件 `campus`。
2. 新增 `world/master-map.mjs`：`compileMasterMap()` 编译 13 个区域/建筑/9 个室内/18 个传送门/17 条路径；`applyMasterMap()` 只把课程内容装进 active 的 entry/practice/review，非 active 可进入建筑的 portal 写 `extensions.locked=true`。
3. `map-designer.mjs`：加载 master，新增 `masterShellFor()`、`resolveWorldShell('master')`、`validateMasterProposal()`；`designCourseMap()` 在 `compiled.master` 时走 master 编译器。
4. `world-composer.mjs`：`compiled.master` 时调用 `applyMasterMap()`，否则保持 `applyCourseMap()`。
5. `geometry-key.mjs`：`extensions.worldShell` 投影只保留 `familyId/geometryHash/mode/master`，并排除 shellId/role/activeSites，保证 master 变体几何指纹相同。
6. CLI：`--world-shell master` 或具体 `shell.master.*`；`list-world-shells` 返回 7 个骨架（3 轻量 + 4 master）。CLI 默认仍为 `fixed`。
7. API/UI：`worldShell` 默认改为 `master`；`GET /api/ai-course/world-shells` 返回 master 变体；UI 默认“全场景预制校园（按课程开放三处）”。
8. `godot-client/scripts/world/GenericWorldBuilder.gd`：`_spawn_portals()` 跳过 `extensions.locked=true` 的 portal。
9. 新增 `MASTER-CAMPUS.md` 与 `world/master-campus-map.png`（由实际 bundle 渲染的总图）。

**不变量**：

- 四个 master 变体共用同一 `geometryHash`（当前 `903f0fa388c5b3de281617c3a8c2596e9514c09858615d0503cb5b831b5cd04e`）；
- 13 栋建筑、9 个室内、17 条路径、6 种建筑资产在所有 master 变体中都存在；
- 每个变体只有 active practice 的 entry/exit 两个 portal 未锁，其余 16 个 portal `locked=true`；
- `entry` 固定 `gate`，`review` 固定 `review`，`practice` 按 lab/archive/workshop/general 选择。

**验收**：`node --test architecture/ai-learning-loop/tests/pendulum-generation.test.mjs architecture/ai-learning-loop/tests/world-shell.test.mjs`，7/7 通过；master bundle `validate-world` errors=0，warnings=8（未使用室内为空，预期）。

**说明**：全场景总图 draw-calls 估算 706，超过 advisory 阈值但不属于 gateFail；后续用合并路块 / MultiMesh / 按区域流式加载优化。CLI 默认不切 master，避免破坏既有 3 场所测试；API/UI 默认已切 master。
