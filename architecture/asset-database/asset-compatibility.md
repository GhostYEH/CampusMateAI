# 资产兼容性规则 Asset Compatibility

本文件回答“哪些资产可以放在一起，哪些不能”。兼容性不是风格偏好，而是尺寸、原点、碰撞、空间用途、性能、许可五类硬约束的合集。

## 1. 全库统一约定

| 项 | 约定 | 验证 |
|---|---|---|
| 单位 | 1 unit = 1 m | 138/138 `scale.factor=1.0` |
| 上方向 | +Y | `conventions.up` |
| 正方向 | +Z | `conventions.forward` |
| 原点 | 底部中心 | `pivot.origin=bottom-center`，`pivot.y=0` |
| 格式 | GLB，纹理内嵌 | 138/138，`externalImageRefs=0` |
| 运行时缩放 | 1.0 | `runtimeScale=1.0`，`scaleFactorApplied=1.0` |
| 许可 | CC0-1.0 | 138/138 `cc0-clear` |
| 最大贴图 | 1024 | 6 个角色 1024²；6 个预制体 768；59 个 512；67 个无贴图 |
| 碰撞 | 代理碰撞为主 | proxy-valid 110 / not-required 25 / missing 3 |
| LOD | 全库无 LOD | `lodStatus=none` 138/138 |

任何“把模型放大 2 倍”“把角色当碰撞体”“把预制体直接当室内”的做法都违反本约定。

## 2. 尺寸兼容

### 2.1 模块网格

建筑模块按 2 m 网格设计：

| 资产 | 尺寸（m） | 用途 |
|---|---|---|
| `env.floor-tile-01` | 2 × 0.1 × 2 | 标准地砖 |
| `env.floor-tile-02` | 1 × 0.1 × 2 | 半宽/边缘 |
| `env.floor-tile-03` | 1 × 0.1 × 1 | 小补块 |
| `env.wall-01` | 2 × 2.4 × 0.1 | 标准墙 |
| `env.wall-corner-01` | 2 × 2.4 × 2 | 转角 |
| `env.wall-low-01` | 2 × 1.2 × 0.1 | 半高墙 |
| `env.window-01` | 4 × 2.4 × 0.1 | 宽窗墙 |
| `env.window-02` | 2 × 2.4 × 0.1 | 标准窗 |
| `env.arch-01` | 2 × 2.4 × 0.2 | 门洞，不含门扇 |
| `env.door-01/02` | 约 1 × 2.2 × 0.2 | 门扇 |

房间尺寸必须是 2 m 的整数倍，否则边缘会出现半格缝；用 `floor-tile-02/03` 补边，禁止拉伸 `floor-tile-01`。

### 2.2 建筑预制体

| 资产 | 占地（m） | 高度（m） | 层数 | 三角面 | 兼容结论 |
|---|---|---:|---:|---:|---|
| `arch.house-01` | 6.1 × 6.522 | 3.66 | 1 | 2,902 | 小型独立屋；可容纳 6×6 m 室内 |
| `arch.workshop-01` | 12.0 × 6.522 | 3.66 | 1 | 1,698 | 长条工坊；适合 12×6 m |
| `arch.laboratory-01` | 10.1 × 10.523 | 6.06 | 2 | 9,522 | 实验楼外壳；室内约 106 m²，不能容纳 24×18 m |
| `arch.library-01` | 14.1 × 10.523 | 6.06 | 2 | 5,406 | 图书馆外壳；室内约 148 m² |
| `arch.research-center-01` | 14.1 × 10.523 | 8.4 | 3 | 7,314 | 研究中心外壳；屋顶观测台 |
| `arch.tower-01` | 6.1 × 6.522 | 8.46 | 3 | 8,094 | 地标塔；塔顶无塔冠 |

关键结论：**预制体是外壳，不是室内**。`arch.laboratory-01` 的 10.1×10.5 m 外壳无法容纳矩阵课程的 24×18 m 诊断室；矩阵课程必须用 `env.*` 模块搭室内，预制体只作为室外立面/地标。禁止把预制体缩放 2.4 倍来“塞进”大房间。

### 2.3 家具与设备

| 资产 | 尺寸（m） | 关键用途 | 注意 |
|---|---|---|---|
| `furn.workbench-01` | 1.213 × 1.072 × 1.129 | 站立实验台 | 台面高 1.07 m，适合站立操作 |
| `eq.lab-equipment-02` | 1.366 × 0.44 × 0.816 | 低矮分析台 | 高仅 0.44 m，不能当站立实验台 |
| `eq.lab-equipment-01` | 1.774 × 1.27 × 0.484 | 扫描门 | 需要前后净空 |
| `eq.control-console-01` | 1.024 × 0.6 × 1.116 | 控制台 | 需面向房间中心 |
| `eq.computer-terminal-01` | 0.571 × 0.661 × 0.554 | 桌面终端 | 需放在台面/桌上 |
| `furn.stool-01` | 0.292 × 0.769 × 0.281 | 高脚凳 | 与 1.07 m 台面匹配 |
| `deco.ceiling-lamp-01` | 0.312 × 0.598 × 0.312 | 吊灯 | 安装高度按 4 m 层高 |

## 3. 风格兼容

全库 `visualStyle=polished-stylized`，但风格不是“全部相同”：

| 维度 | 兼容做法 | 不兼容做法 |
|---|---|---|
| 轮廓 | 圆角、低模、2.5D 等距 | 高写实、硬边 PBR |
| 配色 | 象牙/青绿/金色为基准；暖机构色可局部 | 高饱和霓虹、纯黑金属 |
| 贴图 | 512/768/1024 平面色块 | 4K 写实扫描、法线细节堆叠 |
| 比例 | 1:1 米制；角色 chunky 约 1:3.5 头身 | 写实 1:7 角色混入 |
| 透明 | 玻璃幕墙可用，但控制层数 | 多层透明叠加、折射 |

6 个角色全部 `needs-style-review`：Kenney Protagonists 头身比约 1:3.5，偏 chunky；1024² 平面皮肤近景显平；无面部绑定/口型；10 段动画偏战斗（idle/walk/run/jump/attack/kick/punch/shoot/crouch/death），缺教学动作。它们可以与低模场景共存，但不能作为“写实教师”使用；近景对话需要额外的面部/口型方案或接受风格化表演。

## 4. Biome / Grammar 兼容

### 4.1 官方 Biome（8 值）

`urban`、`industrial`、`nature`、`space`、`abstract`、`interior`、`underwater`、`historical`。

索引保留原始 `compatibleBiome`（混合 meadow/campus/wetland/lake/beach/desert/forest/highland/indoor/library），另存 `biome` 主值和 `biomes` 多值。检索时：

- 要“官方 biome”用 `--biome industrial`；
- 要“原始景观子类”用 `--placement` 或读 `landscape`；
- 不要把 `meadow` 当官方 biome 传给下游世界语法。

### 4.2 世界 Grammar（15 值）

`archipelago`、`district`、`museum`、`workshop`、`laboratory`、`training-ground`、`job-site`、`archive`、`debate-hall`、`studio`、`observatory`、`memory-palace`、`spiral-tower`、`bazaar`、`theater`。

原始 `compatibleGrammar` 是放置语法（exterior/ground/path/water/plaza/vegetation/boundary/road/interior/lab/interaction/building/npc/water-crossing），不是世界语法。索引把两者分开：`compatibleGrammar` 原样保留，`worldGrammar` 是 15 种世界语法。组合检索用 `--grammar` 查世界语法，用 `--placement` 查放置语法。

### 4.3 建筑/房间兼容

`compatibleBuilding` 与 `compatibleRoom` 是“可放置”的必要条件，不是充分条件。例如 `env.wall-01` 兼容 laboratory，但不代表它能单独构成实验室；还需要地面、门洞、门扇、家具、设备、照明。

矩阵课程的三座可进入室内：

| 场景 | 尺寸 | 推荐程序 | 关键资产 |
|---|---|---|---|
| 主元展厅 | 24×18 m | museum/exhibition | 展示柜、基座、投影、屏 |
| 增广诊断室 | 24×18 m | laboratory | 实验台、终端、控制台、存储 |
| 可逆性观测台 | 22×20 m | observatory/laboratory | 高台、棱镜、观测设备 |

## 5. 碰撞兼容

| 状态 | 数量 | 含义 | 用法 |
|---|---:|---|---|
| `proxy-valid` | 110 | 有代理碰撞（box/convex） | 可直接用于玩家阻挡 |
| `not-required` | 25 | 装饰/贴地/天空等不需要碰撞 | 不生成碰撞体 |
| `missing` | 3 | 交互门无碰撞 | 必须运行时补碰撞或修资产 |

3 个缺失碰撞的交互门：`int-door-arch`、`int-door-square`、`int-door-sliding`。在修好之前，门只能作为视觉/交互触发器，不能让玩家穿模；用 `StaticBody3D` + `BoxShape3D` 临时补，不要把门扇当墙。

角色碰撞不能用包围盒宽度：角色 bbox 宽度含 T-Pose 手臂，约 1.65 m；运行时胶囊半径建议 0.28–0.32 m，高度按角色身高 1.62–1.80 m。`char.teacher-01` bbox 宽 1.653 m，只是手臂展开，不是身体直径。

## 6. 性能兼容

| 指标 | 全库 | 单资产上限建议 | 说明 |
|---|---:|---:|---|
| 三角面 | 63,701 | 室内单资产 ≤ 1,500；地标 ≤ 9,522 | 4 个 very-high 预制体必须 LOD1 |
| Draw calls | 估算 298（全库各一次） | 单资产 ≤ 11 | 模块重复用 MultiMesh |
| 材质 | 238 | 单资产 ≤ 4 | 4 材质资产 14 个 |
| 贴图内存 | 94,592 KB（未压缩 RGBA） | 单资产 ≤ 4,096 KB | 6 角色各 4 MB |
| LOD | 0/138 | 地标/角色至少 LOD1 | 当前全库无 LOD |

兼容性结论：低模家具/设备（≤300 tris）可以大量摆放；4 个 very-high 预制体同屏不超过 1 个；6 个角色同屏不超过 2–3 个；玻璃幕墙预制体避免叠放。

## 7. 程序兼容矩阵

| 程序 | 外壳 | 地面/墙 | 家具 | 设备 | 交互 | 角色 | 主要风险 |
|---|---|---|---|---|---|---|---|
| laboratory | `arch.laboratory-01` | `env.*` | workbench/cabinet/stool | lab-equipment/industrial-machine/terminal | projector/switch | scientist/teacher | 预制体太小；设备高度混用 |
| classroom | `arch.house-01` 或模块 | `env.*` | desk/chair | display-wall/terminal | switch | teacher/student | 课桌间距 |
| library | `arch.library-01` | `env.*` | bookshelf/bench/desk | terminal | — | researcher/student | 书架遮挡与通道 |
| workshop | `arch.workshop-01` | `env.*` | workbench/cabinet | industrial-machine/hoist/conveyor | lever/button | npc | 机械臂/吊装净空 |
| office | 模块 | `env.*` | desk/chair/cabinet | monitor/laptop | switch | — | 桌面设备比例 |
| control-room | 模块 | `env.*` | chair | console/terminal/data-screen | lever/switch/button | — | 屏幕朝向与视线 |
| storage | 模块 | `env.*` | cabinet/shelving/fridge | crate/canister/cart | — | — | 通道宽度 |

## 7.5 重点资产风险卡

### 实验室 `arch.laboratory-01`

| 维度 | 实测 | 风险 |
|---|---|---|
| 三角面 | 9,522（全库最重） | Web 端必须 LOD1 或同屏 ≤1 |
| 尺寸 | 10.1 × 6.06 × 10.523 m | 占地约 106 m²，不能容纳 24×18 m 室内 |
| 材质/贴图 | 4 材质，1,600 KB | 玻璃幕墙多层透明，overdraw 高 |
| 结构 | 外壳 only，2 层 | 室内必须用 `env.*` 模块另搭 |
| 碰撞 | proxy-valid | 可作外壳碰撞，不可当室内墙 |
| LOD | none | 必须补 LOD1（目标 ≤2,500 tris） |

**结论**：只做室外立面/地标；矩阵课程的 24×18 m 诊断室不能用它直接当室内；禁止缩放 2.4 倍。

### 钟塔 `arch.tower-01`

| 维度 | 实测 | 风险 |
|---|---|---|
| 三角面 | 8,094（全库第二） | 远景必须 LOD1（目标 ≤2,000） |
| 尺寸 | 6.1 × 8.46 × 6.522 m | 塔身细高，占地约 40 m² |
| 结构 | 3 层，塔顶无塔冠 | 天际线简单，缺塔冠资产 |
| 材质/贴图 | 4 材质，1,600 KB | 玻璃/透明材质，Compatibility 无折射 |
| 碰撞 | proxy-valid | 塔基可阻挡；塔身不需逐层碰撞 |
| LOD | none | 必须补 LOD1 |

**结论**：作为地标远景使用；不要放在 24×18 m 室内；塔冠是可选 MAR，不要用缩放/堆叠伪装。

### 角色 6 件

| 维度 | 实测 | 风险 |
|---|---|---|
| 三角面 | 1,552–1,772 | 同屏 ≤3；超过用 impostor |
| 贴图 | 每件 4,096 KB，1024² 皮肤 | 6 件同屏 24,576 KB，接近 40 MB 预算的 61% |
| 骨骼/动画 | 45 joints，10 clips | 偏战斗（attack/kick/punch/shoot），缺教学动作（point/write/operate） |
| 比例 | 头身比约 1:3.5，chunky | 与写实场景不兼容；需美术复核 |
| 近景 | 1024² 平面皮肤 | <2 m 显平；无面部绑定/口型 |
| 包围盒 | 宽约 1.65 m（T-Pose 手臂） | 不能当碰撞直径；胶囊半径 0.28–0.32 m |
| 质量 | `needs-style-review` 6/6 | 不得冒充 approved |

**结论**：可作风格化教学角色；近景对话、写实教学、口型同步都不满足。矩阵课程的命名 NPC（阿岚/澄/尺/衡/弦）不能用通用角色冒充，需专属 MAR 或明确降级。

### 其它 very-high 预制体

| 资产 | 三角面 | 风险 | 建议 |
|---|---:|---|---|
| `arch.research-center-01` | 7,314 | 3 层、屋顶观测台、玻璃 | LOD1；同屏 ≤1 |
| `arch.library-01` | 5,406 | 2 层窗洞重复、玻璃 | LOD1；室内 148 m² |
| `arch.house-01` | 2,902 | 1 层，相对轻 | LOD1 可选 |
| `arch.workshop-01` | 1,698 | 长条，1 层 | LOD1 可选 |

## 8. 明确不兼容的组合

1. **实验室预制体 + 24×18 m 室内**：外壳占地 106 m²，室内 432 m²；不能直接容纳。
2. **把 `eq.lab-equipment-02` 当站立实验台**：高 0.44 m，是低矮分析台；站立操作必须用 `furn.workbench-01`（1.07 m）。
3. **把 `env.arch-01` 当门扇**：它是门洞，不含门；必须配 `env.door-01/02`。
4. **把角色包围盒当碰撞直径**：T-Pose 手臂导致 1.65 m 宽；用 0.28–0.32 m 胶囊半径。
5. **把 6 个角色同时放进一个室内**：24 MB 贴图 + 6 套骨骼动画；Web 端建议 ≤2–3 个。
6. **把 4 个 very-high 预制体同屏**：9,522 + 8,094 + 7,314 + 5,406 = 30,336 tris，且无 LOD；必须 LOD1 或分场景。
7. **多层玻璃幕墙叠加**：Compatibility 渲染器无折射，透明排序与 overdraw 会拖垮 Web。
8. **把 `furn-bench` 当家具-kit 长椅**：源路径解析到 graveyard-kit 的同名 bench，来源语义需人工复核（见 `reports/path-audit.md`）。

## 9. 兼容性验收清单

- [ ] 房间尺寸是 2 m 整数倍；边缘用 1×2 / 1×1 补块。
- [ ] 预制体不被缩放；外壳与室内分场景。
- [ ] 门洞与门扇成对；交互门补碰撞。
- [ ] 站立台面 ≥1.0 m；低矮台只做分析/展示。
- [ ] 角色胶囊半径 0.28–0.32 m；同屏 ≤3。
- [ ] 单资产三角面 ≤1,500（地标除外）；室内总面 ≤150k。
- [ ] 玻璃/透明层数 ≤2；禁用 SSAO/SSR/体积雾。
- [ ] 所有 assetId 能在索引中找到；所有路径存在。
- [ ] needs-style-review 角色已标记，不冒充 approved。
