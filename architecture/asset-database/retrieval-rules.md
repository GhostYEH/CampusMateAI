# 检索规则 Retrieval Rules

本文件定义 `asset-index.json` 的确定性检索契约。检索层不调用 LLM：所有筛选、排序、组合都由字段、标签索引和过滤器完成；LLM 只接收压缩后的结果摘要。

## 1. 数据来源与边界

| 项 | 值 |
|---|---|
| 原始清单（只读） | `assets/manifest/asset-manifest-v2.json`，138 条 × 23 字段，SHA256 记录在索引 `sourceManifest.sha256` |
| 资产库 | `assets/approved`，138 个 GLB，9 个目录 |
| 许可汇总 | `assets/licenses/licenses.json`（逐资产解析的补充来源） |
| 索引 | `architecture/asset-database/asset-index.json`，schema `1.0.0` |
| 预览 | `assets/previews/<dir>/<assetId>.png`，138/138 存在 |
| 缩略图 | `assets/thumbnails/<dir>/<assetId>.jpg`，138/138 存在 |
| 规模 | 63,701 三角面；6,470,612 bytes；238 个材质 |
| 许可 | 138/138 `CC0-1.0`，`licenseStatus=cc0-clear` |

索引在原始 23 字段之上追加派生字段，原字段逐字保留。不得用索引反向覆盖 manifest；不得把 `assets/manifest/asset-manifest.json`（旧 54 件清单）当成 138 件来源。

## 2. 十个检索面

| # | 检索面 | 索引字段 | 说明 |
|---:|---|---|---|
| 1 | 资产类别 | `category`（8 值）、`subcategory`、`categories` | `category` 是主类别；`categories` 追加功能空间程序，`category=laboratory` 可命中实验楼、实验台、实验室门 |
| 2 | 语义标签 | `semanticTags`、`assetName`、`semanticRole` | 中英混合标签；自由文本按 token 匹配，不调用嵌入模型 |
| 3 | Biome | `biome`（8 官方值）、`biomes`（多值）、`landscape`（原始子类） | 原始 `compatibleBiome` 混合 biome 与子类，保留不动；官方值另存 `biome` |
| 4 | Grammar | `worldGrammar`（15 种世界语法）、`compatibleGrammar`（原始放置语法） | 两者不可混用：前者是 `world-spec.schema.json` 的世界语法，后者是 exterior/interior 等放置语法 |
| 5 | 建筑类型 | `compatibleBuilding`、`assetType`、`subcategory` | house/library/laboratory/research-center/workshop/tower |
| 6 | 区域类型 | `compatibleRoom`、`compositionSlots` | laboratory/lab-annex/classroom/library-hall/reading-room/workshop-floor/office/control-room/storage-room/corridor/entrance-lobby/exhibition-hall/outdoor-plaza/campus-grounds/landmark-terrace |
| 7 | 模型尺寸 | `dimensions.width/height/depth/maxDim/footprintArea`、`sizeClass` | 单位米；1 unit = 1 m；`maxDim` 用于快速筛选 |
| 8 | 视觉风格 | `visualStyle`、`styleVariant`、`styleTraits` | 全库 `polished-stylized`；变体含 warm-institutional 等 |
| 9 | 性能要求 | `triangleCount`、`performance.*`、`materialCount`、`textureSize` | 支持三角面、材质数、尺寸、tier、LOD、贴图上限 |
| 10 | 质量状态 | `qualityStatus`、`collisionStatus`、`lodStatus`、`animationStatus` | approved 132 / needs-style-review 6；collision proxy-valid 110 / not-required 25 / missing 3；lod none 138 |

## 3. 组合条件语义

- 不同 facet 之间是 **AND**：`category=laboratory` + `biome=industrial` + `collision=valid` 同时满足。
- 同一 facet 的多个值是 **AND**（`program`、`biome`、`grammar`、`building`、`room`、`slot`），用于“既要实验室又要工业风”这类精确约束。
- `--tag` 默认 **any**；`--tag-mode all` 要求全部命中。
- `--exclude` 按 assetId 排除；`--id-prefix` 按前缀限定（如 `eq.`、`char.`）。
- 自由文本 `--q` 参与打分，但不作为硬过滤；如果最高分低于 40，返回空结果，禁止用低分资产冒充匹配。

### 别名归一化

| 输入 | 归一化 |
|---|---|
| `lab` / `physics-lab` | `laboratory` |
| `class` | `classroom` |
| `archive` | `library` |
| `maker` | `workshop` |
| `control` | `control-room` |
| `store` | `storage` |
| `outdoor` | `outdoor-campus` |
| `collision=valid` / `ok` | `embedded` 或 `proxy-valid` |
| `collision=none` | `not-required` |
| `quality=review` | `needs-style-review` |

## 4. 排序规则

自由文本检索的分数由以下部分组成（`asset_query.py:score`）：

| 项 | 分值 |
|---|---:|
| 名称精确/包含 | +40 / +10 |
| 标签精确命中 | +30 / 子串 +12 |
| 名称/角色命中 | +8 / +4 |
| token 覆盖率 | 最多 +10 |
| 内容类资产（家具/设备/交互/装饰） | +8 |
| 子类别命中 | +10 |
| 类别命中 | +6 |
| 该程序组合槽位的直接候选 | +18（required）/ +14（optional） |
| approved | +12；needs-style-review | −18 |
| 低模 | +8；中模 +5；高模 −2；极高 −8 |
| 有效碰撞 | +4 |
| 有 LOD | +3 |

同分时按三角面升序、assetId 升序，优先低成本资产。排序只用于推荐，不改变硬过滤结果。

## 5. 空结果与缺失判定

自由文本查询的最高分 < 40 时返回空数组，`totalMatched=0`。这是为了避免“讲台 → 任务标记”“白板 → 方尖碑”这类假阳性。

组合查询的 `--require` 使用更严格的全 token 命中：查询 token 必须全部出现在 `assetName + semanticRole + semanticTags` 中，才记为 `matched`；否则记为 `missing`，并给出最近邻及分值。最近邻只用于说明“为什么不是它”，不能当作替代品。

## 6. 组合检索

`compose` 不是自由生成，而是从 7 个程序 bundle 中取槽位候选：

| bundle | required | optional |
|---|---:|---:|
| laboratory | 10 | 15 |
| classroom | 9 | 6 |
| library | 8 | 10 |
| workshop | 9 | 8 |
| office | 9 | 7 |
| control-room | 9 | 5 |
| storage | 8 | 4 |

规则：

1. 先按 `--program` 找 bundle；没有 bundle 的程序走自由检索 + 手工槽位，不自动编造。
2. `site.building` 优先同程序子类（`subcategory == program`），避免“实验室选到工坊”。
3. `shell.door` 与 `shell.doorway` 分离：门洞是 `env.arch-01`，门扇是 `env.door-01/02`，禁止把门洞当门扇。
4. 槽位数量由房间面积和周长推导；可选槽位受 `--optional-qty` 上限约束。
5. 室内与室外分开计预算：预制体是外壳，室内是独立场景，不能把两者三角面直接相加当作同屏预算。
6. 原始 draw call 超预算时给出合并建议；合并后按唯一资产估算。
7. 任何 `missing` 都进入 Missing Asset Request 流程，不引用不存在的文件。

## 7. Token 纪律

| 对象 | 规模 | 约 token |
|---|---:|---:|
| 完整索引 | 1,039,348 bytes | 约 30 万 |
| 单课程完整结果 | 15,140 / 12,801 bytes | 约 4–5 千 |
| 单课程紧凑摘要 | 约 2–3 KB | 约 800–1,200 |
| 单个资产摘要 | 约 0.6 KB | 约 200 |

给 World Architect 的默认输入不是完整索引，而是：

1. 课程/场景约束（一段话）；
2. `compose` 结果的槽位表（assetId、数量、三角面、draw call）；
3. `missing` 列表与最近邻；
4. 预算与警告；
5. 需要详细参数时再按 assetId 调 `get`。

禁止把 `asset-index.json` 整份塞进提示词；禁止把 138 条资产清单作为“候选”发送。

## 8. 十类查询示例（真实命令）

```powershell
# 1 类别
python asset_query.py search --category laboratory --top 8

# 2 语义标签
python asset_query.py search --q 实验台 --top 5

# 3 Biome
python asset_query.py search --category nature --biome nature --top 8

# 4 Grammar
python asset_query.py search --grammar laboratory --top 8

# 5 建筑类型
python asset_query.py search --building laboratory --top 8

# 6 区域类型
python asset_query.py search --room laboratory --top 8

# 7 尺寸
python asset_query.py search --category furniture --max-dim 1.2 --min-dim 0.4 --top 8

# 8 视觉风格
python asset_query.py search --style polished-stylized --category equipment --top 8

# 9 性能
python asset_query.py search --category equipment --max-tris 300 --collision valid --top 8

# 10 质量状态
python asset_query.py search --quality review --category character --top 8
```

组合条件：

```powershell
python asset_query.py search --category laboratory --biome industrial `
  --style polished-stylized --collision valid --max-tris 3000 --top 10
```

## 9. 一致性与缓存

- `asset-index.json` 的 `verification.pathCheckedAt` 是最近一次构建时间；路径存在性以该次构建为准。
- 索引不缓存网络结果；所有资产来自本地 `assets/approved`。
- 新增资产后必须重建索引，不得手改 `asset-index.json`；构建脚本会重新计算 138/139 口径、路径、许可、包围盒。
- 检索工具只读索引；写操作（补索引、补 MAR）走独立文件，不修改原始资产或 manifest。

## 10. 失败模式

| 现象 | 处理 |
|---|---|
| 查询返回空 | 先做语义近邻，再做模块组合，再做程序化几何，最后开 MAR |
| 组合槽位为空 | 检查 bundle 是否覆盖该程序；不要用别的程序 bundle 硬凑 |
| 资产尺寸不符 | 不缩放预制体；改用模块化室内或开 MAR |
| 许可不明 | 不下载、不使用；只记录为缺失/待授权 |
| 索引与 manifest 数量不一致 | 以 `verification.manifestCount` 和实际 GLB 计数为准，写审计报告，不静默修正 |
