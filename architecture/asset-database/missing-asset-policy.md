# 缺失资产机制 Missing Asset Policy

当课程需要某个模型而资产库没有时，系统必须**先穷尽现有资产与程序化方案**，再开 Missing Asset Request（MAR）。不得引用不存在的文件，不得自动使用许可不明的网络模型，不得用低分资产冒充。

## 1. 四步升级

```
需求
  │
  ├─ 1. 语义近邻：同类别/同标签/同程序的现有资产
  │     └─ 找到可接受替代 → 记录 substitution，不建 MAR
  │
  ├─ 2. 模块组合：现有模块能否拼出目标
  │     └─ 能拼 → 记录 recipe，不建 MAR
  │
  ├─ 3. 程序化几何：Godot 内置几何/材质/UI 能否临时表达
  │     └─ 能 → 标记 provisional，仍建议建 MAR
  │
  └─ 4. Missing Asset Request：以上都不成立
        └─ 写 JSON，进入资产生产队列
```

### 判定标准

| 步骤 | 通过条件 | 不通过示例 |
|---|---|---|
| 语义近邻 | 同功能、同尺度、同风格；误差可接受 | 用“任务标记”替代“讲台” |
| 模块组合 | 拼装后尺寸/碰撞/风格成立 | 用门洞当门扇 |
| 程序化几何 | 仅临时占位，不冒充最终资产 | 用方块冒充力学轨道 |
| MAR | 有明确尺寸、功能、预算、验收标准 | “需要一个实验室” |

## 2. 先查重

开 MAR 前必须查：

1. `asset-index.json` 的 `semanticTags`、`assetName`、`category`、`subcategory`；
2. `assets/manifest/missing-assets.json`（历史阻塞项）；
3. `WorldDesign-矩阵的秩/MissingAssets.json`（26 条旧请求，生成于 138 件入库前）；
4. 本目录 `missing-asset-requests/*.json`（避免重复开单）。

旧请求中草地、路径、水、树、岩石、断崖已被新库满足；6 个通用角色只覆盖通用原型，命名 NPC 的专属造型仍未满足。不得把“通用角色存在”写成“角色需求全部满足”。只保留新库仍缺的项。

## 3. MAR JSON 契约

每个 MAR 文件是一个对象，`requests` 是数组。字段如下：

```json
{
  "schemaVersion": "1.0.0",
  "createdAt": "2026-12-06T00:00:00+08:00",
  "requestedBy": "Agent 03 · Asset Database",
  "course": "大学物理 · 力学实验",
  "scene": "10×10 m 力学实验室",
  "policy": "semantic-neighbor → modular-composition → procedural → MAR",
  "requests": [
    {
      "requestId": "MAR-PHYS-MECH-001",
      "workingName": "力学轨道与滑轮组",
      "category": "equipment",
      "subcategory": "mechanics-apparatus",
      "semanticTags": ["力学", "轨道", "滑轮", "小车", "实验设备", "mechanics", "track", "pulley", "cart"],
      "dimensions": { "width": 1.2, "height": 0.35, "depth": 0.25, "unit": "m" },
      "pivot": "bottom-center",
      "forwardAxis": "+Z",
      "visualStyle": "polished-stylized",
      "polyBudget": 600,
      "textureBudget": 512,
      "collision": "proxy-valid",
      "lod": "lod1",
      "animation": "static",
      "licenseRequirement": "CC0-1.0 或书面商用许可",
      "priority": "P0",
      "blocking": true,
      "whyExistingFails": [
        "eq.lab-equipment-01 是扫描门，不是力学轨道",
        "furn.workbench-01 只是台面，无轨道/滑轮"
      ],
      "nearestExisting": [
        { "assetId": "eq.lab-equipment-01", "reason": "同为实验设备，但功能是扫描", "score": 110 },
        { "assetId": "furn.workbench-01", "reason": "可作承载台面，但不是器材", "score": 96 }
      ],
      "fallbackTried": ["semantic-neighbor", "modular-composition", "procedural"],
      "proceduralFallback": "BoxMesh 轨道 + CylinderMesh 滑轮 + 占位小车；仅用于灰盒，不交付",
      "acceptanceCriteria": [
        "1.2 m 轨道可放置 0.25 m 小车",
        "滑轮组可挂 0.5 kg 配重",
        "底部中心原点，+Z 朝向",
        "≤600 tris，512² 贴图",
        "导入 Godot 4.7.2 headless 无错误"
      ],
      "notes": "先做灰盒验证课程节奏；美术版另开生产单。"
    }
  ]
}
```

### 必填字段

`requestId`、`workingName`、`category`、`subcategory`、`semanticTags`、`dimensions`、`pivot`、`forwardAxis`、`visualStyle`、`polyBudget`、`textureBudget`、`collision`、`lod`、`animation`、`licenseRequirement`、`priority`、`blocking`、`whyExistingFails`、`nearestExisting`、`fallbackTried`、`acceptanceCriteria`。

### 命名

`MAR-<COURSE>-<KIND>-NNN`，例如 `MAR-PHYS-MECH-001`、`MAR-MATRIX-PROP-003`。requestId 一旦发布不复用。

## 4. 优先级

| 优先级 | 含义 | 处理 |
|---|---|---|
| P0 | 阻塞课程核心交互，无替代 | 本迭代必须解决（灰盒或资产） |
| P1 | 影响体验/美术完整度，有临时方案 | 下一迭代 |
| P2 | 增强项 | 有空再做 |
| P3 | 可选装饰 | 不进排期 |

## 5. 许可政策

1. 只接受 CC0-1.0 或明确书面商用许可。
2. 不接受“CC-BY 但署名信息不明”“教育用途”“网上免费下载”这类模糊许可。
3. 不自动下载网络模型；MAR 只描述需求，采购/制作由人确认。
4. 新资产入库前必须写 `license`、`source`、`licensePath`，并通过索引校验。
5. 不得把 MAR 的占位几何标记为 `approved`；占位状态用 `provisional`，并在场景里可替换。

## 6. 与索引的关系

- MAR 不写入 `asset-index.json`；索引只收录真实存在的 GLB。
- MAR 的 `nearestExisting` 必须能在索引中找到；分值来自 `asset_query.py` 的 `requirement_score` 或 `search`。
- MAR 的 `blocking=true` 时，组合结果必须保留 `missing` 项，不能静默替换。
- 资产交付后：重建索引 → 更新 MAR 状态为 `fulfilled` → 在课程配方中替换 assetId → 重跑查询示例。

## 7. 两个真实课程的 MAR

| 课程 | 文件 | 请求 |
|---|---|---|
| 大学物理 · 力学实验 | `missing-asset-requests/physics-lab-mechanics.json` | 力学轨道/滑轮组、教师讲台、黑板/白板 |
| 大学线性代数 · 矩阵的秩 | `missing-asset-requests/matrix-rank-equation-clinic.json` | 矩阵演示台、增广诊断台、可逆性棱镜、主元墙、屋顶/玻璃顶、标牌 |

矩阵课程旧 `MissingAssets.json` 的 26 条中，草地、路径、水、树、岩石、断崖已被 138 件库满足；6 个通用角色只覆盖通用原型，命名 NPC 的专属造型仍未满足；矩阵专用设备、屋顶、标牌、天空盒、音频、VFX、UI 仍缺。新 MAR 只保留仍缺项，并引用旧 requestId 作为血缘（如 `edu.matrix-console-01`）。

## 8. 禁止事项

- 禁止引用不存在的 `filePath`、`previewPath`、`licensePath`。
- 禁止把网络图片/模型直接放进 `assets/approved`。
- 禁止用 `assets/manifest/asset-manifest.json`（旧 54 件）冒充 138 件库。
- 禁止把 `needs-style-review` 角色当 approved 交付。
- 禁止在 MAR 里写“随便找一个类似模型”；必须写尺寸、功能、预算、验收标准。

## 9. 验收清单

- [ ] 已查索引、旧 missing-assets、课程 MissingAssets、现有 MAR。
- [ ] 四步升级都试过，`fallbackTried` 有记录。
- [ ] `nearestExisting` 的 assetId 真实存在。
- [ ] 尺寸/原点/朝向/预算/许可/验收标准齐全。
- [ ] `blocking` 与 `priority` 一致。
- [ ] 没有重复 requestId。
- [ ] 资产交付后能重建索引并替换。
