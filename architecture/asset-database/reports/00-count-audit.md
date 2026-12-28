# 139 vs 138 数量审计

## 结论

**交付资产是 138 件；139 是 QA 导入测试的输入文件数，不是交付数量。** 139 = 138 件交付 GLB + 1 个临时测试文件；临时文件的身份（文件名/哈希）已不可复核，当前 `assets/approved` 中也没有残留。索引以 138 为准，未把 139 写成资产总数。

## 证据

| 证据 | 数值 | 来源 |
|---|---:|---|
| `assets/approved` 实际 GLB 计数 | 138 | 递归扫描，见下表 |
| `asset-manifest-v2.json` 记录数 | 138 | JSON 数组长度 |
| 预览 PNG | 138 | `assets/previews` 递归计数 |
| 缩略图 JPG | 138 | `assets/thumbnails` 递归计数 |
| 唯一 assetId | 138 | 索引 `verification.uniqueAssetIds` |
| 唯一 filePath | 138 | 索引 `verification.uniqueFilePaths` |
| QA 待导入 GLB | 139（含 1 个临时测试文件） | `assets/reports/03-质量检查报告.md:13` |
| QA 导入失败 | 0 | 同上 |
| QA 外部纹理 | 0 | 同上 |
| README 导入声明 | 139/139 成功 | `assets/README.md:81` |
| 旧 `glb-report.json` | 54 条 | 旧 54 件批次报告，不是 139 测试报告 |

### 实际 GLB 分布

| 目录 | GLB 数 |
|---|---:|
| architecture | 6 |
| characters | 6 |
| decoration | 9 |
| education | 10 |
| environment | 17 |
| equipment | 10 |
| furniture | 23 |
| interactive | 12 |
| nature | 45 |
| **合计** | **138** |

### 临时文件排查

- 在 `assets/approved` 递归搜索文件名含 `test` / `temp` / `fixture` / `dummy` 的文件：0 个。
- QA 报告只记录了“139（含 1 个临时测试文件）”，没有记录该文件的名字、路径或哈希；因此无法复核它是哪一个文件。
- 结论只能写到“类别已定位”，不能写“已找到具体临时文件”。

## 为什么不能假设 139 = 138

1. 如果 139 是交付数，`approved` 应有 139 个 GLB；实际只有 138。
2. 如果 139 是 manifest 数，`asset-manifest-v2.json` 应有 139 条；实际 138。
3. QA 报告明确括号“含 1 个临时测试文件”，说明输入集包含非交付文件。
4. `glb-report.json` 是 54 条旧批次，不能拿来解释 139。
5. 139 与 138 的差值 1 与“1 个临时测试文件”一致，但这只是口径解释，不是对临时文件身份的证明。

## 对索引的影响

- `sourceManifest.assetCount = 138`。
- `verification.manifestCount = 138`。
- 所有统计（63,701 tris、6,470,612 bytes、238 materials、94,592 KB texture）均按 138 计算。
- `reports/` 与 README 必须引用“139 = QA 输入数”这一口径，不得写“139 件资产”。
- 若未来找到 QA harness 的原始输入清单，可补充临时文件的文件名/哈希；在此之前保持“身份不可复核”的表述。

## 复核命令

```powershell
# 实际 GLB 数
(Get-ChildItem -LiteralPath "G:\组件测试\assets\approved" -Recurse -File -Filter *.glb).Count

# manifest 条数
python -c "import json;print(len(json.load(open(r'G:\组件测试\assets\manifest\asset-manifest-v2.json',encoding='utf-8'))))"

# 预览/缩略图
(Get-ChildItem -LiteralPath "G:\组件测试\assets\previews" -Recurse -File -Filter *.png).Count
(Get-ChildItem -LiteralPath "G:\组件测试\assets\thumbnails" -Recurse -File -Filter *.jpg).Count
```

## 结论边界

- 已证实：交付 138；manifest 138；预览 138；缩略图 138；无临时 GLB 残留；QA 输入 139 含 1 个临时文件。
- 未证实：临时文件的具体身份、内容、是否曾进入 `approved`、是否被删除。
- 不得写：“139 件资产全部交付”“139 = 138”“临时文件就是 XXX”。
