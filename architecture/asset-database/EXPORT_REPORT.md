# Asset Database Integration · 导出与运行时清单报告

- 执行时间：2026-12-06（Asia/Shanghai）
- 项目根：`G:\组件测试`
- 模块范围：`architecture/asset-database/**`；可写 `godot-client/assets/models/**`（仅新增/同名同内容覆盖 GLB）与 `godot-client/data/asset-manifest-<worldId>.json`（新文件）
- 冻结依据：`architecture/schema/CONTRACT_FREEZE.md` §5；`runtime-world-bundle-schema.json` 的 `RuntimeAssetManifest` / `RuntimeAssetRecord`
- 运行环境：Windows，Python 3.13.18，零第三方依赖；未改动 `godot-client/scripts/**`、`architecture/schema/**`、`world-design-app/**`

## 1. 交付物

| 类型 | 路径 | 说明 |
|---|---|---|
| 新增脚本 | `architecture/asset-database/tools/export_runtime_manifest.py` | 从 asset-index 按世界引用集合裁剪导出运行时清单；幂等复制 GLB |
| 修改脚本 | `architecture/asset-database/tools/asset_query.py` | 新增 `resolve` 子命令；既有 `search/get/facets/compose` 行为不变 |
| 新增清单 | `godot-client/data/asset-manifest-world.rank-basin.json` | 《秩域》运行时清单，54 条 |
| 新增清单 | `godot-client/data/asset-manifest-world.photosynthesis-001.json` | 光合作用示例世界清单，5 条 |
| 备份 | `integration/backups/20261206-105124/asset_query.py` | 改动前原件；登记于 `integration/backups/MANIFEST.md` |

> 说明：按任务口径，resolve 能力以 `asset_query.py resolve <assetId>` 子命令交付（与 CONTRACT_FREEZE §10 接口摘要一致），未另建 `resolve_asset.py`。

## 2. 解析链与字段规则

解析链（CONTRACT_FREEZE §5）：

```
WorldSpec.assetReferences[].assetId
  → manifest.assets[] (id, slug, dimensions, runtime.yawDeg)
  → res://assets/models/<slug>.glb
```

- **slug 规则**：assetId 点号换连字符，`env.arch-01 → env-arch-01`；符合 schema slug 正则 `^[a-z0-9][a-z0-9-]*$`。138 条 assetId 生成的 slug **无冲突**。
- **源文件权威**：GLB 源路径一律取索引 `filePath`（相对项目根），`glbAbsPath` 由项目根拼接并校验存在；slug 仅作为运行时目标文件名。审计发现 75 条记录的磁盘文件名与“点号→连字符”结果不一致（例如 `eq.lab-terminal` 源文件为 `equip.lab-terminal.glb`，`pir.sand-patch` 源文件为 `nat-sand.glb`），因此不能用 slug 反推源路径。
- **yawDeg**：优先读 GLB 同名 sidecar JSON（`<glb>.json`）的 `runtime.yawDeg`；无 sidecar 时默认 `0.0`。当前仅旧 54 件存在 sidecar，其余 84 件按默认值导出。
- **碰撞**：`collisionType`（box/capsule/…）与 `collisionStatus`（embedded/proxy-valid/not-required/missing）分别登记；运行时记录 `runtime.collision` 取 `collisionStatus`。
- **许可**：逐字保留索引 `license`（spdx/name/url/attributionRequired/file）。

### 字段映射（index → RuntimeAssetRecord）

| RuntimeAssetRecord | 来源 |
|---|---|
| `id` | 索引 `assetId` |
| `slug` | `assetId` 点号→连字符 |
| `name` | `assetName` |
| `category` | `category` |
| `group` / `slot` | sidecar `group` / `slot`（无 sidecar 为空串） |
| `purpose` | `semanticRole` |
| `tags` / `semanticTags` | `semanticTags` |
| `license` | 索引 `license` |
| `files.glb` / `preview` / `thumbnail` | `filePath` / `previewPath` / `thumbnailPath` |
| `dimensions.unit` / `dimensions.size` | `dimensions.unit` / `[width, height, depth]` |
| `runtime.scale` | `runtimeScale` |
| `runtime.yawDeg` | sidecar `runtime.yawDeg`，缺省 `0.0` |
| `runtime.collision` | `collisionStatus` |
| `compositionSlots` | `compositionSlots` |
| `performance.*` | 索引 `performance`（triangleTier/triangleCount/drawCallEstimate/materialCount/textureMemoryKB/webCostClass/recommendedLod） |

## 3. 实测记录

### 3.1 全库 resolve：138/138 成功

遍历 `asset-index.json` 全部 138 条记录，逐条调用 `resolve_asset` 解析并校验磁盘 GLB 存在。

```text
index records: 138
resolve OK: 138
resolve FAIL: 0
```

结论：**PASS**。

单条样例（`python architecture/asset-database/tools/asset_query.py resolve env.arch-01 --json`）：

```json
{
  "assetId": "env.arch-01",
  "slug": "env-arch-01",
  "glbFile": "assets/approved/environment/env-arch-01.glb",
  "glbAbsPath": "G:\\组件测试\\assets\\approved\\environment\\env-arch-01.glb",
  "dimensions": { "size": [2.0, 2.4, 0.2], "unit": "m" },
  "yawDeg": -90.0,
  "collision": { "type": "box", "status": "proxy-valid" },
  "license": {
    "spdx": "CC0-1.0",
    "name": "Creative Commons Zero 1.0 Universal",
    "url": "https://creativecommons.org/publicdomain/zero/1.0/",
    "attributionRequired": false,
    "file": "licenses/kenney/kenney-LICENSE.txt"
  },
  "semanticTags": ["门洞", "拱门", "入口", "doorway", "arch", "opening", "entry", "2m", "圆拱门洞"],
  "compositionSlots": ["shell.doorway"]
}
```

### 3.2 world.rank-basin（bundle 输入，带复制）

命令：

```powershell
python architecture/asset-database/tools/export_runtime_manifest.py `
  --bundle architecture/world-generation/build/world.rank-basin/bundle.json `
  --out godot-client/data/asset-manifest-world.rank-basin.json --copy
```

实测输出：

```json
{
  "worldId": "world.rank-basin",
  "source": "bundle",
  "referenced": 54,
  "exported": 54,
  "copy": true,
  "copied": 0,
  "skippedIdentical": 54,
  "overwritten": 0,
  "bytesCopied": 0,
  "elapsedMs": 30.82,
  "out": "godot-client/data/asset-manifest-world.rank-basin.json"
}
```

- 引用 54 条，导出 54 条，缺失 0。
- 54 个既有 GLB 经 sha256 比对全部一致，按幂等策略跳过；`godot-client/assets/models/` 前后均为 54 个 GLB，未新增/删除文件。
- 与编译器 `compile-report.json` 的 `assetReferences=54 / manifestAssets=54` 一致。

### 3.3 world.photosynthesis-001（bundle 输入，带复制）

命令：

```powershell
python architecture/asset-database/tools/export_runtime_manifest.py `
  --bundle architecture/world-generation/build/world.photosynthesis-001/bundle.json `
  --out godot-client/data/asset-manifest-world.photosynthesis-001.json --copy
```

实测输出：

```json
{
  "worldId": "world.photosynthesis-001",
  "source": "bundle",
  "referenced": 5,
  "exported": 5,
  "copy": true,
  "copied": 0,
  "skippedIdentical": 5,
  "overwritten": 0,
  "bytesCopied": 0,
  "elapsedMs": 17.17,
  "out": "godot-client/data/asset-manifest-world.photosynthesis-001.json"
}
```

- 引用 5 条，导出 5 条，缺失 0；5 个既有 GLB sha256 一致，全部跳过。
- 与编译器 `compile-report.json` 的 `assetReferences=5 / manifestAssets=5` 一致。

### 3.4 `--world-spec` 输入路径（snapshot 校验）

导出器同时接受裸 WorldSpec 快照。对 `world-spec.snapshot.json` 干跑（不复制）：

```json
{
  "worldId": "world.rank-basin",
  "source": "world-spec",
  "referenced": 54,
  "exported": 54,
  "elapsedMs": 23.08
}
```

`--bundle` 与 `--world-spec` 两条输入路径结果一致。

### 3.5 physics.mechanics 世界：未执行及原因

- 检查路径：`architecture/world-generation/build/world.physics.mechanics/bundle.json` —— **不存在**。
- 全项目检索 `physics / mechanics / newton` 的 WorldSpec / bundle 产物：**0 命中**（仅有 MAR 文档 `missing-asset-requests/physics-lab-mechanics.json` 与查询样例）。
- **未执行该世界导出**。原因：并行生成的世界产物尚未落盘，导出器无输入可读；按契约不伪造清单。待 `build/world.physics.mechanics/bundle.json`（或对应 spec）出现后，用同一命令补跑即可。

### 3.6 84 件旧 manifest 之外资产的可导出性验证

旧运行时 manifest 仅 54 条，其余 84 件此前不可加载。为证明导出器能裁剪出这些资产（而不是只服务旧 54 件），构造合成 spec 抽样 8 件覆盖不同类别（`nat.grass`、`nat-cliff`、`pir.sand-patch`、`eq-lab-terminal`、`arch.house-01`、`char.student-01`、`furn-bookcase-open`、`road-straight`），复制到临时 models 目录：

```json
{
  "worldId": "world.new-assets-sample",
  "referenced": 8,
  "exported": 8,
  "copied": 8,
  "skippedIdentical": 0,
  "overwritten": 0,
  "bytesCopied": 737752,
  "elapsedMs": 19.83
}
```

落盘 8 个 GLB（临时目录，未污染 `godot-client/assets/models/`）：

| slug | 源文件（索引 filePath） | 字节 |
|---|---|---:|
| `arch-house-01.glb` | `assets/approved/architecture/arch.house-01.glb` | 121,052 |
| `char-student-01.glb` | `assets/approved/characters/char.student-01.glb` | 559,728 |
| `eq-lab-terminal.glb` | `assets/approved/education/equip.lab-terminal.glb` | 16,740 |
| `furn-bookcase-open.glb` | `assets/approved/furniture/furn.bookcase-open.glb` | 18,212 |
| `nat-cliff.glb` | `assets/approved/nature/nat.cliff.glb` | 2,976 |
| `nat-grass.glb` | `assets/approved/nature/nat-grass.glb` | 1,568 |
| `pir-sand-patch.glb` | `assets/approved/nature/nat-sand.glb` | 10,760 |
| `road-straight.glb` | `assets/approved/nature/road.straight.glb` | 6,716 |

幂等复跑同一命令：`copied=0, skippedIdentical=8, bytesCopied=0, elapsedMs=12.36`——同名且 sha256 一致即跳过，不重复写盘。

抽查 `char.student-01.glb` 源/目标 sha256：**一致**。

### 3.7 缺失资产策略（必须非零退出、不伪造）

构造含 1 个真实引用 + 2 个索引不存在 assetId 的 spec：

```text
ERROR: 2 referenced assetId(s) absent from asset-index:
  - char.ghost-01
  - eq.magic-rail-99
Refusing to fabricate manifest records.
```

- 退出码：**2**；未写出清单文件。
- `missingAssets[].requestId`（如 `char.npc-guide-01`）走缺失请求通道，不计入待解析引用，未被误判为缺资产。
- 退出码约定：`0` 成功；`2` 引用 assetId 不在索引；`3` 索引内 GLB 磁盘文件缺失；`1` resolve 未命中/文件缺失。

## 4. 覆盖统计

| 指标 | 数量 | 说明 |
|---|---:|---|
| asset-index 记录总数 | 138 | 索引未改动，只读 |
| 旧 Runtime manifest 条数 | 54 | `godot-client/data/asset-manifest.json`（原件未改） |
| 旧 models 目录 GLB | 54 | 审计基线 |
| 旧 manifest 缺口（索引有、旧清单无） | 84 | 即“84 件不可加载”缺口 |
| rank-basin 引用 / 导出 | 54 / 54 | 缺失 0 |
| photosynthesis 引用 / 导出 | 5 / 5 | 缺失 0 |
| 两份新清单并集覆盖 | 54 | photosynthesis 引用均在 rank-basin 集合内 |
| 导出后仍未进入任一已发布世界清单 | 84 | 属按世界裁剪的预期结果；被引用时导出器可补入（见 3.6） |
| 旧 manifest 中不在索引的 id | 0 | 双向对账无悬空引用 |

## 5. 性能记录

| 运行 | 引用 | 导出 | 复制 | 跳过(同哈希) | 覆盖写 | 复制字节 | 耗时 |
|---|---:|---:|---:|---:|---:|---:|---:|
| rank-basin `--bundle --copy` | 54 | 54 | 0 | 54 | 0 | 0 | 30.82 ms |
| photosynthesis `--bundle --copy` | 5 | 5 | 0 | 5 | 0 | 0 | 17.17 ms |
| rank-basin `--world-spec`（干跑） | 54 | 54 | 0 | 0 | 0 | 0 | 23.08 ms |
| 新资产抽样 `--copy`（首跑） | 8 | 8 | 8 | 0 | 0 | 737,752 | 19.83 ms |
| 新资产抽样 `--copy`（幂等复跑） | 8 | 8 | 0 | 8 | 0 | 0 | 12.36 ms |

## 6. 运行时可加载性闭环校验

对两份新清单逐条校验：必填字段齐全、slug 符合正则、`res://assets/models/<slug>.glb` 在磁盘真实存在。

```text
asset-manifest-world.rank-basin.json: assets=54
asset-manifest-world.photosynthesis-001.json: assets=5
total records checked: 59
missing runtime GLB: 0
bad slug: 0
missing required fields: 0
VERIFY PASS: every record resolves to an existing res://assets/models/<slug>.glb
```

## 7. 约束遵守与自检

- **索引语义未改**：`asset-index.json` 保持 1,039,348 字节；`build/validate_asset_database.py` 只读自检结果 `PASS: all checks passed`（138/138/138 glb/preview/thumb，issues=[]）。
- **未删除任何 GLB**：`godot-client/assets/models/` 前后均为 54 个 GLB；临时复制落在工作区临时目录。
- **边界文件未改**：`godot-client/scripts/**`、`architecture/schema/**`、`world-design-app/**` 零改动。
- **未打印密钥**：日志与清单不含任何凭据。
- **既有 CLI 回归**：`get`、`facets` 复跑正常；`resolve` 为追加子命令。

## 8. 已知边界与后续

1. **84 件资产仍未进入已发布世界清单**：这是“按世界裁剪”的预期，不是工具缺陷；任一新世界 spec 引用到时，导出器会自动补入并幂等复制（3.6 已验证）。
2. **physics.mechanics 未导出**：世界产物尚未生成；`missing-asset-requests/physics-lab-mechanics.json` 登记的力学轨道/讲台/白板缺口仍需走 MAR 流程，导出器不会用低分资产或虚构 id 顶替。
3. **sidecar 覆盖不全**：仅旧 54 件有 `<glb>.json`；新补入资产的 `yawDeg` 缺省 `0.0`、`group/slot` 为空，后续可在入库流程中补 sidecar。
4. **全库无 LOD**：索引既有事实，本模块不引入 LOD 产物；`performance.recommendedLod` 按索引原值透传。

## 9. 结论

| 检查项 | 结果 |
|---|---|
| 全库 resolve 138/138 | **PASS** |
| rank-basin 导出（54/54，清单 slug 文件全部存在） | **PASS** |
| photosynthesis-001 导出（5/5，清单 slug 文件全部存在） | **PASS** |
| 缺失资产非零退出、不伪造 | **PASS** |
| 旧 84 件可被导出器裁剪/复制（抽样 8 件 + 幂等复跑） | **PASS** |
| physics.mechanics 世界导出 | **未执行**（输入 bundle/spec 不存在，原因见 3.5） |
| 索引只读自检 | **PASS** |

**总体：PASS（本模块范围内）**。工具链已闭环：asset-index 为语义与源文件权威，运行时清单为派生产物；两份夹具世界清单可被 Godot 按 `slug` 拼出真实存在的 GLB。遗留项均依赖世界生成器后续产物（physics 世界、新资产 sidecar），不阻断本模块交付。

---

# 六模板接入增量（2026-12-06 第二轮）

## 10. 本轮背景与范围

依据 `integration/INCREMENTAL_TEMPLATE_AUDIT.md` §3、§5.2：

- 全局 manifest 138 条中，54 条 `files.glb` 仍指向 `approved/...`（在 `godot-client/assets` 下不存在），根因是模板批次导出器对旧记录做了 `existingById` 整体透传。
- 61/138 个 assetId 为连字符历史形式（如 `nat-rock-a`）；Schema A1 放宽进行中，**本轮不重命名任何资产**，仅补兼容标记。
- 11:05:14 事故：集成侧把 bundle 的 54 条裁剪清单写回了全局 manifest。本轮从机制上禁止单世界导出器触碰全局清单。

本轮改动范围：`architecture/asset-database/**`；一次性授权修改 `architecture/world-templates/tools/export-runtime-manifest.mjs`（唯一例外）。未改 `godot-client/data/templates/**`、各模板 JSON、`assets/models` 下任何 GLB 内容。

### 10.1 备份登记

| 时间戳 | 备份内容 | 路径 |
|---|---|---|
| 20261206-111307 | 修改前 `asset-database/tools/export_runtime_manifest.py` | `integration/backups/20261206-111307/export_runtime_manifest.py` |
| 20261206-111408 | 修改前 `world-templates/tools/export-runtime-manifest.mjs` | `integration/backups/20261206-111408/export-runtime-manifest.mjs` |
| 20261206-111458 | 重生成前全局 138 条 manifest | `integration/backups/20261206-111458/asset-manifest.before-regen.json` |

## 11. 单世界导出器硬保护（Python）

`export_runtime_manifest.py` 新增 `guard_out_path`：

- `--out` 解析到 `godot-client/data/asset-manifest.json`（全局清单）→ 退出码 2，提示「全局清单只允许由 `architecture/world-templates/tools/export-runtime-manifest.mjs` 生成」。
- 输出落在 `godot-client/data/` 下时，文件名必须以 `asset-manifest-world.` 开头；否则退出码 2。
- 写到 `build/` 等其他目录不受限。

实测两条拒绝路径（均退出码 2，全局清单未被写）：

```text
ERROR: 全局清单只允许由 architecture/world-templates/tools/export-runtime-manifest.mjs 生成；
单世界导出器不得写 godot-client/data/asset-manifest.json。          # --out 指向全局清单
ERROR: 单世界清单只允许写 godot-client/data/asset-manifest-world.<worldId>.json 或 build 目录。  # 数据目录错误命名
```

## 12. 模板批次导出器修订（mjs）

`export-runtime-manifest.mjs` 修订点：

1. **`files.glb` 归一化**：138 条记录统一写 `models/<slug>.glb`；旧记录不再整体透传 `approved/...` 路径（其余历史运行时字段保留，避免回归既有世界）。
2. **兼容标记**：id 不符合点号 pattern（`^[a-z][a-z0-9-]*\.[a-z0-9][a-z0-9-]*$`）的 61 条，补 `sourceAssetId`（值 = id 本身）；点号 id 不加该字段。
3. **输出前自检**（任一失败即退出码 2、不写清单）：id 唯一；`license.spdx` 非空；`files.glb` basename == `slug + '.glb'`；目标 `models/<slug>.glb` 磁盘存在。
4. **GLB 幂等、禁止覆盖**：目标缺失才复制；已存在且 sha256 一致则跳过；已存在但哈希不同则报错拒绝覆盖（不再无条件 `copyFileSync`）。

## 13. 全局清单重生成与复验矩阵

### 13.1 前后指纹

| 状态 | 字节数 | SHA-256 |
|---|---:|---|
| 重生成前（备份） | 448,104 | `45CE1CBD2C22F787D260ABB25713916FB533C42D3454B808FE92C89761388277` |
| 重生成后 | 449,860 | `3A376D4596ED4367A6D9E20FE3E55B0C285C4C72AEE41A3F9B3F4C3A3E4B8DAF` |

### 13.2 复验结果（138 条全量）

| 检查项 | 结果 |
|---|---:|
| manifest 记录数 / 索引记录数 | 138 / 138 |
| 索引有、清单无 | 0 |
| 清单有、索引无 | 0 |
| 重复 id | 0 |
| license 为空 | 0 |
| `files.glb` 非 `models/` 前缀 | 0（修订前 54） |
| basename ≠ `slug.glb` | 0 |
| 运行时 GLB 缺失 | 0 |
| 连字符 id 缺 `sourceAssetId` | 0（61 条全部补齐） |
| 点号 id 误带 `sourceAssetId` | 0 |
| 磁盘有、清单无 slug | 0 |
| 清单有、磁盘无 GLB | 0 |
| 非点号 id 总数 | 61 |

复验脚本结论：**VERIFY PASS**。

### 13.3 models 目录零覆盖

重生成前后 `godot-client/assets/models/` 均为 138 个 GLB；11:14 之后被修改的 GLB 数量为 **0**（mjs 幂等复制，未覆盖任何既有模型）。

## 14. 六模板单世界导出

> 路径说明：任务描述为 `build/templates/<id>/bundle.json`；并行生成产物实际落在 `build/template-audit/<id>/bundle.json`，本轮按实际路径接入。

对六份 bundle 跑单世界导出器（未带 `--copy`，不触碰 models）：

| 模板 | worldId | 引用 | 导出 | 缺失 | 耗时 | 产物 |
|---|---|---:|---:|---:|---:|---|
| academy | `world.template.academy` | 44 | 44 | 0 | 19.60 ms | `godot-client/data/asset-manifest-world.template.academy.json` |
| historic | `world.template.historic` | 39 | 39 | 0 | 16.81 ms | `asset-manifest-world.template.historic.json` |
| laboratory | `world.template.laboratory` | 31 | 31 | 0 | 15.46 ms | `asset-manifest-world.template.laboratory.json` |
| nature | `world.template.nature` | 43 | 43 | 0 | 18.40 ms | `asset-manifest-world.template.nature.json` |
| nexus | `world.template.nexus` | 30 | 30 | 0 | 17.25 ms | `asset-manifest-world.template.nexus.json` |
| workshop | `world.template.workshop` | 35 | 35 | 0 | 16.55 ms | `asset-manifest-world.template.workshop.json` |
| **合计** | — | **222** | **222** | **0** | — | — |

六份清单闭环复验：222 条记录，重复 id 0、slug 非法 0、运行时 GLB 缺失 0。

### 14.1 上一轮遗留：physics.mechanics 补跑

`world.physics.mechanics/bundle.json` 已由并行生成器落盘（上一轮报告标记「未执行」）。本轮补跑：引用 20 / 导出 20 / 缺失 0，耗时 14.35 ms，产物 `godot-client/data/asset-manifest-world.physics.mechanics.json`；20 条 slug 对应 GLB 全部存在。

## 15. 两件尺寸非舍入差异（只读核对）

仅做三方核对，**未改 index、sidecar、GLB**。GLB 实测值由解析 POSITION accessor 的 `min/max` 得到；`assets/approved/...` 源 GLB 与 `models/...` 目标 GLB sha256 一致，复制环节无变形。

### 15.1 `eq.control-console-01`

| 轴向 | index 尺寸 | sidecar / manifest | GLB 实测 bounds |
|---|---:|---:|---:|
| X（宽） | 1.024 | 0.895 | 0.900 |
| Y（高） | 0.600 | 0.600 | 0.600 |
| Z（深） | 1.116 | 1.006 | 0.695 |

GLB 实测：min `[-0.45, 0.0, -0.3724]`，max `[0.45, 0.6, 0.3224]`；源/目标 GLB sha 前缀 `45288b575f5851a7`。

### 15.2 `eq.computer-terminal-01`

| 轴向 | index 尺寸 | sidecar / manifest | GLB 实测 bounds |
|---|---:|---:|---:|
| X（宽） | 0.571 | 0.494 | 0.400 |
| Y（高） | 0.661 | 0.661 | 0.6609 |
| Z（深） | 0.554 | 0.455 | 0.4381 |

GLB 实测：min `[-0.2, 0.0, -0.175]`，max `[0.2, 0.6609, 0.2631]`；源/目标 GLB sha 前缀 `818927d9755d6cd5`。

### 15.3 差异判断与建议口径

- **Y 向三方一致**（0.600 / 0.661），高度可信。
- **X/Z 向三方逐级偏小**：index 为最早一轮设计尺寸（整体偏大），sidecar/manifest 为入库包络估算，GLB accessor min/max 为几何实测权威。当前 manifest 的 Z 向包络相对实测偏大，可能造成碰撞盒虚胖。
- **建议口径**（后续流程执行，不在本轮范围）：
  1. 碰撞体与邻近检测以 GLB 实测 bounds 为准；
  2. 用当前 GLB 重算 sidecar 与 index 的宽/深尺寸，消除历史口径差；
  3. 注意 console 的 Z 向不居中（min −0.3724 / max 0.3224），重算时保留原始 bounds，不要按 `centerXZ=[0,0]` 重新居中。

## 16. 增量结论

| 检查项 | 结果 |
|---|---|
| 单世界导出器禁止写全局清单（exit 2 实测） | **PASS** |
| 全局清单 `files.glb` 138/138 归一化为 `models/<slug>.glb` | **PASS** |
| 138 复验矩阵（路径/basename/license/id 唯一/slug 磁盘对齐） | **PASS** |
| 六模板导出 222 条、缺失 0、闭环 0 问题 | **PASS** |
| physics.mechanics 补跑 20/20、缺失 0 | **PASS** |
| models/*.glb 零覆盖、零删除 | **PASS** |
| 两件尺寸差异定位与口径建议 | **PARTIAL**（只读核对完成；index/sidecar 尺寸修正待后续流程） |

**总体：PASS（工具链与清单闭环）**。遗留 PARTIAL 项仅为历史尺寸数据口径对齐，不阻断本轮模板批次接入；61 条连字符 id 的正式命名随 Schema A1 放宽后再统一处理。
