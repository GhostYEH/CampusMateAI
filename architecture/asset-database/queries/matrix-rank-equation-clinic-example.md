# 真实课程查询示例 2：大学线性代数 · 矩阵的秩

## 场景

- 课程：大学线性代数，“矩阵的秩”第二场景：增广矩阵诊断室
- 房间：24×18 m，层高 4.5 m，一个主入口
- 教学目标：把 [A|b] 的系数列与右端列分开看，判断解的存在性/唯一性
- 约束：Godot 4.7.2 / Compatibility / Web；室内 ≤120 draw calls；三角面 ≤150k；纹理 ≤40 MB
- 查询入口：`queries/matrix-rank-equation-clinic.json`
- 结果文件：`queries/results/matrix-rank-equation-clinic.result.json`

## 查询单

```json
{
  "name": "matrix-rank-equation-clinic",
  "course": "大学线性代数 · 矩阵的秩",
  "compose": {
    "program": "laboratory",
    "room": "24x18",
    "require": ["矩阵演示台", "主元墙", "全息矩阵面板"],
    "maxTris": 60000,
    "optionalQty": 4
  },
  "searches": [
    {"label": "全息投影候选", "q": "全息 投影", "top": 5},
    {"label": "显示屏候选", "q": "显示屏", "top": 5},
    {"label": "控制台候选", "q": "控制台", "top": 5},
    {"label": "展示台候选", "q": "展示台 基座", "top": 5}
  ]
}
```

## 选型结果

| 槽位 | 数量 | 资产 | 三角面 | draw calls |
|---|---:|---|---:|---:|
| `site.building` | 1 | `arch.laboratory-01` 实验楼（仅室外立面） | 9,522 | 8 |
| `shell.floor` | 108 | `env.floor-tile-01` 标准地砖 2×2 m | 1,296 | 108 |
| `shell.wall` | 40 | `env.wall-01` 标准墙体 2×2.4 m | 400 | 40 |
| `shell.corner` | 4 | `env.wall-corner-01` 转角墙体 | 64 | 4 |
| `shell.doorway` | 1 | `env.arch-01` 圆拱门洞 | 164 | 1 |
| `shell.door` | 1 | `env.door-01` 圆拱门 | 172 | 2 |
| `lab.workbench` | 13 | `furn.workbench-01` 工坊工作台 | 2,938 | 65 |
| `control.terminal` | 9 | `eq.computer-terminal-01` 计算机终端 | 1,260 | 9 |
| `storage.cabinet` | 11 | `furn.cabinet-01` 低柜 | 1,254 | 55 |
| `lighting.ceiling` | 27 | `deco.ceiling-lamp-01` 方形吊灯 | 1,620 | 54 |
| `shell.window` | 4 | `env.window-01` 宽窗墙 4 m | 392 | 8 |
| `shell.wall.low` | 1 | `env.wall-low-01` 半高墙 1.2 m | 10 | 1 |
| `lab.analysis-bench` | 4 | `eq.lab-equipment-02` 实验分析台 | 488 | 4 |
| `lab.scanner` | 1 | `eq.lab-equipment-01` 实验扫描门 | 240 | 1 |
| `lab.machine` | 1 | `eq.industrial-machine-01` 观察窗工业机 | 428 | 2 |
| `lab.utility` | 1 | `eq.industrial-machine-02` 管线接口机 | 294 | 1 |
| `lab.hopper` | 1 | `eq.industrial-machine-03` 方形料斗 | 104 | 1 |
| `control.console` | 1 | `eq.control-console-01` 控制台 | 176 | 1 |
| `display.wall` | 1 | `eq.display-screen-01` 壁挂显示屏 | 162 | 1 |
| `storage.canister` | 1 | `eq.storage-equipment-01` 高储物罐 | 116 | 2 |
| `storage.crate` | 1 | `eq.storage-equipment-02` 周转箱 | 70 | 1 |
| `seating.lab` | 4 | `furn.stool-01` 高脚凳 | 568 | 8 |
| `decor.plant` | 4 | `deco.plant-01` 盆栽 | 240 | 12 |
| `npc.scientist` | 1 | `char.scientist-01` 科学家 | 1,604 | 1 |
| `npc.teacher` | 1 | `char.teacher-01` 教师 | 1,604 | 1 |

## 预算

| 项 | 数值 |
|---|---:|
| 室内三角面 | 15,664 |
| 室内 draw calls（未合并） | 383 |
| 室内 draw calls（合并后） | 约 48 |
| 室外三角面 | 9,522 |
| 室外 draw calls | 8 |
| 贴图内存 | 27,200 KB |
| 结论 | 面数/贴图在预算内；未合并 383 远超 120，必须合并 |

## 关键设计判断

1. **预制体不能当 24×18 m 室内**：`arch.laboratory-01` 占地 10.1×10.5 m（约 106 m²），房间 432 m²，是它的 4 倍。组合结果把它标成 `exterior`，只作室外立面；室内用 108 块地砖、40 面墙、4 个转角搭。**禁止把预制体缩放 2.4 倍**。
2. **13 张工作台不是最终数量**：公式按 35 m²/张得到 13 张；实际课程可按“4 组 × 3 台”排布，留出主通道和演示区。工具给的是上限估算，不是强制的最终摆放。
3. **27 盏吊灯是上限**：按 16 m²/盏；实际可按 4 m 网格排 6×4=24 盏，或做灯带。合并后 draw call 不是问题，但灯光数量要受 Compatibility 限制。
4. **门洞/门扇成对**：`env.arch-01` + `env.door-01`；门扇开启方向避开工作台。
5. **角色 2 个**：科学家/教师，均 `needs-style-review`；矩阵课程若需要“诊断师”专属形象，应开角色 MAR（旧请求 `char.npc-doctor-01`），不要用通用 NPC 冒充。

## 检索结果（用于替代与缺失判断）

| 查询 | 命中 | 结论 |
|---|---|---|
| 全息投影 | `int.holographic-projector-01`（100 分，140 tris） | 可作通用全息底座，但不能显示 3×4 矩阵 |
| 显示屏 | `eq.display-screen-01`（120 分，162 tris） | 可作单屏，不能三联同步 |
| 控制台 | `eq.control-console-01`（120 分，176 tris） | 可作操作面，无矩阵语义 |
| 展示台/基座 | `furn.display-case-01`（99.5 分，240 tris） | 可作展柜，不是矩阵演示台 |

## 缺失项与替代

| 需求 | 状态 | 最近邻 | 处理 |
|---|---|---|---|
| 矩阵演示台 | missing | `int.holographic-projector-01` + `eq.control-console-01` | 开 MAR-MATRIX-PROP-001；灰盒用投影台 + SubViewport |
| 主元墙 | missing | `eq.display-screen-01` / `eq-display-wall` | 开 MAR-MATRIX-DISPLAY-004；可先用 3 块屏拼 |
| 全息矩阵面板 | missing | `int.holographic-projector-01` | 与矩阵演示台合并为同一 MAR 的显示面板 |
| 增广诊断台 | missing | 同上 | MAR-MATRIX-PROP-002 |
| 可逆性棱镜 | missing | 投影台 / 扫描门 | MAR-MATRIX-PROP-003 |
| 屋顶/玻璃顶 | missing | `env.platform-02` / 预制体自带屋顶 | MAR-MATRIX-ENV-005 |
| 标牌 | missing | `eq.display-screen-01` / `Label3D` | MAR-MATRIX-DISPLAY-006（P2） |

矩阵课程旧 `MissingAssets.json` 的 26 条中，草地、路径、水、树、岩石、断崖已被 138 件库满足；6 个通用角色只覆盖通用原型，命名 NPC 的专属造型仍未满足；矩阵专用设备、屋顶、标牌、天空盒、音频、VFX、UI 仍缺。新 MAR 保留旧 requestId 作为血缘。

## Token 与复现

- 结果 JSON：12,801 bytes，约 4k tokens；给 World Architect 的摘要约 1.5k tokens。
- 复现：

```powershell
cd G:\组件测试\architecture\asset-database
python tools\run_query_spec.py queries\matrix-rank-equation-clinic.json `
  --out queries\results\matrix-rank-equation-clinic.result.json
```

- 查看实验室预制体风险：

```powershell
python tools\asset_query.py get arch.laboratory-01
```

重点看 `risks`：9,522 tris、玻璃幕墙 overdraw、外壳 only、10.1×10.5 m 小于 24×18 m。
