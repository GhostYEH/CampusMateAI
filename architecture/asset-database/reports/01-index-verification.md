# 最终自检报告 Index Verification

## 结论

**PASS**：138/138 资产、路径、三角面、包围盒、材质、贴图、动画、许可全部通过；7 个组合 bundle、6 份文档、2 个课程查询、2 份 MAR 均存在且可解析。

执行命令：

```powershell
python G:\组件测试\architecture\asset-database\build\validate_asset_database.py
```

实际输出：

```
index: G:\组件测试\architecture\asset-database\asset-index.json (1039348 bytes)
assets: 138; triangles: 63701; bytes: 6470612
verification: 138/138/138 glb/preview/thumb; issues=[]
bundles: 7; docs: 6; queries: 2; MARs: 2

PASS: all checks passed
```

## 检查项

| 检查 | 结果 |
|---|---|
| `asset-index.json` JSON 可解析 | 通过 |
| `asset-database-schema.json` JSON 可解析 | 通过 |
| `asset-manifest-v2.json` JSON 可解析 | 通过 |
| 索引顶层 10 个必填键 | 通过 |
| schema 顶层键 / `$defs.assetRecord` | 通过 |
| 资产数 = 138 | 通过 |
| manifest 资产数 = 138 | 通过 |
| assetId 无重复 | 通过 |
| 索引 assetId 集合 = manifest assetId 集合 | 通过 |
| `sourceManifest.sha256` = 实际 manifest SHA256 | 通过 |
| 原始 23 字段逐字一致（138×23） | 通过 |
| 每条资产含 `curatedNotes`（与原始 `notes` 分开） | 通过 |
| 每条资产含 schema 必填字段 | 通过 |
| 138 个 GLB 存在 | 通过 |
| 138 张预览存在 | 通过 |
| 138 张缩略图存在 | 通过 |
| 138 个许可文件存在 | 通过 |
| `absolutePath` / `previewAbsolutePath` 存在 | 通过 |
| 总三角面 = 63,701 | 通过 |
| 总字节 = 6,470,612 | 通过 |
| 总材质 = 238 | 通过 |
| byCategory = 6/6/9/20/23/12/45/17 | 通过 |
| byQuality = 132 approved / 6 needs-style-review | 通过 |
| byCollision = 110 proxy / 25 not-required / 3 missing | 通过 |
| byAnimation = 132 static / 6 animated | 通过 |
| 9 项 verification 计数 = 138 | 通过 |
| `sourceVerified=114` / `renamed=12` / `generated=12` / `missing=0` | 通过 |
| `verification.issues=[]` | 通过 |
| `verification.notes` 6 条预制体重复贴图 | 通过 |
| 7 个 bundle 的 required 槽位都有候选 | 通过 |
| schema 必填含 previewPath/thumbnailPath/licensePath 等 | 通过 |
| 6 份 Markdown 文档存在 | 通过 |
| 2 个查询 spec / 2 个 result 可解析 | 通过 |
| 组合结果槽位 assetId 均在索引 | 通过 |
| 组合槽位 trisTotal/drawCalls 与索引一致 | 通过 |
| 室内/室外预算合计与槽位一致（8,732/9,522；15,664/9,522） | 通过 |
| 2 个 MAR 可解析、requestId 无重复 | 通过 |
| MAR `nearestExisting` 均在索引 | 通过 |

## 未覆盖 / 已知限制

1. **没有安装 `jsonschema` 包**：本机 Python 无该模块，未做完整 JSON Schema 引擎校验；用 `validate_asset_database.py` 手工检查必填字段、集合和路径。schema 本身可解析，字段定义为 JSON Schema 2020-12。
2. **LOD 0/138**：全库无 LOD，性能报告已把 LOD1 列为硬缺口；索引如实记录 `lodStatus=none`，没有伪造。
3. **3 件交互门无碰撞**：`int-door-arch`、`int-door-square`、`int-door-sliding`；索引 `collisionStatus=missing`，未静默补 `proxy-valid`。
4. **6 件角色 needs-style-review**：未冒充 approved；`qualityStatus` 与风险已记录。
5. **10 件预览目录错位**：索引按真实文件映射，未按目录假设；详见 `reports/path-audit.md`。
6. **54 件许可路径 fallback**：manifest 指向不存在的 `licenses/kenney/kenney-LICENSE.txt`，索引通过 `licenses.json` 解析；138/138 CC0-1.0。
7. **`furn-bench` 跨包同名**：manifest 指向 furniture-kit，实际解析到 graveyard-kit 的 bench；路径存在但来源语义需人工复核。
8. **139 vs 138**：139 是 QA 输入数（含 1 个临时测试文件），交付 138；详见 `reports/00-count-audit.md`。
9. **组合预算是估算**：draw call 由 GLB primitive/mesh 数推算，未在 Godot 运行时实测；需按 `performance-budget.md` 在 Web 导出后采样。

## 复现

```powershell
cd G:\组件测试\architecture\asset-database
python build\build_asset_index.py
python build\validate_asset_database.py
python tools\run_query_spec.py queries\physics-lab-mechanics.json `
  --out queries\results\physics-lab-mechanics.result.json
python tools\run_query_spec.py queries\matrix-rank-equation-clinic.json `
  --out queries\results\matrix-rank-equation-clinic.result.json
```

注意：`build_asset_index.py` 会覆盖 `asset-index.json`；它不会修改 `assets/manifest/asset-manifest-v2.json`、`assets/approved` 或 `godot-client`。
