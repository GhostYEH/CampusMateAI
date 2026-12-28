# Schema Integration 验证器升级报告

- 模块范围：`architecture/schema/**`
- 任务：升级冻结 `RuntimeWorldBundle` 校验、补全 WorldSpec 全链路跨引用语义校验、提供负样本回归测试。
- 环境：Node `v22.23.2`，零依赖（仅 Node 内置 `fs/path/crypto/url/child_process`）；项目根 `G:\组件测试`；Windows / PowerShell 7.6.4。
- 冻结边界：未修改 `world-spec-schema.json` 的字段语义，未修改 `world-state-schema.json`，未改动其他模块文件。

## 1. 改动清单

| 文件 | 类型 | 说明 | 备份 |
| --- | --- | --- | --- |
| `architecture/schema/validate-world.mjs` | 修改 | 新增 `--bundle` 模式；补全 WorldSpec 跨引用校验；既有 world/state/patch 流程保持不变 | `integration/backups/20261206-105006/validate-world.mjs` |
| `architecture/schema/runtime-world-bundle-schema.json` | 修改 | 两处与真实编译器产物对齐的放宽（见 §6）；未触碰冻结合同 | `integration/backups/20261206-110016/runtime-world-bundle-schema.json` |
| `architecture/schema/tests/run-tests.mjs` | 新增 | 零依赖回归套件：断言退出码、错误/警告数与错误信息命中 | — |
| `architecture/schema/tests/build-fixtures.mjs` | 新增 | 由真实 photosynthesis bundle 克隆变异生成负样本夹具，可重复执行 | — |
| `architecture/schema/tests/fixtures/*.json` | 新增 | 12 个负样本夹具 | — |
| `architecture/schema/VALIDATION_UPGRADE_REPORT.md` | 新增 | 本报告 | — |

## 2. 校验规则实现矩阵

### 2.1 Bundle 模式（`--bundle <bundle.json>`）

| 校验规则 | 错误码 | 实现位置 / 说明 |
| --- | --- | --- |
| 顶层必需字段存在 | `BUNDLE-001` | `validateBundle()`：bundleVersion / worldId / courseId / chapterId / worldRevision / schemaVersion / worldSpec / assetManifest / entryScene / interiorSceneMap / generatedAt / specHash / appliedPatches |
| `bundleVersion` 等于常量 `runtime-world-bundle/1.0` | `BUNDLE-002` | 语义校验 + bundle schema `const` 双保险 |
| `bundle.worldId` 与 `worldSpec.worldId` 一致 | `BUNDLE-003` | 身份一致性 |
| `bundle.courseId` 与 `worldSpec.courseId` 一致 | `BUNDLE-004` | 身份一致性 |
| `bundle.chapterId` 与 `worldSpec.chapterId` 一致 | `BUNDLE-005` | 身份一致性 |
| `worldRevision == worldSpec.revision`（缺省按 0） | `BUNDLE-006` | 快照修订号闭合 |
| `bundle.schemaVersion` 与 `worldSpec.schemaVersion` 一致 | `BUNDLE-007` | 版本一致性（已实现，暂无夹具） |
| `assetManifest.assets[].id` 唯一 | `BUNDLE-008` | 重复 id 报错（已实现，暂无夹具） |
| `assetManifest.assets[].slug` 唯一 | `BUNDLE-009` | 重复 slug 报错（已实现，暂无夹具） |
| `worldSpec.assetReferences[].assetId` 全部能在 manifest 解析 | `BUNDLE-010` | 缺失资产报错 |
| `entryScene.spawnId` 存在于 `worldSpec.spawnPoints` | `BUNDLE-011` | 入口出生点闭合 |
| `entryScene.sceneKey` 与出生点 `spawn.scene` 一致 | `BUNDLE-012` | 入口场景闭合 |
| `interiorSceneMap` 覆盖全部 `interiors[].interiorId` | `BUNDLE-013` | 缺映射报错 |
| `interiorSceneMap` 多余键（不属于任何 interior） | `BUNDLE-014` | 警告 |
| `interiorSceneMap` 值属于 `sceneKeys` 全集 | `BUNDLE-015` | 越界场景键报错 |
| `specHash` 按稳定序列化重算一致 | `BUNDLE-016` | SHA-256；序列化规则与 `compile-bundle.mjs` 逐字对齐：对象键排序、数组保序、标量 `JSON.stringify` |
| `appliedPatches[].revision` 为非负整数 | `BUNDLE-017` | 类型校验 |
| `appliedPatches[].revision` 严格单调递增 | `BUNDLE-018` | 非递增报错 |

Bundle 模式在上述合同校验之外，还会对 `bundle.worldSpec` 跑 world-spec schema 结构校验与 `semanticValidate()` 跨引用校验；资产解析以 bundle 自带 `assetManifest` 为准。

### 2.2 WorldSpec 跨引用语义校验（v1 / v2 均执行）

| 引用关系 | 错误码 | 说明 |
| --- | --- | --- |
| `quest.giver` / `quest.giverNpcId` → `npcs` | `LINK-002` | 兼容 schema 字段 `giver` 与别名 `giverNpcId` |
| `quest.objectiveIds[]` → 任务内 `objectives[].objectiveId` ∪ `learningMappings.objectiveId` ∪ `assessmentPlan.objectiveId` | `LINK-015` | 允许引用 Learning Design 外部目标；三处均未定义才报错 |
| `activity.regionId` → `regions` ∪ `interiors` | `LINK-004` | 场景集合闭合 |
| `activity.interactableId` → `interactables` | `LINK-005` | 交互物闭合 |
| `portal.from.scene` / `portal.to.scene` → 场景集合 | `LINK-004` | 端点场景闭合 |
| `portal.from.spawn` / `portal.to.spawn` → `spawnPoints` | `LINK-016` | 端点出生点闭合（新增） |
| `npc.interactionRules.dialogueId` → `dialogues` | `LINK-008` | 对话闭合（既有） |
| `spawnPoints[*].position` 落在对应 scene 的 bounds 内 | `LINK-017` / `COORD-001` | 场景存在性 + X/Z 边界校验（新增） |
| `learningMappings[].regionIds[]` → `regions` ∪ `interiors` | `LINK-004` | 学习映射区域闭合（既有） |
| 既有引用保持不变 | `LINK-003/005/006/007/010/011`、`ASSET-001/002/003`、`COORD-001/002` 等 | activity.npcId/assessmentId、interactable.activityId、portal.exitPortalId 双向回指、资产引用登记与路径禁止等 |

## 3. 真实命令与关键输出

### 3.1 正样本（全部退出码 0，0 错误 0 警告）

命令 A — v1 legacy 源规格 + 外部 manifest：

```
node architecture/schema/validate-world.mjs "WorldDesign-矩阵的秩/WorldSpec-矩阵的秩.json" --manifest "assets/manifest/asset-manifest.json"
```

```
World: world.rank-basin  Schema: world-spec/1.0
错误: 0  警告: 0
实体: regions=7  interiors=3  buildings=5  paths=10  npcs=6  quests=7  activities=9  interactables=23  portals=6  landmarks=6  assetReferences=54  missingAssets=26  learningMappings=4  assessmentPlan=5
RESULT: PASS
EXIT=0
```

命令 B — v2 示例规格 + state + patch：

```
node architecture/schema/validate-world.mjs "architecture/schema/example-world.json" --manifest assets/manifest/asset-manifest.json --state architecture/schema/example-world-state.json --patch architecture/schema/example-world-patch.json
```

```
World: world.photosynthesis-001  Schema: world-spec/2.0
错误: 0  警告: 0
实体: regions=2  interiors=1  buildings=1  paths=1  npcs=1  quests=1  activities=1  interactables=1  portals=2  landmarks=1  assetReferences=5  missingAssets=1  learningMappings=1  assessmentPlan=1
RESULT: PASS
EXIT=0
```

命令 C — v1 legacy 编译产物 bundle：

```
node architecture/schema/validate-world.mjs --bundle architecture/world-generation/build/world.rank-basin/bundle.json
```

```
World: world.rank-basin  Schema: world-spec/1.0
错误: 0  警告: 0
实体: regions=7  interiors=3  buildings=5  paths=10  npcs=6  quests=7  activities=9  interactables=23  portals=6  landmarks=6  assetReferences=54  missingAssets=26  learningMappings=4  assessmentPlan=5
RESULT: PASS
EXIT=0
```

命令 D — v2 generic 夹具 bundle：

```
node architecture/schema/validate-world.mjs --bundle architecture/world-generation/build/world.photosynthesis-001/bundle.json
```

```
World: world.photosynthesis-001  Schema: world-spec/2.0
错误: 0  警告: 0
实体: regions=2  interiors=1  buildings=1  paths=1  npcs=1  quests=1  activities=1  interactables=1  portals=2  landmarks=1  assetReferences=5  missingAssets=1  learningMappings=1  assessmentPlan=1
RESULT: PASS
EXIT=0
```

`--json` 在 bundle 模式下输出机器可读报告（`ok / worldId / schemaVersion / counts / errors / warnings`），已实测可解析。

### 3.2 回归套件

```
node architecture/schema/tests/run-tests.mjs
```

```
[PASS] PASS bundle world.rank-basin (v1 legacy)  exit=0 errors=0 warnings=0
[PASS] PASS bundle world.photosynthesis-001 (v2 generic)  exit=0 errors=0 warnings=0
[PASS] PASS v1 spec + manifest (rank-basin 源文件)  exit=0 errors=0 warnings=0
[PASS] PASS v2 spec + state + patch (example-world)  exit=0 errors=0 warnings=0
[PASS] FAIL bad-bundle-version.json  exit=1 errors=2 warnings=0
[PASS] FAIL bad-spec-hash.json  exit=1 errors=1 warnings=0
[PASS] FAIL bad-asset-missing.json  exit=1 errors=2 warnings=4
[PASS] FAIL bad-quest-npc.json  exit=1 errors=1 warnings=0
[PASS] FAIL bad-portal-spawn.json  exit=1 errors=1 warnings=0
[PASS] FAIL bad-interior-unmapped.json  exit=1 errors=1 warnings=0
[PASS] FAIL bad-revision-mismatch.json  exit=1 errors=1 warnings=0
[PASS] FAIL bad-patch-nonmonotonic.json  exit=1 errors=1 warnings=0
[PASS] FAIL bad-entry-spawn.json  exit=1 errors=1 warnings=0
[PASS] FAIL bad-worldid-mismatch.json  exit=1 errors=1 warnings=0
[PASS] FAIL bad-courseid-mismatch.json  exit=1 errors=1 warnings=0
[PASS] FAIL bad-chapterid-mismatch.json  exit=1 errors=1 warnings=0

合计: 16 通过 / 0 失败 / 16 用例
```

### 3.3 负样本矩阵（真实退出码与命中错误）

| 夹具 | 目标缺陷 | 退出码 | 命中错误码 | 消息要点 |
| --- | --- | --- | --- | --- |
| `bad-bundle-version.json` | bundleVersion 常量错误 | 1 | `SCHEMA` + `BUNDLE-002` | `bundleVersion 必须等于 runtime-world-bundle/1.0，实际 "runtime-world-bundle/9.9"` |
| `bad-spec-hash.json` | specHash 被篡改 | 1 | `BUNDLE-016` | `specHash 不匹配：存储 0000…0000，重算 34e5a2f4…` |
| `bad-asset-missing.json` | assetReference 缺资产 | 1 | `BUNDLE-010` + `ASSET-001` | `assetReference env.missing-99 在 assetManifest 中不存在`（另含 4 条 `ASSET-002` 级联警告：被移除的 `env.wall-01` 不再登记） |
| `bad-quest-npc.json` | quest 指向不存在 NPC | 1 | `LINK-002` | `任务发布者 指向不存在的实体: npc.nobody` |
| `bad-portal-spawn.json` | portal 指向不存在 spawn | 1 | `LINK-016` | `传送门 portal.lab-entry 终点出生点 spawn.nobody 不存在于 spawnPoints` |
| `bad-interior-unmapped.json` | interior 未映射 | 1 | `BUNDLE-013` | `室内 interior.chloroplast-lab 未在 interiorSceneMap 中映射` |
| `bad-revision-mismatch.json` | worldRevision ≠ spec.revision | 1 | `BUNDLE-006` | `bundle.worldRevision 99 与 worldSpec.revision 2 不一致` |
| `bad-patch-nonmonotonic.json` | 补丁 revision 非单调 | 1 | `BUNDLE-018` | `补丁 revision 非严格单调递增: 2 → 1` |
| `bad-entry-spawn.json` | 入口 spawnId 不存在 | 1 | `BUNDLE-011` | `入口出生点 spawn.nobody 不存在于 worldSpec.spawnPoints` |
| `bad-worldid-mismatch.json` | worldId 不一致 | 1 | `BUNDLE-003` | `bundle.worldId world.other-course 与 worldSpec.worldId world.photosynthesis-001 不一致` |
| `bad-courseid-mismatch.json` | courseId 不一致 | 1 | `BUNDLE-004` | `bundle.courseId course.other 与 worldSpec.courseId course.biology 不一致` |
| `bad-chapterid-mismatch.json` | chapterId 不一致 | 1 | `BUNDLE-005` | `bundle.chapterId chap.other 与 worldSpec.chapterId chap.photosynthesis 不一致` |

夹具由 `build-fixtures.mjs` 从 photosynthesis bundle 克隆生成；除 `bad-spec-hash.json` 外，变异后按编译器同一套稳定序列化重算 `specHash`，使每个夹具只暴露其目标缺陷，避免哈希噪声干扰断言。

## 4. 向后兼容性

- 不传 `--bundle` 时，原有 `<world-spec.json> [--manifest] [--state] [--patch]` 行为完全不变；v1 rank-basin 与 v2 example-world 回归仍为 0 错误 0 警告（命令 A / B）。
- 退出码约定保持：`0` PASS；`1` 校验存在错误；`2` 输入文件无法读取或参数缺失。
- 缺失 bundle 文件实测退出码 2：`[FATAL] 无法读取 RuntimeWorldBundle: … ENOENT`；无参数调用打印用法并退出 2。
- 既有错误码体系（`LINK-001…011`、`ASSET-001…003`、`COORD-001/002`、`SCHEMA`、`STATE-*`、`PATCH-*` 等）未删除、未改语义；新增码为 `LINK-015/016/017` 与 `BUNDLE-001…018`。

## 5. Bundle schema 对齐决策（非冻结合同）

真实编译器产物在两处比 `runtime-world-bundle-schema.json` 更宽松，已在 bundle schema 内做最小对齐（备份见 §1）：

1. `assetManifest.styleProfile`：原 `type: object`；真实产物透传的是字符串引用路径 `"manifest/style-profile.json"`。放宽为 `oneOf: [object, string]`。
2. `assetManifest.assets[].dimensions.size[]`：原 `exclusiveMinimum: 0`；真实产物中扁平任务标记 `int.task-marker-01` 的厚度为 `0`（`size=[1.2, 0, 1.2]`）。放宽为 `minimum: 0`。

以上两处均位于 bundle 派生合同；`world-spec-schema.json` 与 `world-state-schema.json` 未做任何改动。

## 6. 测试矩阵与结论

| 分组 | 用例数 | 通过 | 失败 | 状态 |
| --- | --- | --- | --- | --- |
| 正样本：真实 bundle（v1 legacy / v2 generic） | 2 | 2 | 0 | **PASS** |
| 正样本：源规格 + manifest / state / patch（v1 / v2） | 2 | 2 | 0 | **PASS** |
| 负样本：bundle 合同缺陷 | 10 | 10 | 0 | **PASS** |
| 负样本：WorldSpec 跨引用缺陷 | 2 | 2 | 0 | **PASS** |
| **合计** | **16** | **16** | **0** | **PASS** |

**PARTIAL（环境依赖，不阻塞主流程）**：大学物理 bundle `architecture/world-generation/build/world.physics.mechanics/bundle.json` 由并行模块产出，本次回归时尚未生成；路径已预留，产出后直接纳入 `run-tests.mjs` 正样本列表即可。

**FAIL**：无。

## 7. 复现步骤

```
# 1. 重新生成负样本夹具（可选，夹具已随仓库提交）
node architecture/schema/tests/build-fixtures.mjs

# 2. 跑完整回归套件
node architecture/schema/tests/run-tests.mjs

# 3. 单条 bundle 校验
node architecture/schema/validate-world.mjs --bundle <bundle.json>
node architecture/schema/validate-world.mjs --bundle <bundle.json> --json
```

## 8. 已知限制与后续建议

- `BUNDLE-007`（schemaVersion 一致性）、`BUNDLE-008/009`（asset id / slug 重复）已实现规则，暂未补对应负样本夹具。
- 夹具基于 v2 generic bundle 派生；v1 legacy 的跨引用回归由真实 rank-basin bundle 与源规格两条正样本链路覆盖。
- 并行模块产出物理课程 bundle 后，需补一条正样本回归并确认其 `specHash` 与补丁链闭合。

---

# 附录：A1–A4 合同增量修订（六模板批次接入）

> 依据 `integration/INCREMENTAL_TEMPLATE_AUDIT.md` §4.3、§5.1。本章节为增量追加；§1–§8 原有结论继续有效。§6 早先「physics bundle 未生成」的 PARTIAL 已在本轮解除（见 A.6）。

## A.1 背景与问题基线

六份模板 WorldSpec 的 Schema 校验 6/6 PASS，但经 `compile-bundle.mjs --mode generic` 编译成 RuntimeWorldBundle 后 6/6 FAIL，错误只有两类（审计 §4.3）：

- 61/138 个 assetId 违反点号 pattern（`nat-bush`、`nat-rock-a`、`eq-data-screen` 等连字符 ID）；
- 54 条 `runtime.collision` 为 object `{type, size}`，bundle schema 原要求 string；
- 另有 54 条旧记录 `files.glb` 指向 `approved/...`，运行时规范路径应为 `models/<slug>.glb`。

本轮只改合同与验证器，未改任何资产 / 模板数据；未触碰 `world-spec-schema.json`、`world-state-schema.json`、`CONTRACT_FREEZE.md`。

## A.2 改动清单与 diff 摘要

| 编号 | 合同位置 | 修订前 | 修订后 |
| --- | --- | --- | --- |
| A1 | `schema-common.json#/$defs/assetId` | pattern `^[a-z][a-z0-9-]*\.[a-z0-9][a-z0-9-]*$`（必须点号两段） | pattern `^[a-z][a-z0-9]*([.-][a-z0-9][a-z0-9-]*)*$`；允许点号 / 连字符分段，禁止空段、双分隔符、首尾分隔符；`minLength: 3` / `maxLength: 120` 保留 |
| A2 | `runtime-world-bundle-schema.json#/RuntimeAssetRecord/properties/runtime/properties/collision` | `{ "type": "string" }` | `oneOf`：string（旧碰撞标识继续兼容）｜object `{ type: string, size?: number[3] }`（结构化碰撞体，保留类型与包围尺寸） |
| A3 | 同表 `files.properties.glb` | 纯 string，无路径约束 | 规范分支 `^models/[a-z0-9][a-z0-9-]*\.glb$`；过渡期兼容 `^(approved|assets/approved)/.+\.glb$`；description 注明 basename 必须等于 slug |
| A4 | 同表 `RuntimeAssetRecord` | 无别名 / 来源字段 | 新增可选 `sourceAssetId`（assetId）与 `aliases`（assetId[]），兼容历史连字符 ID 与未来点号 ID，不要求资产重命名 |

验证器配套规则（`validate-world.mjs`）：

| 规则码 | 级别 | 说明 |
| --- | --- | --- |
| `ASSET-004` | WARN | glb 非 `models/` 规范路径（旧 `approved/` 过渡引用）；导出器重写后消除 |
| `ASSET-005` | ERROR | glb basename ≠ `slug + '.glb'` |
| `BUNDLE-019` | ERROR | `entryScene` 缺失或为 null；编译器必须注入入口场景与出生点 |

## A.3 规则覆盖对照

| 任务要求 | 落地位置 | 状态 |
| --- | --- | --- |
| A1 assetId 允许点号 / 连字符单段多段 ID，禁空段 / 双分隔 / 首尾分隔 | `schema-common.json` assetId pattern；复用至 `assetRef` 与 bundle `id` | 已实现 |
| A2 collision 允许 string 或 object `{type, size?}`，旧 string 兼容 | bundle schema `collision.oneOf` | 已实现 |
| A3 glb 固定 `models/<slug>.glb`，basename 等于 slug | bundle schema glb `oneOf` 规范分支 + 描述；验证器 `ASSET-005` basename 闭合 | 已实现 |
| A4 可选 `sourceAssetId` / `aliases` | bundle schema `RuntimeAssetRecord` 可选字段，类型复用 assetId 定义 | 已实现 |

## A.4 测试矩阵（本轮回归）

- 既有 16 例回归保持全绿（4 正样本 + 12 负样本）。
- 新增负样本 4 例：双分隔符 assetId、glb 旧 approved/ 路径且 basename 不符、collision 为数字、entryScene 为 null。
- 新增正样本 1 例：`good-hyphen-asset`（连字符 assetId + collision object + `models/nat-rock-a.glb` + `sourceAssetId`/`aliases`）。
- 套件合计 **21 例：21 通过 / 0 失败**。

```
[PASS] PASS bundle world.rank-basin (v1 legacy)  exit=0 errors=0 warnings=54
[PASS] PASS bundle world.photosynthesis-001 (v2 generic)  exit=0 errors=0 warnings=5
[PASS] PASS fixture good-hyphen-asset (连字符 id + collision object + models/ glb)  exit=0 errors=0 warnings=4
[PASS] PASS v1 spec + manifest (rank-basin 源文件)  exit=0 errors=0 warnings=0
[PASS] PASS v2 spec + state + patch (example-world)  exit=0 errors=0 warnings=0
[PASS] FAIL bad-bundle-version.json  exit=1 errors=2 warnings=5
[PASS] FAIL bad-spec-hash.json  exit=1 errors=1 warnings=5
[PASS] FAIL bad-asset-missing.json  exit=1 errors=2 warnings=9
[PASS] FAIL bad-quest-npc.json  exit=1 errors=1 warnings=5
[PASS] FAIL bad-portal-spawn.json  exit=1 errors=1 warnings=5
[PASS] FAIL bad-interior-unmapped.json  exit=1 errors=1 warnings=5
[PASS] FAIL bad-revision-mismatch.json  exit=1 errors=1 warnings=5
[PASS] FAIL bad-patch-nonmonotonic.json  exit=1 errors=1 warnings=5
[PASS] FAIL bad-entry-spawn.json  exit=1 errors=1 warnings=5
[PASS] FAIL bad-worldid-mismatch.json  exit=1 errors=1 warnings=5
[PASS] FAIL bad-courseid-mismatch.json  exit=1 errors=1 warnings=5
[PASS] FAIL bad-chapterid-mismatch.json  exit=1 errors=1 warnings=5
[PASS] FAIL bad-id-double-sep.json  exit=1 errors=5 warnings=5
[PASS] FAIL bad-glb-approved.json  exit=1 errors=1 warnings=5
[PASS] FAIL bad-collision-number.json  exit=1 errors=1 warnings=5
[PASS] FAIL bad-entryscene-null.json  exit=1 errors=2 warnings=5

合计: 21 通过 / 0 失败 / 21 用例
```

## A.5 新负样本实测错误码与消息

| 夹具 | 目标缺陷 | 退出码 | 命中错误码 | 实际消息（摘） |
| --- | --- | --- | --- | --- |
| `bad-id-double-sep.json` | assetId 双分隔符 `nat..bush` | 1 | `SCHEMA`（pattern） | `字符串不匹配模式 ^[a-z][a-z0-9]*([.-][a-z0-9][a-z0-9-]*)*$: nat..bush` |
| `bad-glb-approved.json` | glb 旧 approved/ 路径且 basename 不符 | 1 | `ASSET-005` | `资产 env.floor-tile-01 的 glb basename wrong-name.glb 与 slug env-floor-tile-01 不一致` |
| `bad-collision-number.json` | collision 为数字 | 1 | `SCHEMA`（oneOf） | `oneOf 要求恰好匹配一种分支，实际匹配 0 种` |
| `bad-entryscene-null.json` | entryScene 为 null | 1 | `SCHEMA` + `BUNDLE-019` | `entryScene 缺失或为 null；编译器必须注入入口场景与出生点` |

> 注：`bad-id-double-sep` 因改动首条资产 id，会伴随 `BUNDLE-010` / `ASSET-001` 悬空引用级联；目标规则（SCHEMA pattern）已命中，套件断言以此为准。

## A.6 真实 bundle 复跑结果

命令：`node architecture/schema/validate-world.mjs --bundle <bundle.json>`

| bundle | errors | warnings（ASSET-004 旧路径） | 结论 |
| --- | ---: | ---: | --- |
| `world.rank-basin`（v1 legacy） | 0 | 54 | **PASS** |
| `world.photosynthesis-001`（v2 generic） | 0 | 5 | **PASS** |
| `world.physics.mechanics` | 0 | 0 | **PASS** |
| `template-audit/lab` | 0 | 16 | **PASS** |
| `template-audit/academy` | 0 | 21 | **PASS** |
| `template-audit/historic` | 0 | 15 | **PASS** |
| `template-audit/nature` | 0 | 16 | **PASS** |
| `template-audit/nexus` | 0 | 15 | **PASS** |
| `template-audit/workshop` | 0 | 18 | **PASS** |

- 三个世界 bundle 与六模板 bundle 全部 **0 error**；六模板由审计基线 6/6 FAIL 转为 6/6 PASS（错误层）。
- `ASSET-004` 警告为旧 `approved/` 路径过渡债务，待 Asset 导出器统一重写 `files.glb = models/<slug>.glb` 后消除；警告不计入错误，不阻断加载判定。
- physics bundle 已由并行模块重生成，其 `char.teacher-01` 记录 glb 已收敛为 `models/char-teacher-01.glb`，本轮复跑 0 error 0 warning。

## A.7 复现命令

```
# 重新生成夹具（可选，夹具已随仓库提交）
node architecture/schema/tests/build-fixtures.mjs

# 完整回归套件
node architecture/schema/tests/run-tests.mjs

# 单条 bundle 校验
node architecture/schema/validate-world.mjs --bundle <bundle.json>
```

## A.8 遗留与说明

- `files.glb` 的严格 `models/` 收敛，待导出器重写全部记录后移除过渡 `approved/` 兼容分支；当前保留兼容以免打断既有 bundle。
- 六模板 bundle 实际路径为 `architecture/world-generation/build/template-audit/<id>/bundle.json`（与审计 §4.3 一致），非 `build/templates/<id>/`。
- `BUNDLE-007`（schemaVersion 一致性）、`BUNDLE-008/009`（asset id / slug 重复）仍暂无对应负样本夹具，与 §8 既有遗留一致。
