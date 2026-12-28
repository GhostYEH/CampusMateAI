# 资产组合规则 Asset Composition Rules

组合规则把“资产清单”变成“可建造的房间”。每套配方由 **槽位（slot）** 组成：槽位定义用途、必需性、候选资产、数量公式和净空要求。组合工具只从索引里的真实候选选，不凭空生成 assetId。

## 1. 通用槽位契约

| 槽位前缀 | 含义 | 典型资产 | 必需 |
|---|---|---|---|
| `site.*` | 场地/外壳 | `arch.laboratory-01`、`arch.tower-01` | 视程序 |
| `shell.*` | 模块化建筑壳 | floor/wall/corner/doorway/door/window | 是 |
| `<program>.*` | 程序核心 | workbench/desk/shelf/console | 是 |
| `storage.*` | 存储 | cabinet/crate/canister/cart | 视程序 |
| `lighting.*` | 照明 | ceiling-lamp/desk-lamp | 是 |
| `display.*` | 展示/屏幕 | display-screen/display-wall | 视程序 |
| `seating.*` | 座位 | stool/chair/bench | 视程序 |
| `decor.*` | 装饰 | plant/books/prop | 否 |
| `npc.*` | 角色 | scientist/teacher/student | 否 |
| `interaction.*` | 交互 | lever/switch/button | 否 |

每个槽位有 `required` 或 `optional` 标记。`required` 缺失 → 配方不完整，必须开 MAR 或改用程序化几何；`optional` 缺失 → 降级但不阻塞。

## 2. 七个程序 bundle

| 程序 | required 槽位 | optional 槽位 |
|---|---|---|
| laboratory | site.building, shell.floor, shell.wall, shell.corner, shell.doorway, shell.door, lab.workbench, control.terminal, storage.cabinet, lighting.ceiling | shell.window, shell.wall.low, lab.analysis-bench, lab.scanner, lab.machine, lab.utility, lab.hopper, control.console, display.wall, storage.canister, storage.crate, seating.lab, decor.plant, npc.scientist, npc.teacher |
| classroom | shell.floor, shell.wall, shell.corner, shell.doorway, shell.door, desk.work, seating.student, display.wall.large, lighting.ceiling | shell.window, control.terminal, decor.plant, decor.books, npc.teacher, npc.student |
| library | shell.floor, shell.wall, shell.corner, shell.doorway, shell.door, library.shelf, seating.bench, lighting.ceiling | shell.window, library.shelf.large, library.shelf.wide, desk.corner, seating.student, decor.books, lighting.desk, decor.plant, npc.researcher, npc.student |
| workshop | shell.floor, shell.wall, shell.corner, shell.doorway, shell.door, lab.workbench, lab.machine, storage.cabinet, lighting.ceiling | shell.window, lab.hoist, lab.conveyor, lab.utility, storage.cart, storage.crate, seating.lab, npc.generic |
| office | shell.floor, shell.wall, shell.corner, shell.doorway, shell.door, desk.work, seating.task, storage.cabinet, lighting.desk | shell.window, desk.monitor, desk.laptop, storage.drawers, decor.plant, entry.coat-rack, lighting.ceiling |
| control-room | shell.floor, shell.wall, shell.corner, shell.doorway, shell.door, control.console, control.terminal, display.data, lighting.ceiling | display.wall.large, interaction.lever, interaction.switch, interaction.button, seating.task |
| storage | shell.floor, shell.wall, shell.corner, shell.doorway, shell.door, storage.cabinet, storage.crate, lighting.ceiling | storage.drawers, storage.canister, storage.fridge, storage.cart |

## 3. 数量公式

组合工具对 2 m 网格房间使用以下公式（面积 A，周长 P）：

| 槽位 | 数量 | 说明 |
|---|---:|---|
| `shell.floor` | `ceil(A / 4)` | 2×2 m 地砖 |
| `shell.wall` | `max(4, ceil(P / 2) - 2)` | 减去 1 个门洞 + 1 个门扇占位 |
| `shell.corner` | 4 | 四角 |
| `shell.doorway` | 1 | 主入口 |
| `shell.door` | 1 | 与门洞配对 |
| `shell.window` | `max(1, floor(P / 8))` | 每 8 m 一扇；受 optional-qty 限制 |
| `lighting.ceiling` | `max(2, ceil(A / 16))` | 每 16 m² 一盏 |
| `lab.workbench` | `max(2, ceil(A / 35))` | 每 35 m² 一张 |
| `lab.analysis-bench` | `max(1, ceil(A / 50))` | 低矮分析台 |
| `control.terminal` | `max(1, ceil(A / 50))` | 桌面终端 |
| `storage.cabinet` | `max(2, ceil(A / 40))` | 低柜 |
| `seating.lab` | `max(2, ceil(A / 25))` | 高脚凳 |
| `decor.plant` | `max(1, ceil(A / 60))` | 盆栽 |

`optional-qty` 是可选槽位的统一上限；需要更多座位/窗时显式提高，不要靠重复槽位绕过。

## 4. 净空与邻接

| 对象 | 净空 | 规则 |
|---|---:|---|
| 站立实验台 | 前 1.2 m，后 0.6 m | 两人并排时台间距 ≥1.6 m |
| 低矮分析台 | 前 1.0 m | 不承担站立操作 |
| 控制台 | 前 1.2 m | 屏幕朝向房间中心，背靠墙 |
| 扫描门 | 前后各 1.5 m | 不贴墙，不放在唯一出口 |
| 门洞/门扇 | 内 1.2 m、外 0.9 m | 门扇开启方向避开工作台 |
| 吊灯 | 距台面 ≥2.2 m | 层高 4 m 时 y≈4.0 |
| 角色 | 半径 0.28–0.32 m | 不与工作台/门洞重叠 |
| 展柜/书架 | 前 1.2 m | 主通道 ≥1.6 m |

邻接优先级：

1. 入口 → 门洞/门扇 → 入口缓冲（≥2 m）→ 主通道。
2. 工作台靠墙/靠窗，控制终端在教师侧，存储靠近入口或后墙。
3. 扫描门/大型设备靠后墙，避免挡住主通道。
4. 装饰靠边，角色站在交互点旁，不站在门洞中心。

## 5. 室内/室外分离

项目实测：`arch.laboratory-01` 是外壳，室内是独立场景。组合工具把 `site.building` 计为 exterior，把 `shell.*` 与内容计为 interior，预算分开：

- 室外：1 个预制体 + 8 draw calls。
- 室内：模块 + 家具 + 设备 + 角色。

禁止把外壳三角面与室内三角面相加当作“同屏预算”；只有在同一个可见场景同时渲染时才相加。矩阵课程的 24×18 m 诊断室必须用模块化室内，预制体只作为室外立面。

## 6. 实验室配方（真实结果）

### 6.1 大学物理 · 力学实验（10×10 m）

查询：`queries/physics-lab-mechanics.json`；结果：`queries/results/physics-lab-mechanics.result.json`。

| 槽位 | 数量 | 资产 | 三角面 | draw calls |
|---|---:|---|---:|---:|
| site.building | 1 | arch.laboratory-01 实验楼 | 9,522 | 8 |
| shell.floor | 25 | env.floor-tile-01 | 300 | 25 |
| shell.wall | 18 | env.wall-01 | 180 | 18 |
| shell.corner | 4 | env.wall-corner-01 | 64 | 4 |
| shell.doorway | 1 | env.arch-01 | 164 | 1 |
| shell.door | 1 | env.door-01 | 172 | 2 |
| lab.workbench | 3 | furn.workbench-01 | 678 | 15 |
| control.terminal | 2 | eq.computer-terminal-01 | 280 | 2 |
| storage.cabinet | 3 | furn.cabinet-01 | 342 | 15 |
| lighting.ceiling | 7 | deco.ceiling-lamp-01 | 420 | 14 |
| shell.window | 4 | env.window-01 | 392 | 8 |
| shell.wall.low | 1 | env.wall-low-01 | 10 | 1 |
| lab.analysis-bench | 2 | eq.lab-equipment-02 | 244 | 2 |
| lab.scanner | 1 | eq.lab-equipment-01 | 240 | 1 |
| lab.machine | 1 | eq.industrial-machine-01 | 428 | 2 |
| lab.utility | 1 | eq.industrial-machine-02 | 294 | 1 |
| lab.hopper | 1 | eq.industrial-machine-03 | 104 | 1 |
| control.console | 1 | eq.control-console-01 | 176 | 1 |
| display.wall | 1 | eq.display-screen-01 | 162 | 1 |
| storage.canister | 1 | eq.storage-equipment-01 | 116 | 2 |
| storage.crate | 1 | eq.storage-equipment-02 | 70 | 1 |
| seating.lab | 4 | furn.stool-01 | 568 | 8 |
| decor.plant | 2 | deco.plant-01 | 120 | 6 |
| npc.scientist | 1 | char.scientist-01 | 1,604 | 1 |
| npc.teacher | 1 | char.teacher-01 | 1,604 | 1 |

预算：室内 8,732 tris / 133 draw calls（合并后约 48）/ 27,200 KB 贴图；室外 9,522 tris / 8 draw calls。缺失：力学实验设备、教师讲台、黑板/白板。

### 6.2 大学线性代数 · 矩阵的秩（24×18 m 诊断室）

查询：`queries/matrix-rank-equation-clinic.json`；结果：`queries/results/matrix-rank-equation-clinic.result.json`。

| 槽位 | 数量 | 资产 | 三角面 | draw calls |
|---|---:|---|---:|---:|
| site.building | 1 | arch.laboratory-01（仅室外立面） | 9,522 | 8 |
| shell.floor | 108 | env.floor-tile-01 | 1,296 | 108 |
| shell.wall | 40 | env.wall-01 | 400 | 40 |
| shell.corner | 4 | env.wall-corner-01 | 64 | 4 |
| shell.doorway | 1 | env.arch-01 | 164 | 1 |
| shell.door | 1 | env.door-01 | 172 | 2 |
| lab.workbench | 13 | furn.workbench-01 | 2,938 | 65 |
| control.terminal | 9 | eq.computer-terminal-01 | 1,260 | 9 |
| storage.cabinet | 11 | furn.cabinet-01 | 1,254 | 55 |
| lighting.ceiling | 27 | deco.ceiling-lamp-01 | 1,620 | 54 |
| shell.window | 4 | env.window-01 | 392 | 8 |
| shell.wall.low | 1 | env.wall-low-01 | 10 | 1 |
| lab.analysis-bench | 4 | eq.lab-equipment-02 | 488 | 4 |
| lab.scanner | 1 | eq.lab-equipment-01 | 240 | 1 |
| lab.machine | 1 | eq.industrial-machine-01 | 428 | 2 |
| lab.utility | 1 | eq.industrial-machine-02 | 294 | 1 |
| lab.hopper | 1 | eq.industrial-machine-03 | 104 | 1 |
| control.console | 1 | eq.control-console-01 | 176 | 1 |
| display.wall | 1 | eq.display-screen-01 | 162 | 1 |
| storage.canister | 1 | eq.storage-equipment-01 | 116 | 2 |
| storage.crate | 1 | eq.storage-equipment-02 | 70 | 1 |
| seating.lab | 4 | furn.stool-01 | 568 | 8 |
| decor.plant | 4 | deco.plant-01 | 240 | 12 |
| npc.scientist | 1 | char.scientist-01 | 1,604 | 1 |
| npc.teacher | 1 | char.teacher-01 | 1,604 | 1 |

预算：室内 15,664 tris / 383 draw calls（合并后约 48）/ 27,200 KB；室外 9,522 tris / 8 calls。警告：预制体 106 m² < 房间 432 m²，只能当室外立面；原始 draw calls 超 120，必须合并。缺失：矩阵演示台、主元墙、全息矩阵面板。

## 7. 其它程序的最小配方

| 程序 | 最小可建造组合 | 备注 |
|---|---|---|
| classroom | env.floor/wall/corner/doorway/door + furn.desk-01 + furn-chair-* + eq-display-wall + deco.ceiling-lamp-01 | 课桌按 1.2 m 间距；讲台缺失 |
| library | env.* + furn.bookshelf-01 + furn-bench* + deco.ceiling-lamp-01 | 书架通道 ≥1.6 m |
| workshop | env.* + furn.workbench-01 + eq.industrial-machine-01 + furn.cabinet-01 + deco.ceiling-lamp-01 | 吊装/传送带可选 |
| office | env.* + furn.desk-01 + furn.chair-01 + furn.cabinet-01 + deco.desk-lamp-01 | 显示器/笔记本可选 |
| control-room | env.* + eq.control-console-01 + eq.computer-terminal-01 + eq-data-screen + deco.ceiling-lamp-01 | 屏幕朝内 |
| storage | env.* + furn.cabinet-01 + eq.storage-equipment-02 + deco.ceiling-lamp-01 | 通道 ≥1.2 m |

## 8. 预算与合并

组合工具输出两个 draw call 数：

- `drawCallEstimateInterior`：按实例数计，未合并；
- `drawCallEstimateInteriorAfterMerge`：按唯一资产计，假设同资产合批/MultiMesh。

实验室 10×10：133 → 48；24×18：383 → 48。合并规则：

1. 地砖、墙、窗、吊灯按材质/资产合批；Godot 用 `MultiMeshInstance3D` 或合并网格。
2. 同材质模块合并；不同材质不合批。
3. 透明玻璃单独排序，不并入不透明合批。
4. 角色/可交互物不合并，保留独立节点。

## 9. 组合验收清单

- [ ] 所有 required 槽位有真实 assetId。
- [ ] 门洞与门扇成对；门扇不堵通道。
- [ ] 工作台/分析台高度与用途匹配。
- [ ] 角色不在门洞/工作台内；胶囊半径 0.28–0.32 m。
- [ ] 室内外预算分开；预制体不缩放。
- [ ] 原始 draw calls 超 120 时已给出合并方案。
- [ ] 缺失项进入 MAR，不用低分资产冒充。
- [ ] 结果 JSON 可由 `run_query_spec.py` 复现。
