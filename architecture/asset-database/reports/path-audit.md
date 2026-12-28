# 路径 / 许可 / 来源审计

审计对象：`assets/manifest/asset-manifest-v2.json`（138 条，只读）与 `assets/approved`（138 GLB）。索引构建时逐条解析并验证，原始 manifest 未被修改。

## 1. 总账

| 项 | 结果 |
|---|---:|
| manifest 条数 | 138 |
| GLB 存在 | 138 |
| 预览存在 | 138 |
| 缩略图存在 | 138 |
| 三角面匹配 | 138 |
| 包围盒匹配 | 138 |
| 材质匹配 | 138 |
| 贴图匹配 | 138 |
| 动画匹配 | 138 |
| 许可解析 | 138 |
| 来源 `verified` | 114 |
| 来源 `renamed-path` | 12 |
| 来源 `generated-or-described` | 12 |
| 来源 `missing` | 0 |

## 2. 预览/缩略图目录错位（10 件）

10 件 `education` 资产的 GLB 在 `assets/approved/education/`，但预览/缩略图在 `previews/equipment/`、`thumbnails/equipment/`。索引按实际文件建立 assetId → 真实路径映射，未按“同目录”假设。

| assetId | GLB | 预览 |
|---|---|---|
| eq-lab-terminal | `assets/approved/education/equip.lab-terminal.glb` | `assets/previews/equipment/eq-lab-terminal.png` |
| eq-data-screen | `assets/approved/education/equip.data-screen.glb` | `assets/previews/equipment/eq-data-screen.png` |
| eq-display-wall | `assets/approved/education/equip.display-wall.glb` | `assets/previews/equipment/eq-display-wall.png` |
| eq-sample-tray | `assets/approved/education/equip.sample-tray.glb` | `assets/previews/equipment/eq-sample-tray.png` |
| eq-sample-container | `assets/approved/education/equip.sample-container.glb` | `assets/previews/equipment/eq-sample-container.png` |
| eq-gear | `assets/approved/education/equip.gear.glb` | `assets/previews/equipment/eq-gear.png` |
| eq-conveyor | `assets/approved/education/equip.conveyor.glb` | `assets/previews/equipment/eq-conveyor.png` |
| eq-button-panel | `assets/approved/education/equip.button-panel.glb` | `assets/previews/equipment/eq-button-panel.png` |
| eq-hoist | `assets/approved/education/equip.hoist.glb` | `assets/previews/equipment/eq-hoist.png` |
| eq-machine-window | `assets/approved/education/equip.machine-window.glb` | `assets/previews/equipment/eq-machine-window.png` |

影响：如果下游按 `previews/<GLB目录>/<assetId>.png` 拼路径，10 件会 404。必须读索引的 `previewPath` / `thumbnailPath`，或使用 `previewAbsolutePath`。

## 3. 许可路径失效（54 件）

manifest 的 `license.file` 对第一批 54 件写成 `licenses/kenney/kenney-LICENSE.txt`，该文件不存在。`assets/licenses/licenses.json` 有 54 条逐资产 `licenseFile`，指向真实文件。

解析优先级（`build_asset_index.py`）：

1. manifest `license.file` 存在 → 用它；
2. 否则查 `assets/licenses/licenses.json` 的逐资产 `licenseFile`；
3. 否则用 pack 级 fallback。

结果：54 件 `licenseFileStatus=licenses-json`，84 件 `manifest`，138/138 `licenseFileExists=true`。

### 按许可文件分布

| 许可文件 | 件数 |
|---|---:|
| building-kit-LICENSE.txt | 14 |
| furniture-kit-LICENSE.txt | 14 |
| space-station-kit-LICENSE.txt | 11 |
| factory-kit-LICENSE.txt | 11 |
| polypizza workbench LICENSE.txt | 1 |
| polypizza pedestal LICENSE.txt | 1 |
| mini-shop-LICENSE.txt | 1 |
| nature-kit-LICENSE.txt | 1 |
| **合计** | **54** |

影响：不能按 manifest 的 `license.file` 直接打开；必须用索引 `licensePath`。许可本身仍是 CC0-1.0，138/138 `licenseStatus=cc0-clear`。

## 4. 来源路径重命名（12 件）

12 件 `sourceResolution.status=renamed-path`：

| assetId | manifest 原路径 | 实际解析 |
|---|---|---|
| furn-bookcase-open | furniture-kit/Models/GLB format/bookcaseOpen.glb | furniture-kit/Models/GLTF format/bookcaseOpen.glb |
| furn-bookcase-wide | furniture-kit/Models/GLB format/bookcaseClosedWide.glb | furniture-kit/Models/GLTF format/bookcaseClosedWide.glb |
| furn-bench-cushion | furniture-kit/Models/GLB format/benchCushion.glb | furniture-kit/Models/GLTF format/benchCushion.glb |
| furn-chair-modern | furniture-kit/Models/GLB format/chairModernCushion.glb | furniture-kit/Models/GLTF format/chairModernCushion.glb |
| furn-chair-desk | furniture-kit/Models/GLB format/chairDesk.glb | furniture-kit/Models/GLTF format/chairDesk.glb |
| furn-desk-corner | furniture-kit/Models/GLB format/deskCorner.glb | furniture-kit/Models/GLTF format/deskCorner.glb |
| furn-laptop | furniture-kit/Models/GLB format/laptop.glb | furniture-kit/Models/GLTF format/laptop.glb |
| furn-monitor | furniture-kit/Models/GLB format/computerScreen.glb | furniture-kit/Models/GLTF format/computerScreen.glb |
| furn-fridge | furniture-kit/Models/GLB format/kitchenFridge.glb | furniture-kit/Models/GLTF format/kitchenFridge.glb |
| furn-coat-rack | furniture-kit/Models/GLB format/coatRackStanding.glb | furniture-kit/Models/GLTF format/coatRackStanding.glb |
| furn-books | furniture-kit/Models/GLB format/books.glb | furniture-kit/Models/GLTF format/books.glb |
| **furn-bench** | furniture-kit/Models/GLB format/bench.glb | **graveyard-kit**/Models/GLB format/bench.glb |

前 11 件是目录名 `GLB format` → 实际 `GLTF format`，basename 相同，可解释。

`furn-bench` 是**跨包同名命中**：manifest 指向 furniture-kit，但该包没有 bench.glb；按 basename 搜索在 graveyard-kit 找到同名文件。文件存在，但来源语义不确定，需人工复核。它不应被当作“已验证同源”。建议后续在 `asset_meta.py` 给它加 `risk: ambiguous-cross-pack-source`，或补一份家具-kit 的 bench 资产。

## 5. 预制体贴图重复项（6 件）

6 个预制体的 manifest `textureResolution` 把 `[512,512]` 重复列了两次：

- `arch.house-01`
- `arch.library-01`
- `arch.laboratory-01`
- `arch.research-center-01`
- `arch.workshop-01`
- `arch.tower-01`

GLB 实际唯一贴图为 `[512,512]` + `[768,192]`；内容一致，只是清单重复。索引记 `verification.textureResolutionDuplicatesInManifest=true`，不算失败，`issues` 为空。

影响：不要按 manifest 的贴图数组长度算材质/贴图数量；用 `fileFacts.textureSizes` 或 `performance.textureMax`。

## 6. 包围盒假差异（2 件）

用 trimesh 校验时：

- `eq.computer-terminal-01`
- `eq.control-console-01`

出现 bbox 差异。原因是 trimesh 未正确应用节点旋转/矩阵。按 GLB 节点矩阵手工重算后，manifest 包围盒正确；最终自研解析器 138/138 `bboxMatch=true`，`verifiedBoundingBox.manifestDelta` 为 0 或容差内。

影响：不要把 trimesh 的 bbox 直接当权威；以索引 `fileFacts.bboxSize` / `verifiedBoundingBox` 为准。

## 7. 旧报告陷阱

| 文件 | 实际内容 | 不能用来 |
|---|---|---|
| `assets/manifest/glb-report.json` | 旧 54 件批次 | 解释 139 测试 |
| `assets/manifest/asset-manifest.json` | 旧 54 件清单 | 统计 138 件库 |
| `assets/reports/03-质量检查报告.md` | “139（含 1 个临时测试文件）” | 证明交付 139 |
| `assets/README.md:81` | “139/139 成功” | 证明资产总数 139 |

## 8. 复核方法

```powershell
python G:\组件测试\architecture\asset-database\build\build_asset_index.py
```

输出 `verification`：

- `glbFound/previewFound/thumbFound` 应均为 138；
- `triangleMatch/bboxMatch/materialMatch/textureMatch/animationMatch/licenseResolved` 应均为 138；
- `sourceVerified=114`、`sourceRenamed=12`、`sourceGenerated=12`、`sourceMissing=0`；
- `issues` 应为空；
- `notes` 应有 6 条预制体重复贴图说明。

## 9. 结论

- 路径层面：138/138 可解析、可打开；10 件预览目录错位已通过映射解决。
- 许可层面：138/138 CC0-1.0；54 件 manifest 许可路径失效已通过 `licenses.json` 解决。
- 来源层面：114 verified；11 件 GLB→GLTF 目录名差异；1 件 `furn-bench` 跨包同名，需人工复核；12 件是描述而非路径（6 预制体 + 6 角色）。
- 数据质量：6 件预制体 manifest 重复贴图项不影响内容；2 件 bbox 假差异已由自研解析器排除。
