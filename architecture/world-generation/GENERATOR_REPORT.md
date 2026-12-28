# GENERATOR_REPORT — World Generation 管线交付报告

- 生成时间：2026-12-06（UTC+8）
- 项目根：`G:\组件测试`
- 执行环境：Windows，Node v22.23.2，Python 3.13.18，PowerShell 7.6.4
- 总体结论：**PASS（附一项已记录的外部依赖阻断：LLM 网关 401，详见 §5）**
  - 物理世界基线 bundle（rev 0）：校验 0 error / 0 warning。
  - 物理世界补丁 bundle（rev 1）：校验 0 error / 0 warning。
  - 六模板 bundle：6/6 PASS，0 error / 0 warning，资产缺失 0。
- 边界遵守：未修改 `godot-client/`（除向允许的新目录 `templates/bundles/` 发布副本）、`architecture/schema/`、`world-design-app/`；未覆盖 `godot-client/data/bundle.json`；既有 `world.rank-basin`、`world.photosynthesis-001` 产物原样保留。

---

## 1. 管线架构（文字流程图）

```
LD design.json ──┐
                 ├─► generate-world.mjs（编排，确定性优先，seed 固定）
GD design.json ──┘        │
                          ├─ S1 world-brief.mjs      可选 LLM 简报；失败回退 LD 确定性简报并写账本
                          ├─ S2 layout-solver.mjs    固定 seed PRNG，bounds 内坐标 / 连通路径 / spawn
                          ├─ S3 assemble-spec        WorldSpec 装配（身份、区域、任务、活动、NPC、映射）
                          ├─ S4 asset-selector.mjs   目录检索 + 槽位首选 ID；优先真实导出器，失败降级索引
                          ├─ S5 compile-bundle.mjs   WorldSpec + Manifest ─► RuntimeWorldBundle
                          └─ S6 validate-world.mjs   --bundle 模式双轨校验（spec 语义 + bundle 合同）

补丁：apply-patch.mjs  ── 基线 bundle + WorldPatch ─► 候选临时目录 ── 补丁校验/候选校验/bundle 校验 ── 原子落盘 rev+1

模板：compile-template-bundles.mjs
          ├─ 读 godot-client/data/templates/index.json 六个 templateId
          ├─ 匹配 architecture/world-templates/base-worlds/<prefix>/world-spec.json（源文件只读，字节不变）
          ├─ 副本注入 courseId/chapterId/revision/entryScene/interiorSceneMap
          ├─ injectQuestObjectives（副本内按 activityIds 生成任务目标）
          ├─ knowledge-binder.mjs（4 知识槽 + 课程知识点 ─► mappings/assessments/coverage）
          ├─ compile-bundle.mjs 编译 ─► 后处理 entryScene/场景键/重算 specHash
          └─ validate-world.mjs --bundle；仅 6/6 PASS 才发布到 godot-client 模板 bundles 目录
```

---

## 2. 物理世界：输入与身份

| 项 | 值 |
|---|---|
| worldId | `world.physics.mechanics` |
| courseId | `course.university-physics` |
| 基础章节 | `chap.newton-laws` |
| 补丁章节 | `chap.newton-laws-2` |
| patchId | `patch.002.system-diagnosis`（baseRevision 0 → targetRevision 1） |
| seed | `1337`（固定，确定性复算） |
| LD 输入 | `G:\组件测试\world-design-app\data\learning-design-tests\newton-laws\design.json`（designId `ld-a559f468c950`） |
| GD 输入 | `G:\组件测试\world-design-app\data\game-design-tests\newton-laws\design.json` |
| 资产索引 | `architecture\asset-database\asset-index.json`（138 条） |
| 导出器 | `architecture\asset-database\tools\export_runtime_manifest.py`（真实调用） |

> 目标计数说明：实测 LD `learningObjectives` 为 **2 条**（`goal.1` apply、`goal.2` analyze），并非口头所述 4 条；本报告以 `design.json` 实测计数为准。

## 3. 物理世界：执行命令、退出码与耗时

### 3.1 生成基线世界（含补丁草案）

命令（默认即指向 newton-laws 的 LD/GD；显式等价命令见下）：

```powershell
node architecture/world-generation/tools/generate-world.mjs --use-llm --emit-patch
# 等价显式命令：
# node architecture/world-generation/tools/generate-world.mjs `
#   --learning-design world-design-app/data/learning-design-tests/newton-laws/design.json `
#   --game-design     world-design-app/data/game-design-tests/newton-laws/design.json `
#   --use-llm --seed 1337 --emit-patch
```

- 退出码：**0**
- 端到端耗时：**473.1 ms**
- 分阶段耗时（来自 `generation-manifest.json` / `report.json`）：

| 阶段 | 状态 | 耗时 ms |
|---|---|---:|
| load-sources | ok | 0.7 |
| world-brief | ok（LLM 阻断，回退 LD 简报，详见 §5） | 27.2 |
| semantic-plan | ok | 0.1 |
| layout-solve | ok | 0.8 |
| assemble-spec | ok | 0.9 |
| asset-select | ok | 102.6 |
| compile-bundle | ok | 92.9 |
| validate | ok | 148.3 |

### 3.2 基线 bundle 校验

```powershell
node architecture/schema/validate-world.mjs --bundle `
  architecture/world-generation/build/world.physics.mechanics/bundle.json --json
```

- 退出码：**0**；`ok=true`；errors **0**；warnings **0**。

### 3.3 应用补丁生成 rev 1

```powershell
node architecture/world-generation/tools/apply-patch.mjs `
  --bundle  architecture/world-generation/build/world.physics.mechanics/bundle.json `
  --patch   architecture/world-generation/build/world.physics.mechanics/patches/patch.002.system-diagnosis.json `
  --out     architecture/world-generation/build/world.physics.mechanics/bundle.rev1.json `
  --spec-out architecture/world-generation/build/world.physics.mechanics/world-spec.rev1.json `
  --report  architecture/world-generation/build/world.physics.mechanics/patch-report.json
```

- 退出码：**0**；耗时 **369.1 ms**。
- 三轨校验退出码：patchExitCode **0**、candidateExitCode **0**、bundleExitCode **0**。

### 3.4 补丁 bundle 校验

```powershell
node architecture/schema/validate-world.mjs --bundle `
  architecture/world-generation/build/world.physics.mechanics/bundle.rev1.json --json
```

- 退出码：**0**；`ok=true`；errors **0**；warnings **0**。

## 4. 物理世界：实体清单与计数

### 4.1 基线（rev 0）

| 实体类型 | 计数 | 实体 ID |
|---|---:|---|
| regions | 2 | `region.mechanics-plaza`(hub)、`region.force-lab`(laboratory) |
| interiors | 1 | `interior.force-lab` |
| buildings | 1 | `building.force-station` |
| paths | 1 | `path.main` |
| quests | 1 | `quest.q1.force-motion` |
| activities | 2 | `act.01.force-assembly`、`act.02.motion-sort` |
| npcs | 1 | `npc.professor.guide` |
| interactables | 2 | `int.force-console`、`int.sort-board` |
| portals | 2 | `portal.building.force-station.entry`、`portal.interior.force-lab.exit` |
| landmarks | 1 | `landmark.mech-arch` |
| assetReferences | 20 | 清单见 `asset-manifest.json`（missingAssets 0） |
| learningMappings | 1 | `goal.1` |
| assessmentPlan | 1 | `assess.goal-1` |

`worldScale` 计数由装配阶段按实际实体重算：outdoorRegionCount 2 / interiorCount 1 / buildingCount 1，与实际一致（COUNT-001 告警已消除）。

### 4.2 补丁后（rev 1，append-only）

| 实体类型 | 基线 | rev1 | 增量实体 ID |
|---|---:|---:|---|
| regions | 2 | 3 | `region.interaction-chamber` |
| interiors | 1 | 1 | — |
| buildings | 1 | 1 | — |
| paths | 1 | 2 | `path.branch-1` |
| quests | 1 | 2 | `quest.q2.system-diagnosis` |
| activities | 2 | 3 | `act.03.pair-match` |
| npcs | 1 | 1 | — |
| interactables | 2 | 3 | `int.pair-board` |
| portals | 2 | 2 | — |
| landmarks | 1 | 1 | — |
| assetReferences | 20 | 23 | `eq.lab-equipment-02`、`int.button-01`、`deco.container-01` |
| learningMappings | 1 | 2 | `goal.2` |
| assessmentPlan | 1 | 2 | `assess.goal-2` |

补丁操作（13 条，见 `patch-report.json`）：add chapter / region / path / spawnPoint / quest / activity / interactable / assessment / learningMapping / 3× assetReference，update `region.force-lab` 连通支路。补丁新增资产在 `apply-patch` 阶段并入 bundle.assetManifest，清单完整。

### 4.3 产物绝对路径

| 产物 | 绝对路径 |
|---|---|
| 基线 bundle | `G:\组件测试\architecture\world-generation\build\world.physics.mechanics\bundle.json`（worldRevision 0，specHash `7190d88b84e5819b…ff9e583a`） |
| 补丁 bundle | `G:\组件测试\architecture\world-generation\build\world.physics.mechanics\bundle.rev1.json`（worldRevision 1） |
| 基线 WorldSpec | `G:\组件测试\architecture\world-generation\build\world.physics.mechanics\world-spec.json` |
| 补丁 WorldSpec | `G:\组件测试\architecture\world-generation\build\world.physics.mechanics\world-spec.rev1.json` |
| 基线快照 | `G:\组件测试\architecture\world-generation\build\world.physics.mechanics\world-spec.snapshot.json` |
| 资产清单 | `G:\组件测试\architecture\world-generation\build\world.physics.mechanics\asset-manifest.json`（20 条） |
| 生成清单 | `G:\组件测试\architecture\world-generation\build\world.physics.mechanics\generation-manifest.json` |
| 生成报告 | `G:\组件测试\architecture\world-generation\build\world.physics.mechanics\report.json` |
| 编译报告 | `G:\组件测试\architecture\world-generation\build\world.physics.mechanics\compile-report.json` |
| 补丁文件 | `G:\组件测试\architecture\world-generation\build\world.physics.mechanics\patches\patch.002.system-diagnosis.json` |
| 补丁报告 | `G:\组件测试\architecture\world-generation\build\world.physics.mechanics\patch-report.json` |
| Token 账本 | `G:\组件测试\architecture\world-generation\build\token-usage.jsonl` |

### 4.4 目标覆盖核算

| objectiveId | 认知层级 | 覆盖 | 所属章节 | 绑定任务 / 活动 | 评估 |
|---|---|---|---|---|---|
| `goal.1` | apply | 是（基础章映射） | `chap.newton-laws` | `quest.q1.force-motion`；`act.01.force-assembly`、`act.02.motion-sort` | `assess.goal-1` |
| `goal.2` | analyze | 是（补丁章映射，基线章为 planned-in-patch） | `chap.newton-laws-2` | `quest.q2.system-diagnosis`；`act.03.pair-match` | `assess.goal-2` |

- 基线 `report.json` 中 `goal.2` 标记 `planned-in-patch`（基线章不携带该映射，由 append-only 补丁带入）；rev1 bundle 中两条 objective 均已映射，无未覆盖项。

## 5. LLM 调用与 Token 账本（真实记录，不含伪造）

### 5.1 已真实发起的调用

- 开关：`--use-llm`；阶段：`world-brief`（仅喂世界简报，未把整份 spec 交给模型）。
- 网关：`http://127.0.0.1:3010/v1`（`world-design-app/.env`：`LLM_BASE_URL`、`LLM_MODEL=deepseek-v4.1-flash`；密钥仅从环境读取，未写入任何产物/日志）。
- 账本路径：`G:\组件测试\architecture\world-generation\build\token-usage.jsonl`；**累计行数 1**。

| 记录字段 | 值 |
|---|---|
| stage | `world-brief` |
| model | `deepseek-v4.1-flash` |
| status | `blocked` |
| source | `deterministic`（回退 LD 确定性简报，semanticSource `ld-design.json`） |
| httpStatus | **401** |
| errorCode | `invalid_api_key` |
| prompt_tokens / completion_tokens / total_tokens | 0 / 0 / 0 |
| llm.calls | 0 |
| 响应片段 | `{"error":{"code":"invalid_api_key","message":"Missing/invalid API key","type":"api_error"}}` |

### 5.2 失败原因（非静默兜底）

- 网关 `127.0.0.1:3010`（Docker 容器 `qoder-api-proxy`）对 Bearer / raw / x-api-key / 无鉴权四种变体均返回 **HTTP 401 `invalid_api_key`**；鉴权状态存于容器内部 `qoder.db`，不在本任务可写范围内。
- 失败处理：账本落 `status=blocked`、`httpStatus`、`errorCode`、响应片段；简报回退 LD 确定性产物；Token 记 0，**未伪造成功调用、未伪造 token 数**。
- 恢复条件：网关提供有效 API Key 后，重跑 `generate-world.mjs --use-llm` 即可在同一账本追加成功记录（含真实 prompt/completion/total tokens 与模型名）。

### 5.3 资产导出器参与

- 状态：`exporter`（真实调用 `export_runtime_manifest.py`）。
- referenced 20 / exported **20** / missingAssets **0**；导出耗时 15.91 ms；输出清单即 §4.3 `asset-manifest.json`。
- 清单运行时路径已规范化为 `models/<slug>.glb`、`previews/<slug>.<ext>`、`thumbnails/<slug>.<ext>`（ASSET-004/005 告警清零）。

### 5.4 确定性复核

- 固定 seed `1337`；进入 WorldSpec 的时间戳取确定性常量，specHash 不随运行时刻变化。
- 同 seed 两次独立生成比对：基线 `specHash` 一致（已复跑比对通过）；修订号由 `bundle.worldRevision` 承载（基线 0、补丁 1），发布/读取侧从 bundle 字段取值，不猜测索引字段。

---

## 6. 六模板编译与知识绑定

### 6.1 输入与范围

- 模板索引（只读）：`G:\组件测试\godot-client\data\templates\index.json`（6 个 `templateId`）。
- 模板源 spec（只读，字节不变）：`G:\组件测试\architecture\world-templates\base-worlds\<prefix>\world-spec.json`。
- 知识点来源：`world-design-app/data/learning-design-tests/newton-laws/design.json` 的 `knowledgeStructure`（6 条 KP）。
- 可写产物目录：`architecture\world-generation\build\templates\<prefix>\`。

### 6.2 执行命令

```powershell
node architecture/world-generation/tools/compile-template-bundles.mjs --publish
```

- 退出码：**0**；端到端耗时 **1750.6 ms**（六份合计）。
- 发布门禁：仅当 6/6 PASS 且 0 error 才写入 `godot-client/data/templates/bundles/`；未加 `--publish` 或存在未通过模板时禁止发布。

### 6.3 校验结果矩阵

| templateId | worldId | 标题 | 生成目标数 | mappings | assessments | coverage | 资产数 | assetId 失败 | error | warning | 入口场景 |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `tpl.academy` | `world.template.academy` | 河湾学院 | 6 | 4 | 4 | 6 | 44 | 0 | 0 | 0 | `region.academy.south-gate` |
| `tpl.laboratory` | `world.template.laboratory` | 力场实验场 | 6 | 4 | 4 | 6 | 31 | 0 | 0 | 0 | `region.lab.meter-gate` |
| `tpl.workshop` | `world.template.workshop` | 工序工坊镇 | 6 | 4 | 4 | 6 | 35 | 0 | 0 | 0 | `region.workshop.clock-gate` |
| `tpl.historic` | `world.template.historic` | 旧城档案区 | 6 | 4 | 4 | 6 | 39 | 0 | 0 | 0 | `region.historic.south-gate` |
| `tpl.nature` | `world.template.nature` | 河谷观测站 | 6 | 4 | 4 | 6 | 43 | 0 | 0 | 0 | `region.nature.river-camp` |
| `tpl.nexus` | `world.template.nexus` | 数字抽象枢纽 | 6 | 4 | 4 | 6 | 30 | 0 | 0 | 0 | `region.nexus.interface-gate` |

- 每份：`learningMappings = 4`（≥4 达标），知识槽 4 个全部绑定；coverage 6 条覆盖全部 6 个 KP（终槽收口 `kp.interaction-pairs`、`kp.third-law`、`kp.system-modeling`）。
- 已发布副本逐一复核：6 个 `.bundle.json` 校验均 `ok=true`、0 error / 0 warning。

### 6.4 注入与绑定规则（均落在 bundle 的 WorldSpec 副本，源模板字节不变）

- 身份注入：`courseId=course.<prefix>`、`chapterId=chap.<prefix>.base`、`revision=0`；`entryScene` 取索引入口场景，缺省回退第一个区域，`spawnId=spawn.player.start`；`interiorSceneMap` 全部映射 `generic.interior`。
- 任务目标注入（Q1）：每个任务按 `activityIds` 生成目标，`objectiveId=obj.<activityId>`、`required=true`、标题取活动名，并同步 `objectiveIds`；未出现「接取即完成」（目标与活动/评估/证据链一致）。
- 知识绑定（`knowledge-binder.mjs`）：4 槽（slot-a/b/c/climax）↔ 知识点轮转绑定；产出 `bindings.json`，并把 `learningMappings` / `assessmentPlan` / `knowledgePointCoverage` 合并进副本；槽位活动回挂 `assessmentId` 与 `objectiveIds`。
- 源模板核对：六份源 `world-spec.json` 中 `courseId`/`chapterId` 为空、`learningMappings=0`、任务 objectives 为空，修改只发生在 `build/templates/` 副本与发布 bundle。

### 6.5 发布产物

目录：`G:\组件测试\godot-client\data\templates\bundles\`

| 文件 | 内容 |
|---|---|
| `tpl.academy.bundle.json` | 学院模板 bundle |
| `tpl.laboratory.bundle.json` | 实验场模板 bundle |
| `tpl.workshop.bundle.json` | 工坊模板 bundle |
| `tpl.historic.bundle.json` | 旧城档案模板 bundle |
| `tpl.nature.bundle.json` | 河谷观测模板 bundle |
| `tpl.nexus.bundle.json` | 数字枢纽模板 bundle |
| `index.json` | 发布索引：`templateId / worldId / title / mode / entryScene / assets / bundleFile`（6 条） |

构建侧副本：`architecture\world-generation\build\templates\<prefix>\{bundle.json, world-spec.json, world-spec.snapshot.json, asset-manifest.json, bindings.json, compile-report.json}`；汇总矩阵见 `build\templates\compile-summary.json`。

---

## 7. 未完成 / 受限项（如实列出，不以 PARTIAL 掩盖）

1. **LLM 真实调用未成功**：网关 3010 返回 401 `invalid_api_key`，本轮 0 次成功 LLM、token 全 0；管线已按阻断路径落账并回退确定性简报。待网关鉴权可用后重跑 `--use-llm` 补记真实 token。
2. **LD 目标数量**：设计文件实测 2 条 objective；若上游后续扩到 4 条，覆盖核算与映射会按同一机制扩展。
3. **导出器 GLB 拷贝**：本轮调用未开启资产拷贝步骤（`copy=false`），清单记录的是规范化运行时相对路径；二进制 GLB 落地由发布/打包阶段处理。
4. 既有 `build\template-audit\` 为早期留档目录，本轮未改动；`world.rank-basin`、`world.photosynthesis-001` 产物未重编译、未覆盖。

## 8. 自检清单

- [x] 物理世界可执行入口 `tools/generate-world.mjs` 存在并真实跑通，产出 bundle / WorldSpec / manifest / generation-manifest。
- [x] 未用 photosynthesis 示例冒充物理世界；未手写物理 WorldSpec（由 LD/GD 程序化装配）。
- [x] 命令、退出码、产物绝对路径、实体计数、耗时均已记录（§3、§4）。
- [x] 同 seed 可重复执行，specHash 稳定（§5.4）。
- [x] 导出器真实参与；资产 DB 检索结果与 missingAssets=0 写入清单与本报告。
- [x] Token 账本路径、累计行数、blocked 原因与真实 HTTP 状态已记录；未静默 fallback。
- [x] worldScale 计数与实际实体一致；基线与 rev1 均 0 error / 0 warning。
- [x] 每条 LD objective 均有映射（goal.1 基础章，goal.2 补丁章），无沉默未覆盖项。
- [x] 修订号读取自 `bundle.worldRevision`，不猜测索引字段。
- [x] 六模板 `compile-template-bundles.mjs` + `knowledge-binder.mjs` 交付；6/6 PASS、0 error 后才发布；索引字段齐备。
- [x] 模板源文件字节不变；未覆盖 `godot-client/data/bundle.json`；未改动 schema / 合同文件。