# 检索 API Retrieval API

面向 World Architect / 课程生成器的稳定接口。实现：`tools/asset_query.py`（CLI）与 `tools/run_query_spec.py`（声明式查询）。所有查询只读 `asset-index.json`，不访问网络，不调用 LLM。

## 1. 快速开始

```powershell
cd G:\组件测试\architecture\asset-database

# 列出 facet 与计数
python tools\asset_query.py facets --facet byCategory

# 自由检索
python tools\asset_query.py search --q 实验台 --top 5

# 组合一个 10×10 m 实验室
python tools\asset_query.py compose --program laboratory --room 10x10 `
  --course "大学物理 · 力学实验" --require "力学实验设备" --max-tris 60000

# 跑声明的课程查询，输出紧凑 JSON
python tools\run_query_spec.py queries\physics-lab-mechanics.json `
  --out queries\results\physics-lab-mechanics.result.json
```

## 2. CLI 命令

### `facets`

```powershell
python tools\asset_query.py facets --facet byCategory
```

输出 `{值: 数量}`。可用 facet：`byCategory`、`bySubcategory`、`byProgram`、`byBiome`、`byWorldGrammar`、`byQuality`、`byCollisionStatus`、`byPerformanceTier`、`bySizeClass`、`byAnimationStatus`、`byLicense`、`byPlacementGrammar`。

### `search`

| 参数 | 类型 | 说明 |
|---|---|---|
| `--q` | string | 自由文本；空则只做 facet 过滤 |
| `--category` | string[] | 主类别或程序名；AND |
| `--subcategory` | string[] | 子类别；AND |
| `--tag` | string[] | 标签；默认 any，`--tag-mode all` 为全部 |
| `--program` | string[] | 功能程序；AND |
| `--biome` | string[] | 官方 biome；AND |
| `--grammar` | string[] | 15 种世界语法；AND |
| `--placement` | string[] | 原始放置语法；AND |
| `--building` | string[] | 兼容建筑；AND |
| `--room` | string[] | 兼容房间；AND |
| `--style` | string | `polished-stylized` |
| `--quality` | string[] | approved / review / all |
| `--collision` | string[] | valid / none / missing / embedded / proxy |
| `--lod` | string[] | none / lod1 / lod2 / lod3 / impostor |
| `--animation` | string[] | static / animated / riggable |
| `--slot` | string[] | 组合槽位前缀；AND |
| `--max-tris` / `--min-tris` | int | 三角面范围 |
| `--max-materials` | int | 材质数上限 |
| `--tier` | string[] | low / medium / high / very-high |
| `--max-dim` / `--min-dim` | float | 最大边范围（米） |
| `--exclude` | string[] | 排除 assetId |
| `--id-prefix` | string[] | 限定前缀 |
| `--top` | int | 返回条数，默认 8 |
| `--format` | enum | summary / json / ids / compact |
| `--max-tokens` | int | compact 输出预算，默认 1200 |

自由文本最高分 < 40 时返回空；不会用低分资产填充。

### `get`

```powershell
python tools\asset_query.py get arch.laboratory-01
python tools\asset_query.py get arch.laboratory-01 --format summary
```

返回单条完整记录（原始 23 字段 + 派生字段）或摘要。`notes` 保留原始 manifest 值，`curatedNotes` 是人工整理的用途/摆放说明；两者不要混用。

### `compose`

| 参数 | 类型 | 说明 |
|---|---|---|
| `--program` | string | 必填；7 个 bundle 之一 |
| `--room` | `WxD` | 例如 `10x10`、`24x18`；单位米 |
| `--course` | string | 课程标签，仅用于输出 |
| `--require` | string[] | 语义需求；可重复；全 token 命中才算 matched |
| `--max-tris` | int | 室内三角面上限；可选槽位超预算会被跳过 |
| `--optional-qty` | int | 可选槽位数量上限，默认 1 |
| `--format` | enum | summary / json |

输出包含：`query`、`bundle`、`slots`、`requirements`、`missing`、`warnings`、`optimization`、`budget`、`notes`。

## 3. 声明式查询 spec

`queries/*.json` 是给课程生成器/人类读的查询单：

```json
{
  "name": "physics-lab-mechanics",
  "course": "大学物理 · 力学实验",
  "compact": true,
  "compose": {
    "program": "laboratory",
    "room": "10x10",
    "require": ["力学实验设备", "教师讲台", "黑板或白板"],
    "maxTris": 60000,
    "optionalQty": 4
  },
  "searches": [
    { "label": "实验台候选", "q": "实验台", "top": 5 },
    { "label": "力学设备语义近邻", "q": "力学 实验设备 滑轮 弹簧 测力计", "top": 8 }
  ]
}
```

`run_query_spec.py` 读取 spec，调用与 CLI 相同的函数，输出：

```json
{
  "specName": "...",
  "course": "...",
  "generatedAt": "...",
  "index": "...",
  "composition": { "...": "..." },
  "searches": [
    { "label": "...", "query": {}, "totalMatched": 0, "returned": 0, "assets": [] }
  ],
  "compact": true
}
```

`compact=true` 时 composition 只保留槽位、需求、缺失、警告、预算、备注；search 只保留摘要字段。完整记录用 `get` 按需取。

## 4. 结果字段

### composition.slots[]

| 字段 | 说明 |
|---|---|
| `slot` | 槽位名 |
| `stage` | `interior` / `exterior` |
| `required` | 是否必需 |
| `qty` | 数量 |
| `assetId` / `name` | 资产 |
| `trisEach` / `trisTotal` | 单件/合计三角面 |
| `drawCalls` | 该槽位合计 draw call 估算 |
| `alternatives` | 备选 assetId（最多 3） |
| `reason` | 选择原因 |

### composition.budget

| 字段 | 说明 |
|---|---|
| `triangleTotalInterior` | 室内三角面 |
| `drawCallEstimateInterior` | 未合并 draw calls |
| `drawCallEstimateInteriorAfterMerge` | 按唯一资产合并后估算 |
| `triangleTotalExterior` | 室外外壳 |
| `drawCallEstimateExterior` | 室外 draw calls |
| `triangleTotalAllIncludingExterior` | 两者相加（仅参考，非同屏） |
| `textureMemoryKB` | 未压缩 RGBA 估算 |
| `status` | within-budget / over-budget |

### composition.requirements[]

| 字段 | 说明 |
|---|---|
| `requirement` | 原始需求 |
| `status` | matched / missing |
| `assetId` / `name` / `confidence` | matched 时 |
| `nearest` | missing 时的近邻及分值 |
| `nextStep` | `semantic-neighbor → modular-composition → procedural → Missing Asset Request` |

### composition.missing[]

`{slot, reason, required}`。`requirement:<文本>` 表示语义需求缺失。

## 5. 与 World Architect 的集成

推荐顺序：

1. 课程规划给出 `program`、房间尺寸、必需功能、预算。
2. 调 `compose` 得到槽位表与缺失。
3. 只把槽位表 + 缺失 + 预算 + 警告发给 World Architect；不要发完整索引。
4. World Architect 对每个槽位用 `get` 取详细尺寸/碰撞/动画。
5. 缺失项走 `missing-asset-policy.md`，生成 MAR。
6. 场景生成后回写 `AssetMapping.csv`（assetId、count、transform、placementRule）。
7. 运行性能验收（见 `performance-budget.md`）。

## 6. Token 预算

| 输出 | 大小 | 约 token | 用途 |
|---|---:|---:|---|
| 完整索引 | 1,039,348 B | ~300k | 离线构建/审计，不进提示词 |
| 完整 result JSON | 12–15 KB | ~4–5k | 存档、复现 |
| 紧凑 result | 12–15 KB | ~4–5k | 当前 spec 默认 |
| 手工摘要 | 2–3 KB | ~0.8–1.2k | 直接进 World Architect |
| 单资产 `get` | ~6 KB | ~1.5k | 按需取一个 |

`compact` 不是“极小”，只是去掉重复字段；如果提示词预算紧，按槽位表再压成 10–15 行摘要。

## 7. 错误码

| 场景 | 行为 | 退出码 |
|---|---|---|
| 未知 facet | 打印可用 facet | 1 |
| 资产不存在 | `asset not found: <id>` | 1 |
| 未知程序 | 打印 7 个 bundle | 1 |
| 房间格式错 | `bad --room` | 1 |
| 索引缺失/损坏 | Python 异常；检查 `asset-index.json` | 1 |
| 查询无匹配 | 正常返回空，`totalMatched=0` | 0 |

## 8. Python 调用

```python
import sys
sys.path.insert(0, r"G:\组件测试\architecture\asset-database\tools")
import asset_query as aq

aq.DB = aq.load_index()
rows, total = aq.run_search(aq.DB, argparse.Namespace(...))
payload = aq.run_compose(aq.DB, argparse.Namespace(...))
```

`run_search` 需要完整的搜索 Namespace；`run_query_spec.py` 已封装默认值，建议优先用它。

## 9. 版本与兼容

- `schemaVersion` 1.0.0；字段只增不删，删除走主版本。
- `asset-index.json` 的 `generatedAt` 是构建时间；查询结果记录 `index` 路径，便于复现。
- 新增 facet/字段必须同步更新 `asset-database-schema.json` 和本文件。
- 检索层不写资产、不改 manifest、不下载网络资源。

## 10. 最小示例

```powershell
python tools\asset_query.py search --category laboratory --biome industrial `
  --style polished-stylized --collision valid --max-tris 3000 --top 10 --format json
```

返回 10 条以内的摘要（assetId、名称、三角面、尺寸、标签、路径、质量、碰撞、LOD、槽位、风险数），不返回完整 138 条清单。
