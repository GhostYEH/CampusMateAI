# 缺失资产报告 Missing Assets Report

生成日期：2026-12-06。范围：138 件库 + 两个真实课程（大学物理·力学实验、大学线性代数·矩阵的秩）。

## 1. 结论

| 项 | 数量 |
|---|---:|
| 138 件库总资产 | 138 |
| 物理课程缺失（新 MAR） | 3 |
| 矩阵课程缺失（新 MAR） | 6 个请求，覆盖 7 个旧 requestId |
| 矩阵旧 `MissingAssets.json` 请求 | 26 |
| 旧请求已被 138 件库满足 | 6（草地/路径/水/树/岩石/断崖） |
| 旧请求部分满足 | 5（5 个命名 NPC 的通用原型） |
| 旧请求仍缺 | 15（矩阵设备×4、屋顶×2、标牌、天空盒、音频×3、VFX×2、UI、无人机） |

新 MAR 只覆盖课程当前必需项；天空盒、音频、VFX、UI 主题、无人机、命名 NPC 专属造型仍待后续排期。

## 2. 物理 · 力学实验

文件：`missing-asset-requests/physics-lab-mechanics.json`。

| requestId | 资产 | 优先级 | 阻塞 | 替代 |
|---|---|---|---|---|
| MAR-PHYS-MECH-001 | 力学轨道与滑轮组 | P0 | 是 | 灰盒 BoxMesh 轨道 + CylinderMesh 滑轮 |
| MAR-PHYS-FURN-002 | 教师讲台（实验室版） | P1 | 否 | `furn.desk-01` 降级 |
| MAR-PHYS-DISPLAY-003 | 黑板/白板（壁挂） | P1 | 否 | `eq.display-screen-01` 或 QuadMesh + Label3D |

最近邻与判定：

- 力学设备：`eq.lab-equipment-01` 110 分（命中“实验设备”，但功能是扫描门）；`furn.workbench-01` 96 分（台面，不是器材）。
- 教师讲台：`furn.desk-01` / `eq.control-console-01` 均 32 分，低于 40 阈值，检索返回空。
- 黑板/白板：`eq.display-screen-01` / `eq-display-wall` 均 32 分，检索返回空。

## 3. 矩阵 · 矩阵的秩

文件：`missing-asset-requests/matrix-rank-equation-clinic.json`。

| requestId | 资产 | 优先级 | 阻塞 | 旧血缘 |
|---|---|---|---|---|
| MAR-MATRIX-PROP-001 | 矩阵整备台（3×4 全息矩阵面板） | P0 | 是 | edu.matrix-console-01 |
| MAR-MATRIX-PROP-002 | 增广矩阵诊断台（[A\|b] 分栏） | P0 | 是 | edu.augmented-console-01 |
| MAR-MATRIX-PROP-003 | 可逆性棱镜（3 层光路） | P1 | 否 | edu.invertibility-prism-01 |
| MAR-MATRIX-DISPLAY-004 | 主元墙（三联同步面板） | P1 | 否 | edu.pivot-wall-01 |
| MAR-MATRIX-ENV-005 | 模块化平屋顶 + 玻璃采光顶 | P1 | 否 | env.roof-flat-01 / env.roof-glass-01 |
| MAR-MATRIX-DISPLAY-006 | 铜框象牙标牌（0.8/1.6 m） | P2 | 否 | env.signage-01 |

最近邻：

- 全息投影：`int.holographic-projector-01`（100 分，140 tris）可作底座，不能显示 3×4 矩阵。
- 显示屏：`eq.display-screen-01`（120 分，162 tris）单屏，不能三联同步。
- 控制台：`eq.control-console-01`（120 分，176 tris）可作操作面，无矩阵语义。
- 展示台：`furn.display-case-01`（99.5 分，240 tris）是展柜，不是矩阵演示台。

## 4. 旧 26 条请求逐项分类

| 旧 requestId | 类型 | 状态 | 说明 |
|---|---|---|---|
| char.npc-guide-01 | character | partial | 6 个通用角色可占位，阿岚专属造型未满足 |
| char.npc-curator-01 | character | partial | 教师/研究员可占位，馆长澄专属造型未满足 |
| char.npc-archivist-01 | character | partial | 研究员可占位，档案员尺专属造型未满足 |
| char.npc-doctor-01 | character | partial | 科学家可占位，诊断师衡专属造型未满足 |
| char.npc-engineer-01 | character | partial | 通用 NPC 可占位，工程师弦专属造型未满足 |
| char.drone-companion-01 | character | open | 全库无无人机 |
| edu.matrix-console-01 | educational-prop | new MAR | MAR-MATRIX-PROP-001 |
| edu.augmented-console-01 | educational-prop | new MAR | MAR-MATRIX-PROP-002 |
| edu.invertibility-prism-01 | educational-prop | new MAR | MAR-MATRIX-PROP-003 |
| edu.pivot-wall-01 | educational-prop | new MAR | MAR-MATRIX-DISPLAY-004 |
| env.roof-flat-01 | environment | new MAR | MAR-MATRIX-ENV-005 |
| env.roof-glass-01 | environment | new MAR | MAR-MATRIX-ENV-005 |
| env.terrain-grass-01 | environment | fulfilled | `nat.grass` 等 |
| env.terrain-path-01 | environment | fulfilled | `nat.path-*` |
| env.water-01 | environment | fulfilled | `nat.water-*` |
| env.tree-01 | environment | fulfilled | `nat.tree-*` |
| env.rock-01 | environment | fulfilled | `nat.rock-*` |
| env.cliff-01 | environment | fulfilled | `nat.cliff-*` |
| env.signage-01 | environment | new MAR | MAR-MATRIX-DISPLAY-006 |
| env.skybox-gradient-01 | environment | open | 全库无天空盒；可先用程序化渐变 |
| audio.ambience-basin-01 | audio | open | 全库无音频 |
| audio.ui-confirm-01 | audio | open | 同上 |
| audio.footstep-stone-01 | audio | open | 同上 |
| vfx.hologram-matrix-01 | vfx | open | 全库无 VFX |
| vfx.rank-core-01 | vfx | open | 同上 |
| ui.matrix-board-theme-01 | ui | open | 全库无 UI 主题 |

## 5. 判定说明

- **fulfilled**：新库有同功能、同尺度、可用的真实 assetId；例如 `nat.grass`、`nat.path-straight`、`nat.water-*`、`nat.tree-*`、`nat.rock-*`、`nat.cliff-*`。
- **partial**：有通用原型，但没有旧请求的命名身份/专属服装/专属动作；可用于灰盒或临时场景，不能当最终角色交付。
- **new MAR**：已写入 `missing-asset-requests/`，有尺寸、预算、验收标准。
- **open**：仍缺，但本轮未开 MAR（天空盒、音频、VFX、UI、无人机、5 个命名 NPC 专属造型）。

## 6. 不重复请求

以下旧请求已被 138 件库满足，不再开 MAR：

- `env.terrain-grass-01` → `nat.grass` / `nat.grass-clump` 等
- `env.terrain-path-01` → `nat.path-straight` / `nat.path-corner` 等
- `env.water-01` → `nat.water-*`
- `env.tree-01` → `nat.tree-pine` / `nat.tree-oak` 等
- `env.rock-01` → `nat.rock-*`
- `env.cliff-01` → `nat.cliff-*`

## 7. 后续

1. P0：物理力学轨道、矩阵整备台、增广诊断台。
2. P1：教师讲台、白板、可逆性棱镜、主元墙、屋顶/玻璃顶。
3. P2：标牌、天空盒、音频、VFX、UI 主题。
4. 命名 NPC 专属造型：先确认课程是否需要 5 个可识别角色；若需要，按角色 MAR 逐个开，不用通用 NPC 冒充。
5. 资产交付后重建索引，更新 MAR 状态，替换课程配方，重跑两个查询示例。
