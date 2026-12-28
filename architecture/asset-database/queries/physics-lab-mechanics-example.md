# 真实课程查询示例 1：大学物理 · 力学实验

## 场景

- 课程：大学物理，力学实验（第一课：测量、受力与运动）
- 房间：10×10 m，层高 4 m，一个主入口
- 目标：一个可站立操作、可演示、可存储器材的力学实验室
- 约束：Godot 4.7.2 / Compatibility / Web；室内 ≤120 draw calls；三角面 ≤150k；纹理 ≤40 MB
- 查询入口：`queries/physics-lab-mechanics.json`
- 结果文件：`queries/results/physics-lab-mechanics.result.json`

## 查询单

```json
{
  "name": "physics-lab-mechanics",
  "course": "大学物理 · 力学实验",
  "compose": {
    "program": "laboratory",
    "room": "10x10",
    "require": ["力学实验设备", "教师讲台", "黑板或白板"],
    "maxTris": 60000,
    "optionalQty": 4
  },
  "searches": [
    {"label": "实验台候选", "q": "实验台", "top": 5},
    {"label": "控制终端候选", "q": "控制终端", "top": 5},
    {"label": "照明与装饰候选", "q": "吊灯", "category": ["decoration"], "top": 5},
    {"label": "力学设备语义近邻", "q": "力学 实验设备 滑轮 弹簧 测力计", "top": 8}
  ]
}
```

## 选型结果

| 槽位 | 数量 | 资产 | 三角面 | draw calls |
|---|---:|---|---:|---:|
| `site.building` | 1 | `arch.laboratory-01` 实验楼 | 9,522 | 8 |
| `shell.floor` | 25 | `env.floor-tile-01` 标准地砖 2×2 m | 300 | 25 |
| `shell.wall` | 18 | `env.wall-01` 标准墙体 2×2.4 m | 180 | 18 |
| `shell.corner` | 4 | `env.wall-corner-01` 转角墙体 | 64 | 4 |
| `shell.doorway` | 1 | `env.arch-01` 圆拱门洞 | 164 | 1 |
| `shell.door` | 1 | `env.door-01` 圆拱门 | 172 | 2 |
| `lab.workbench` | 3 | `furn.workbench-01` 工坊工作台 | 678 | 15 |
| `control.terminal` | 2 | `eq.computer-terminal-01` 计算机终端 | 280 | 2 |
| `storage.cabinet` | 3 | `furn.cabinet-01` 低柜 | 342 | 15 |
| `lighting.ceiling` | 7 | `deco.ceiling-lamp-01` 方形吊灯 | 420 | 14 |
| `shell.window` | 4 | `env.window-01` 宽窗墙 4 m | 392 | 8 |
| `shell.wall.low` | 1 | `env.wall-low-01` 半高墙 1.2 m | 10 | 1 |
| `lab.analysis-bench` | 2 | `eq.lab-equipment-02` 实验分析台 | 244 | 2 |
| `lab.scanner` | 1 | `eq.lab-equipment-01` 实验扫描门 | 240 | 1 |
| `lab.machine` | 1 | `eq.industrial-machine-01` 观察窗工业机 | 428 | 2 |
| `lab.utility` | 1 | `eq.industrial-machine-02` 管线接口机 | 294 | 1 |
| `lab.hopper` | 1 | `eq.industrial-machine-03` 方形料斗 | 104 | 1 |
| `control.console` | 1 | `eq.control-console-01` 控制台 | 176 | 1 |
| `display.wall` | 1 | `eq.display-screen-01` 壁挂显示屏 | 162 | 1 |
| `storage.canister` | 1 | `eq.storage-equipment-01` 高储物罐 | 116 | 2 |
| `storage.crate` | 1 | `eq.storage-equipment-02` 周转箱 | 70 | 1 |
| `seating.lab` | 4 | `furn.stool-01` 高脚凳 | 568 | 8 |
| `decor.plant` | 2 | `deco.plant-01` 盆栽 | 120 | 6 |
| `npc.scientist` | 1 | `char.scientist-01` 科学家 | 1,604 | 1 |
| `npc.teacher` | 1 | `char.teacher-01` 教师 | 1,604 | 1 |

## 预算

| 项 | 数值 |
|---|---:|
| 室内三角面 | 8,732 |
| 室内 draw calls（未合并） | 133 |
| 室内 draw calls（合并后） | 约 48 |
| 室外三角面 | 9,522 |
| 室外 draw calls | 8 |
| 贴图内存 | 27,200 KB |
| 结论 | 面数/贴图在预算内；未合并 draw calls 略超 120，地砖/墙/灯必须 MultiMesh 或合批 |

## 关键设计判断

1. **实验楼只作外壳**：`arch.laboratory-01` 占地 10.1×10.5 m（约 106 m²），10×10 m 房间能放进去；但它是外壳，室内仍由 `env.*` 模块搭建。不要把它当室内。
2. **站立实验台用 `furn.workbench-01`**：台面高 1.07 m；`eq.lab-equipment-02` 只有 0.44 m，是低矮分析台，不能当站立操作台。示例中 3 张站立台 + 2 张分析台。
3. **门洞与门扇成对**：`env.arch-01` 是门洞，`env.door-01` 是门扇；组合工具已把两者分开，避免“门洞当门”。
4. **窗户 4 扇**：10×10 m 周长 40 m，按每 8 m 一扇为 5 扇；示例取 4 扇，留一面墙给讲台/白板。
5. **角色 2 个**：科学家 + 教师，均 `needs-style-review`；Web 端同屏 ≤3，近景需接受 chunky 风格。
6. **吊灯 7 盏**：按 16 m²/盏；层高 4 m，灯底距台面 ≥2.2 m。

## 缺失项与替代

| 需求 | 状态 | 最近邻 | 处理 |
|---|---|---|---|
| 力学实验设备 | missing | `eq.lab-equipment-01` 扫描门（110 分，但功能不符） | 开 MAR-PHYS-MECH-001；灰盒用轨道+滑轮+小车 |
| 教师讲台 | missing | `furn.desk-01` / `eq.control-console-01`（32 分） | 开 MAR-PHYS-FURN-002；可先用课桌降级 |
| 黑板/白板 | missing | `eq.display-screen-01` / `eq-display-wall`（32 分） | 开 MAR-PHYS-DISPLAY-003；可先用电子屏 |

`力学设备语义近邻` 的检索结果第一名是 `eq.lab-equipment-01`（110 分），原因是它命中“实验设备”标签；但“力学/滑轮/弹簧/测力计”没有命中，因此组合查询仍判 missing。这正是“检索近邻 ≠ 需求匹配”的例子。

## Token 与复现

- 结果 JSON：15,140 bytes，约 4k tokens；给 World Architect 的摘要可压到约 1.2k tokens。
- 复现：

```powershell
cd G:\组件测试\architecture\asset-database
python tools\run_query_spec.py queries\physics-lab-mechanics.json `
  --out queries\results\physics-lab-mechanics.result.json
```

- 单资产详情：

```powershell
python tools\asset_query.py get furn.workbench-01
python tools\asset_query.py get arch.laboratory-01
```
