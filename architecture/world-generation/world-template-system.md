# World Grammar 与 Biome 体系

> 版本：1.0.0  
> 核心立场：**模板提供空间语法与设计约束，不提供固定地图。** 同一 Grammar 在不同教学内容下必须长出不同的区域结构。

## 0. 四层区分

| 层 | 决定什么 | 不决定什么 | 变更频率 |
|---|---|---|---|
| **World Grammar** | 空间隐喻、拓扑、区域角色、尺度、主路规则、地标策略 | 具体坐标、具体建筑、具体题目 | 低（版本化） |
| **Biome** | 材质、调色、地面、植被/道具词汇、天空/雾、环境音 | 区域数量、任务链、教学法 | 低–中 |
| **Layout Template** | 槽位规则（entry/hub/cluster/climax）、求解器参数 | 固定多边形、固定坐标 | 中 |
| **Scene Kit** | 现有 15 种局部场景语法与 7–9 件套资产 | 宏观世界结构 | 高（资产驱动） |

四层的关系：

```text
World Grammar（怎么组织空间）
   × Biome（空间看起来/听起来像什么）
   × Layout Template（放几个槽、怎么连）
   × Scene Kit（局部用什么资产）
   → WorldLayout（这一章的具体地图）
```

> `Scene Kit` 直接复用 `world-design-app` 现有 15 种 `grammar`（workshop / laboratory / archive / district / museum / studio / training-ground / job-site / debate-hall / observatory / memory-palace / spiral-tower / bazaar / theater / archipelago）。本文的 `World Grammar` 是更上一层的宏观语法，不替代它们。

---

## 1. 为什么需要 World Grammar

没有 Grammar，会出现三种坏世界：

1. **每门课都是同一张校园**：换皮不换结构，教学与空间脱节。
2. **每个世界都从零发明空间**：LLM 每次自由发挥，不可校验、不可复用、资产不匹配。
3. **模板变成固定地图**：所有物理课都走同一条走廊，所有线性代数都住同一座塔。

Grammar 的作用是**约束空间修辞**，不是规定平面图。它回答：

- 这个世界靠什么组织方向？（中庭、主路、环线、层叠、节点图）
- 哪些区域角色必须存在？（入口、枢纽、教学簇、终审）
- 主路多宽、走多久、能有多少支路？
- 地标应该出现在哪里？
- 哪些资产 kit 与这个语法兼容？

---

## 2. World Grammar Schema

```ts
interface WorldGrammar {
  grammarId: string;                 // grammar.laboratory
  version: string;                   // 1.0.0
  displayName: string;
  spatialMetaphor: string;           // 一句话空间隐喻
  scaleProfile: {
    minPlayableSqM: number;          // 4000
    maxPlayableSqM: number;          // 16000
    regionCount: [number, number];   // [5, 9]
    verticalRangeM: [number, number];// [0, 12]
  };
  topology: {
    allowed: Array<"hub-spoke" | "linear" | "ring" | "radial" | "graph" | "layered" | "archipelago" | "organic">;
    preferred: string;
    entryCount: 1;
    hubDegree: [number, number];     // [3, 5]
    loopRatio: [number, number];     // [0.2, 0.6]
  };
  slots: {
    entry: 1;
    hub: 1;
    teaching: [number, number];       // [3, 5]
    climax: 1;
    optional: [number, number];       // [0, 2]
  };
  pathPolicy: {
    mainWidthM: [number, number];     // [6, 8]
    branchWidthM: [number, number];   // [3.5, 5]
    maxWalkMinutes: number;           // 8
    maxMainPathShare: number;         // 0.35（主路占可玩面积比例上限）
  };
  landmarkPolicy: {
    min: number;                      // 1
    max: number;                      // 3
    visibleFromHub: boolean;
    mustEncodeConcept: boolean;       // 地标要承载一个核心概念
  };
  assetVocabulary: {
    worldKits: string[];              // ["laboratory","workshop","observatory"]
    forbiddenKits: string[];          // ["fantasy-castle"]
    biomeWhitelist: string[];         // ["biome.industrial-basin","biome.open-field"]
  };
  lightingMood: {
    key: "neutral-day" | "overcast" | "warm-dusk" | "cold-night" | "abstract";
    fog: "none" | "linear" | "exponential";
    paletteRole: string;              // 引用 style-profile 的材质角色
  };
  validationOverrides: Record<string, number | string | boolean>;
}
```

**硬规则**：

- Grammar 文件里不得出现 `position`、`polygon`、`size` 的具体数值组合。
- Grammar 不得引用具体 `assetId`，只能引用 `kit` 与 `category`。
- Grammar 的区域数、拓扑、主路规则必须能被 Validator 读取，而不是只写在文档里。

> `scaleProfile` 与 `pathPolicy` 里的数值是默认范围；每个 Grammar 可以覆盖，具体以第 3 节表格为准（例如 `abstract-world` 的区域数是 4–6，`space-station` 的舱段宽度是 4–6 m）。

---

## 3. 八个 World Grammar

| Grammar | 空间隐喻 | 首选拓扑 | 区域数 | 垂直性 | 最适合 |
|---|---|---|---:|---|---|
| `grammar.academy` | 学院/研究园区：中庭、回廊、院落 | hub-spoke + loop | 5–9 | 低–中 | 概念展陈、讲座、多设施课程 |
| `grammar.laboratory` | 实验场：测试台、舱室、管线 | hub-spoke / linear | 5–7 | 中 | 物理、化学、工程、验证型学习 |
| `grammar.historic-city` | 历史城：街巷、广场、城门 | organic grid + loop | 6–9 | 低 | 历史、文学、法律、案例叙事 |
| `grammar.industrial-district` | 工业区：厂房、管廊、铁路 | linear + loop | 5–8 | 高 | 工序、制造、职业训练、系统流程 |
| `grammar.nature-world` | 自然：盆地、山脊、河谷 | organic / archipelago | 4–7 | 高 | 生物、地理、环境、观察型学习 |
| `grammar.digital-world` | 数字：节点、电路、数据流 | graph / ring | 5–8 | 中 | 编程、算法、网络、数据结构 |
| `grammar.abstract-world` | 抽象：浮岛、几何体、光谱 | radial / layered | 4–6 | 高 | 数学、逻辑、抽象结构 |
| `grammar.space-station` | 空间站：环舱、对接、气闸 | ring / linear | 5–7 | 中 | 天文、航天、系统集成、隔离实验 |

### 3.1 Academy

- **空间隐喻**：一座建在山谷/盆地里的学院，入口是门厅，中心是广场，教学设施沿回廊分布。
- **拓扑**：hub-spoke 为主，允许一条回环连接两个教学簇，避免走回头路。
- **区域类型**：entry、hub、3–5 个 teaching cluster、1 个 climax；optional 可以是花园/档案角。
- **地标**：hub 中央的纪念性构筑物，必须编码一个核心概念（例如「主元方尖碑」）。
- **约束**：主路 7 m；建筑高度不超过 11 m；hub 到最远教学簇步行 ≤ 90 s。
- **典型 kit**：museum、archive、laboratory、theater、observatory。

### 3.2 Laboratory

- **空间隐喻**：一片退役/在用的实验场，入口是计量门厅，中心是矢量广场，四周是实验台、轨道、测试舱。
- **拓扑**：hub-spoke 或 linear；实验设施沿主路串联，允许一条检修环路。
- **区域类型**：entry、hub、3–5 个 teaching cluster、1 个 climax；optional 是野外观察点/废弃测试台。
- **地标**：hub 的测量基准物（方尖碑、标尺塔、共振环），必须能被玩家读数。
- **约束**：主路 7 m；实验设备周围留 2 m 安全区；轨道/传送带可跨越主路但不得阻断。
- **典型 kit**：laboratory、workshop、training-ground、observatory。

### 3.3 Historical City

- **空间隐喻**：一座有城墙/城门/街巷的旧城，广场是信息交换点，建筑是档案、议事厅、剧场。
- **拓扑**：有机网格 + 环路；允许两条主街交叉，但必须有一个明确的中心广场。
- **区域类型**：entry（城门）、hub（广场）、4–6 个 teaching cluster、1 个 climax（市政厅/钟楼）。
- **地标**：钟楼、纪念碑、城门；地标要能标示「时间/因果/证据」中的至少一个。
- **约束**：街巷宽度 5–8 m；建筑贴线率 ≥ 60%；避免出现现代玻璃幕墙。
- **典型 kit**：archive、museum、district、theater、debate-hall。

### 3.4 Industrial District

- **空间隐喻**：厂房、管廊、铁路、传送带组成的生产/检修区；玩家沿工序前进。
- **拓扑**：linear 为主，允许一条环形检修线；垂直方向可用平台/楼梯/升降机。
- **区域类型**：entry（门禁/更衣）、hub（调度室）、4–6 个 teaching cluster（工位/产线）、1 个 climax（总控室）。
- **地标**：烟囱、冷却塔、总控塔；地标要能标示「流程/顺序/瓶颈」。
- **约束**：主路 6–8 m；危险区有围栏/警戒色；垂直高差 ≤ 6 m 每段。
- **典型 kit**：workshop、job-site、training-ground、laboratory。

### 3.5 Nature World

- **空间隐喻**：盆地、山脊、河谷、海岸；教学点像观测站/营地散布在自然中。
- **拓扑**：有机网络 / 群岛；主路是山脊或河谷，支路是观察小径。
- **区域类型**：entry（营地/渡口）、hub（观景台）、3–5 个 teaching cluster、1 个 climax（山顶/源头）。
- **地标**：巨树、瀑布、山峰、化石层；地标要能标示「尺度/演化/系统」。
- **约束**：坡度 ≤ 30°；主路宽度 5–7 m；不得让玩家在无参照的旷野里迷路，需视线锚点。
- **典型 kit**：observatory、training-ground、archipelago、museum（自然史）。

### 3.6 Digital World

- **空间隐喻**：节点、连线、数据流、电路板；玩家在抽象网络中移动。
- **拓扑**：graph / ring；节点是区域，边是数据通路；允许传送。
- **区域类型**：entry（接口）、hub（路由/交换机）、4–6 个 teaching cluster（节点）、1 个 climax（核心/根节点）。
- **地标**：中央处理器、根节点、数据瀑布；地标要能标示「连接/层级/依赖」。
- **约束**：路径宽度 4–6 m；节点间距离可不对称；必须有回环，避免单向死路。
- **典型 kit**：studio、observatory、spiral-tower、laboratory。

### 3.7 Abstract World

- **空间隐喻**：浮岛、几何体、光谱、维度切片；空间本身就是概念。
- **拓扑**：radial / layered；中心是定义/公理，外层是推论/应用。
- **区域类型**：entry（边界）、hub（中心公理）、3–5 个 teaching cluster（维度/层）、1 个 climax（统一/证明）。
- **地标**：巨大的几何体、光谱环、矩阵框；地标必须直接编码一个数学对象。
- **约束**：垂直层差 3–8 m；路径可以是桥/光带；避免写实植被。
- **典型 kit**：museum、memory-palace、spiral-tower、observatory。

### 3.8 Space Station

- **空间隐喻**：环舱、对接舱、气闸、观察窗；每个模块是一个实验/教学单元。
- **拓扑**：ring / linear；气闸是门禁，环舱是回环。
- **区域类型**：entry（对接舱）、hub（中央环）、4–6 个 teaching cluster（实验舱）、1 个 climax（指挥舱/观测舱）。
- **地标**：反应堆、观测窗、对接环；地标要能标示「隔离/循环/资源」。
- **约束**：舱段宽度 4–6 m；气闸成对；必须有紧急回环；外部是星空/行星。
- **典型 kit**：laboratory、observatory、workshop、studio。

---

## 4. Biome 体系

Biome 是 Grammar 的「材质与氛围层」。它不改拓扑，只改外观、地面、道具词汇、天空、雾、环境音。

| Biome | 调色 | 地面 | 道具词汇 | 天空/雾 | 兼容 Grammar |
|---|---|---|---|---|---|
| `biome.campus-green` | 象牙、青绿、暖木 | 石铺、草地、砾石 | 长椅、灯柱、树篱、指示牌 | 明亮渐变、轻雾 | academy、nature、historic |
| `biome.industrial-basin` | 灰钢、锈橙、青绿玻璃 | 混凝土、钢板、碎石 | 管线、阀门、护栏、警示牌 | 阴天、薄雾 | laboratory、industrial、space-station |
| `biome.historic-quarter` | 米黄石、深棕木、黄铜 | 石板、砖、夯土 | 拱门、旗帜、摊位、铭牌 | 暖黄昏、无雾 | historic、academy、theater |
| `biome.open-field` | 草绿、土黄、天蓝 | 草地、土路、岩层 | 观测桩、风向标、围栏、帐篷 | 晴朗、远雾 | nature、laboratory、academy |
| `biome.orbital` | 冷白、深蓝、青绿光 | 金属格栅、舱板 | 舱门、管线、屏幕、扶手 | 星空、无雾 | space-station、digital、laboratory |
| `biome.abstract-void` | 黑/白/金、光谱色 | 浮台、光面、网格 | 几何体、光带、悬浮碑 | 纯色/渐变、体积光 | abstract、digital、academy |
| `biome.arid-canyon` | 赭红、沙金、暗绿 | 砂岩、沙地、干河床 | 岩柱、栈道、风蚀拱、水窖 | 烈日、热雾 | nature、historic、industrial |

### Grammar × Biome 矩阵

|  | campus-green | industrial-basin | historic-quarter | open-field | orbital | abstract-void | arid-canyon |
|---|---|---|---|---|---|---|---|
| academy | ✓ | △ | ✓ | ✓ | — | △ | △ |
| laboratory | △ | ✓ | — | ✓ | △ | — | △ |
| historic-city | ✓ | △ | ✓ | — | — | — | ✓ |
| industrial-district | — | ✓ | △ | △ | △ | — | ✓ |
| nature-world | ✓ | — | — | ✓ | — | — | ✓ |
| digital-world | — | △ | — | — | ✓ | ✓ | — |
| abstract-world | △ | — | — | — | ✓ | ✓ | — |
| space-station | — | ✓ | — | — | ✓ | △ | — |

`✓` 推荐；`△` 允许但需说明；`—` 禁止（Validator 直接拒绝）。

---

## 5. Slot Grammar：模板的真正内容

模板不是一张图，而是一组**槽位与关系**：

```text
[entry] ──主路── [hub] ──主路── [teaching A]
                    ├──主路── [teaching B]
                    ├──支路── [teaching C]
                    └──环路── [optional]
                                 │
                          [climax] ← 必须从 hub 或 teaching 主路可达
```

### 槽位规则

| 槽位 | 数量 | 必须 | 规则 |
|---|---:|---|---|
| `entry` | 1 | 是 | 出生点、教学导入、第一个 NPC；不承载新 KP |
| `hub` | 1 | 是 | 方向枢纽、地图碑、地标；连接 3–5 个区域 |
| `teaching` | 3–5 | 是 | 每簇 1–2 个 KP；至少 1 个主活动 + 1 个评估 |
| `climax` | 1 | 是 | 终审/综合；覆盖全部 KP；无提示或低提示 |
| `optional` | 0–2 | 否 | 探索、支线、补充证据；不得阻断主线 |
| `link` | 若干 | 是 | 主路/支路/环路/传送门；由 `mod.core` 或 `mod.link.*` 拥有 |

### 区域数量公式

```text
regionCount = 1 (entry) + 1 (hub) + teachingCount + 1 (climax) + optionalCount
teachingCount = clamp(ceil(kpCount / 1.5), 3, 5)
```

例：6 个 KP → `ceil(6/1.5)=4` 个教学簇 → 7 个区域 + 0–2 optional。

> 公式是默认展开；Grammar 的 `regionBudget` 是硬上限。超出时先合并 optional，再合并 entry/hub，最后把末端教学簇并入 climax；合并后角色覆盖与教学映射仍须通过 V3。化学示例把反应台与滴定台合并为 1 个教学簇，所以是 6 区域。已有 rank 7 区域是历史基线，不按公式重算；扩展时只校验 `regionBudget`。

### 连接规则

- 主路必须从 `entry` 经 `hub` 到 `climax`，不得中断。
- 每个 `teaching` 至少有一条主路或支路连接；不得只靠传送门。
- `optional` 必须挂在主路/支路上，不得成为唯一通道。
- 环路比例 0.2–0.6：太低会走回头路，太高会失去方向感。
- 传送门只用于「室内/独立场景」，不用于跳过主路。

---

## 6. 从教学到 Grammar 的选择规则

### 6.1 知识形态亲和度

| 知识形态 | 高亲和 Grammar | 原因 |
|---|---|---|
| `relation`（关系/因果） | museum、observatory、abstract-world、nature-world | 需要对照、观察、尺度 |
| `procedure`（流程/工序） | laboratory、workshop、industrial-district、training-ground | 需要按步骤操作 |
| `structure`（结构/组成） | laboratory、digital-world、space-station、studio | 需要拆装、连接、系统 |
| `narrative`（叙事/案例） | historic-city、theater、archive、district | 需要场景、角色、证据 |
| `attitude`（立场/伦理） | debate-hall、theater、historic-city | 需要选择、辩论、后果 |
| `concept`（定义/抽象） | abstract-world、academy、museum | 需要空间化抽象关系 |

> 这张表是**亲和度**，不是硬绑定。物理可以是 laboratory，也可以是 nature-world 或 space-station；决定权在教学内容与教学法。

### 6.2 教学法亲和度

| 主教学法 | 高亲和 Grammar |
|---|---|
| `deep-interactive` | laboratory、industrial-district、digital-world |
| `case-based` | historic-city、archive、district |
| `project-based` | studio、industrial-district、workshop |
| `drill-practice` | training-ground、spiral-tower |
| `narrative-inquiry` | theater、historic-city、nature-world |
| `socratic-dialogue` | academy、museum、abstract-world |

### 6.3 评分公式

```text
score =
  0.35 * knowledgeAffinity
+ 0.25 * pedagogyAffinity
+ 0.15 * durationFit
+ 0.15 * audienceFit
+ 0.10 * assetCoverage
```

- `durationFit`：区域数/步行时间是否落在时长预算内。
- `audienceFit`：K12 偏 academy/nature；本科偏 laboratory/abstract；职业偏 industrial。
- `assetCoverage`：该 Grammar 的 worldKits 是否有 ≥ 7 件可用资产。

### 6.4 决策流程

```text
规则引擎取 top-3
 → 若 top1 - top2 ≥ 0.08：直接选 top1（0 LLM）
 → 若 < 0.08：调用一次小模型，只给 3 个候选 + 各自 1 行理由
 → 小模型只能选候选之一，不能发明新 Grammar
 → 输出 {grammarId, biomeId, rationale ≤ 40 字, confidence}
```

**默认兜底**：任何异常都选规则第一名；不因模型失败阻塞生成。

---

## 7. 布局生成：从图到地图

Agent C 只给区域图和尺寸类/距离类；以下全部由 `LayoutSolver` 程序完成。

### 7.1 步骤

1. **面积分配**：按 `sizeClass` 给每个区域分配目标面积（S 400–800 m²、M 800–1600 m²、L 1600–3000 m²）。
2. **拓扑选择**：按 Grammar 的 `preferred` 和区域数选 hub-spoke / linear / ring；若区域数 > 7，优先 hub-spoke。
3. **图布局**：力导向算法把区域图铺在平面上，边长为 `distanceClass` 对应的目标距离（near 20–35 m、mid 35–60 m、far 60–90 m）。
4. **扇区分配**：以 hub 为中心，按邻接关系分配角度扇区，避免边交叉。
5. **多边形打包**：用矩形/简单多边形表示区域，4 m 网格对齐，最小间距 6 m；冲突时按优先级（entry > hub > teaching > optional）推挤。
6. **路径寻路**：主路优先 A*，宽度 7 m；支路 4–5 m；环路 3.5–4 m；路径不得穿过建筑 footprint。
7. **建筑与锚点**：建筑 footprint 预留，入口朝向路径；传送门成对；出生点距入口 2–4 m；NPC 站在路径节点 1.5–3 m 内。
8. **确定性收尾**：`seed = sha256(chapterId + planHash)`；最多 200 次迭代；失败则降级拓扑（ring → hub-spoke → linear），仍失败则缩小 `sizeClass`。

### 7.2 输出 `WorldLayout`

```json
{
  "layoutVersion": "1.0",
  "worldId": "world.force-field",
  "seed": "sha256:...",
  "bounds": {"x": [-48, 48], "z": [-48, 48], "y": [0, 12]},
  "regions": [
    {"regionId": "region.vector-plaza", "polygon": [[-12, -8], [12, -8], [12, 12], [-12, 12]], "areaSqM": 480}
  ],
  "paths": [
    {"pathId": "path.main-north", "points": [[0, 12], [0, 26]], "width": 7, "kind": "main"}
  ],
  "buildings": [
    {"buildingId": "building.fbd-lab", "footprint": [[18, 2], [34, 2], [34, 16], [18, 16]], "entrance": [26, 2]}
  ],
  "anchors": {
    "spawn": {"regionId": "region.calibration-gate", "position": [0, 0, 40]},
    "portals": [{"portalId": "portal.fbd-entry", "position": [26, 0, 2]}]
  }
}
```

> `WorldLayout` 是程序产物，可被 Validator 直接检查；它不进入 LLM Prompt。

---

## 8. 反固定地图保证

| # | 机制 | 做法 | 验证 |
|---|---|---|---|
| 1 | Grammar 无坐标 | Schema 禁止 `position/polygon/size` 具体值 | Schema 校验 |
| 2 | 槽位随 KP 数变化 | `teachingCount = clamp(ceil(kp/1.5),3,5)` | 区域数检查 |
| 3 | 拓扑由内容选 | 按区域数、邻接密度、时长选拓扑 | 拓扑与区域数匹配 |
| 4 | 求解器种子 | `seed = sha256(chapterId + planHash)` | 同章可复现，不同章不同 |
| 5 | 区域命名来自 KP | C 用 KP/主题命名，不用「区域 A/B/C」 | 命名重复率检查 |
| 6 | 世界签名去重 | 区域数、边数、度分布、环路数、主路长度比、垂直范围、面积分布 → 特征向量；同 Grammar 余弦距离 < 0.30 拒绝 | 签名检查 |

### 同一 Grammar，两个不同世界

| 维度 | 物理·力场（laboratory） | 化学·反应场（laboratory） |
|---|---|---|
| KP 数 | 6 | 5 |
| 区域数 | 7 | 6 |
| 拓扑 | hub-spoke + linear | ring + hub |
| 主路长度 | 95 m | 120 m |
| 教学簇 | 受力台、惯性轨道、作用反作用厅、系统塔 | 反应台、滴定台、安全舱 |
| 地标 | 合力方尖碑 | 元素周期环 |
| 垂直范围 | 0–12 m | 0–4 m |
| 环路数 | 1 | 2 |
| 签名距离 | — | 0.71（> 0.30 阈值，视为不同世界） |

> 同一个 `grammar.laboratory` 可以长出完全不同的结构；如果两个世界的签名距离 < 0.30，Validator 会要求 C 重新规划，而不是接受「换皮」。

---

## 9. 模板版本与扩展

| 变更 | 版本 | 影响 |
|---|---|---|
| 新增 Grammar | minor | 新世界可用；旧世界不变 |
| 修改拓扑/槽位约束 | minor/major | 只影响新生成；旧世界按 `grammarId@version` 冻结 |
| 修改 Biome 调色 | patch | 可热更新；需重编译 Bundle |
| 修改 Scene Kit | patch | Agent D 重新匹配；不影响布局 |
| 删除 Grammar | major | 旧世界保留，不再新建 |

- `CourseWorldManifest.identity.macroGrammar` 记录 `grammarId@version`。
- Grammar 变更不自动重生成旧世界；只有显式 `modify-region` 补丁才应用新版本。
- 缓存键包含 `grammarVersion`；升级即失效对应阶段。

---

## 10. 示例

### 10.1 物理·力场

- `grammar.laboratory` + `biome.industrial-basin`。
- 7 区域：计量门厅（entry）→ 矢量广场（hub）→ 受力分析台 / 惯性轨道 / 作用反作用厅 / 系统实验塔（teaching）→ 力场核心（climax）。
- 主路 7 m，支路 4–5 m，1 条环路；入口到核心约 25 s（按 walkSpeed 4.5 m/s，含门禁停留约 1 分钟）。
- 地标：合力方尖碑（hub）、四根定律柱（climax）。

### 10.2 线性代数·秩域

- 既有世界归类为 `grammar.academy` + `biome.historic-quarter`，仅用于后续扩展的兼容性判断，**不改动现有 7 区域**。
- 新章节「特征值与特征向量」以 `grammar.academy@1.x` + `biome.abstract-void` 的边缘区域扩展：谱塔、特征花园。
- 扩展区域沿用 academy 的主路/回廊语法，但材质转为光谱/浮台，表示「从秩的盆地进入谱的世界」。

---

## 11. 验收清单

- [ ] Grammar 文件不含具体坐标、具体 assetId。
- [ ] 8 个 Grammar 都有 `scaleProfile/topology/slots/pathPolicy/landmarkPolicy/assetVocabulary`。
- [ ] 同一 Grammar 的两个世界签名距离 ≥ 0.30。
- [ ] 每个区域的 `teachingCount` 与 KP 数匹配。
- [ ] Biome 与 Grammar 的组合在矩阵中为 ✓ 或 △。
- [ ] 主路从 entry 到 climax 连续，宽度符合 Grammar。
- [ ] 布局由求解器生成，C 的 `WorldPlan` 不含坐标。
