# Asset Database & Intelligent Retrieval

面向 Godot 4.7.2 / GDScript / Compatibility Renderer / Web 的 3D 资产数据库与确定性检索层。美术方向：Polished Stylized Isometric 2.5D。

**状态：PASS。** 138/138 资产完成真实索引；7 个程序 bundle；6 份规则文档；2 个真实课程查询示例；2 份缺失资产请求；139 vs 138 审计完成。

## 快速事实

| 项 | 值 |
|---|---|
| 交付资产 | 138 件 GLB |
| 三角面 | 63,701 |
| 文件大小 | 6,470,612 bytes（约 6.17 MiB） |
| 材质 | 238 |
| 贴图内存（未压缩 RGBA） | 94,592 KB |
| 分类 | architecture 6 / characters 6 / decoration 9 / education 10 / environment 17 / equipment 10 / furniture 23 / interactive 12 / nature 45 |
| 质量 | approved 132 / needs-style-review 6 |
| 碰撞 | proxy-valid 110 / not-required 25 / missing 3 |
| LOD | none 138（全库无 LOD，性能缺口） |
| 动画 | static 132 / animated 6 |
| 许可 | CC0-1.0 138/138 |
| 原始清单 | `assets/manifest/asset-manifest-v2.json`（只读，138 条 × 23 字段） |
| 索引 | `asset-index.json`（约 1 MB，schema 1.0.0） |

## 目录

```
architecture/asset-database/
├─ asset-database-schema.json       # JSON Schema 2020-12；资产记录全部必填字段
├─ asset-index.json                 # 138 条真实索引（约 1 MB）
├─ README.md                        # 本文件
├─ retrieval-rules.md               # 10 个检索面、组合条件、排序、空结果、token 纪律
├─ asset-compatibility.md           # 尺寸/风格/biome/grammar/碰撞/性能兼容
├─ asset-composition-rules.md       # 7 个程序 bundle、槽位、数量、净空、配方
├─ missing-asset-policy.md          # 四步升级、MAR 契约、许可政策、查重
├─ retrieval-api.md                 # CLI / spec / result / 集成 / 错误码
├─ performance-budget.md            # 场景/资产/纹理/draw call/LOD 预算
├─ build/
│  ├─ asset_meta.py                 # 138 条 curated metadata（分类/标签/槽位/风险）
│  ├─ build_asset_index.py          # 解析 GLB + manifest + 许可 + 路径，生成索引
│  └─ validate_asset_database.py    # 最终自检（只读）
├─ tools/
│  ├─ asset_query.py                # search/get/facets/compose CLI
│  └─ run_query_spec.py             # 读取 queries/*.json，输出紧凑结果
├─ queries/
│  ├─ physics-lab-mechanics.json
│  ├─ physics-lab-mechanics-example.md
│  ├─ matrix-rank-equation-clinic.json
│  ├─ matrix-rank-equation-clinic-example.md
│  └─ results/
│     ├─ physics-lab-mechanics.result.json
│     └─ matrix-rank-equation-clinic.result.json
├─ missing-asset-requests/
│  ├─ physics-lab-mechanics.json
│  └─ matrix-rank-equation-clinic.json
└─ reports/
   ├─ 00-count-audit.md             # 139 vs 138
   ├─ 01-index-verification.md      # 最终自检报告
   ├─ 02-missing-assets.md          # 旧 26 条请求分类 + 新 MAR 汇总
   └─ path-audit.md                 # 预览/许可/来源/贴图/bbox 审计
```

## 数据血缘

```
assets/manifest/asset-manifest-v2.json  (只读，138 条)
        │
        ├─ build/asset_meta.py         (curated 分类/标签/槽位/风险)
        │
        ├─ build/build_asset_index.py  (GLB 解析 + 路径/许可/来源解析)
        ▼
architecture/asset-database/asset-index.json
        │
        ├─ tools/asset_query.py         (search / get / facets / compose)
        ├─ tools/run_query_spec.py      (课程 spec → result JSON)
        └─ 6 份规则文档 + README
```

原始 23 字段逐字保留；派生字段只追加。原始 `notes` 保留，人工整理的用途/摆放说明放在 `curatedNotes`。索引不覆盖 manifest，不修改 `assets/approved`，不修改 `godot-client`。

## 路径与重建

项目根目录下的 `assets/approved/` 保存 138 个模型，`assets/incoming/` 只保留这些模型使用的源文件和角色动作、贴图。`assets/tools/` 提供模型制作脚本，运行课堂时无需执行。缩略图、预览和许可分别由索引中的 `thumbnailPath`、`previewPath`、`licensePath` 指定。所有这些路径和 `filePath` 都相对于仓库根目录，移动项目无需重新建立索引。

在仓库根目录运行以下命令，检查资源和课程引用。Python 校验器只使用标准库。重建索引需要安装 NumPy。仅在修改源模型时才需要额外安装 trimesh、Pillow、pygltflib。

```powershell
python -B architecture/asset-database/build/validate_asset_database.py
node --test architecture/ai-learning-loop/asset/tests/*.test.mjs
```

如果 Godot 模型目录缺少文件，在项目根运行 `node architecture/world-templates/tools/export-runtime-manifest.mjs`。该操作会同步运行时清单，补齐缺失模型，遇到内容不一致的已有模型时会停止。

## 构建

```powershell
cd architecture\asset-database
python build\build_asset_index.py
```

输出 `asset-index.json`，并打印：

```
wrote ...\asset-index.json (约 1 MB)
{
 "manifestCount": 138,
 "uniqueAssetIds": 138,
 "uniqueFilePaths": 138,
 "glbFound": 138,
 "previewFound": 138,
 "thumbFound": 138,
 "triangleMatch": 138,
 "bboxMatch": 138,
 "materialMatch": 138,
 "textureMatch": 138,
 "animationMatch": 138,
 "licenseResolved": 138,
 "sourceVerified": 114,
 "sourceRenamed": 12,
 "sourceMissing": 0,
 "sourceGenerated": 12
}
```

构建会重新解析 GLB（trimesh/自研解析器），约数十秒。不要在构建过程中改 `assets/approved`。

## 自检

```powershell
python build\validate_asset_database.py
```

期望最后一行：`PASS: all checks passed`。详见 `reports/01-index-verification.md`。

## 查询

```powershell
# facet 计数
python tools\asset_query.py facets --facet byCategory

# 自由检索
python tools\asset_query.py search --q 实验台 --top 5

# 组合实验室
python tools\asset_query.py compose --program laboratory --room 10x10 `
  --course "大学物理 · 力学实验" --require "力学实验设备" --max-tris 60000

# 课程 spec
python tools\run_query_spec.py queries\physics-lab-mechanics.json `
  --out queries\results\physics-lab-mechanics.result.json

# 单资产详情
python tools\asset_query.py get arch.laboratory-01
```

检索层不调用 LLM；LLM 只接收槽位表、缺失项、预算和警告。

## 关键设计决定

1. **原始字段保留，派生字段并行**：`compatibleBiome`/`compatibleGrammar` 原样保留；新增 `biome`/`biomes`/`worldGrammar`/`categories` 供检索。避免把“放置语法”和“世界语法”混用。
2. **`categories` 是功能空间程序**：`category=laboratory` 可命中实验楼、实验台、实验室门；`category` 仍是 8 个主类别。
3. **组合优先于自由生成**：7 个程序 bundle 定义 required/optional 槽位；`compose` 只从真实候选选，不编造 assetId。
4. **室内外分离**：预制体是外壳，室内是独立场景；预算分开，禁止把外壳缩放塞进大房间。
5. **缺失四步升级**：语义近邻 → 模块组合 → 程序化几何 → MAR；不用低分资产冒充，不下载许可不明模型。
6. **Token 纪律**：完整索引约 30 万 tokens，不进提示词；课程结果 JSON 约 4k tokens；World Architect 摘要约 1–1.5k tokens。

## 两个真实课程示例

| 课程 | 查询 | 结果 | 缺失 |
|---|---|---|---|
| 大学物理 · 力学实验 | `queries/physics-lab-mechanics.json` | 25 槽位；室内 8,732 tris / 133 draw calls（合并后 48）；27,200 KB | 力学设备、教师讲台、黑板/白板 |
| 大学线性代数 · 矩阵的秩 | `queries/matrix-rank-equation-clinic.json` | 25 槽位；室内 15,664 tris / 383 draw calls（合并后 48）；27,200 KB | 矩阵演示台、主元墙、全息矩阵面板、增广诊断台、棱镜、屋顶、标牌 |

示例 Markdown 含完整槽位表、预算、设计判断、替代方案和复现命令。

## 已知问题（不掩盖）

| 问题 | 影响 | 处理 |
|---|---|---|
| 139 vs 138 | QA 输入数 vs 交付数 | `reports/00-count-audit.md`；索引按 138 |
| 10 件 education 预览在 equipment 目录 | 按目录拼路径会 404 | 读索引 `previewPath` |
| 54 件 manifest 许可路径失效 | 直接打开 manifest 许可会失败 | 读索引 `licensePath`（licenses.json 解析） |
| 12 件 source 路径重命名 | 其中 `furn-bench` 跨包同名 | `reports/path-audit.md`；需人工复核 |
| 6 件预制体 manifest 重复贴图项 | 贴图数组长度不可靠 | 用 `fileFacts.textureSizes` |
| 2 件 trimesh bbox 假差异 | 误判包围盒 | 用 `verifiedBoundingBox` / 自研解析器 |
| 全库无 LOD | Web 性能风险 | `performance-budget.md` 列 LOD1 目标 |
| 3 件交互门无碰撞 | 玩家穿模 | 运行时补 `StaticBody3D` 或修资产 |
| 6 件角色 needs-style-review | 风格/近景/教学动作不足 | 不冒充 approved；同屏 ≤3 |

## 边界

- **不修改** `assets/manifest/asset-manifest-v2.json`。
- **不修改** `godot-client`。
- **不删除** 现有资产。
- **不重新下载** 已存在模型。
- **不覆盖** 原始 manifest；索引是独立文件。
- 新资产入库后重建索引；不要手改 `asset-index.json`。
- 所有路径必须真实存在；MAR 只描述需求，不引用不存在文件。

## 版本

- Asset DB schema：1.0.0
- Godot：4.7.2 stable，Compatibility，Web
- 构建时间：2026-12-06
- 索引大小：约 1 MB
- 自检：PASS（见 `reports/01-index-verification.md`）
