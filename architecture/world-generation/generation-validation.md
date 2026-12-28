# 生成验证

> 版本：1.0.0  
> 目标：在发布前证明世界**可加载、可走通、可教学、可完成、可回滚**。验证输出机器可读的 `ValidationReport`，不是一段评语。

## 0. 两条原则

1. **硬检查不调用 LLM**：Schema、引用、空间、教学覆盖、任务 DAG、资产、性能、幂等全部程序化；同一输入必须得到同一报告。
2. **先便宜后昂贵**：先跑 Schema/引用/资产，再跑空间/教学/任务，最后才跑可选语义抽查。fatal 可提前终止；非 fatal 收集完整报告。
3. **基线豁免**：`world.rank-basin` v1.0.0 是既有 1.0 合同，不含 `altText`/`hintLadder` 字段；V3-06、V3-09 对它只记 `info`，不作为 minor/fatal。新增模块和 2.0 世界必须满足。

---

## 1. 验证架构

```text
WorldSpec / WorldPatch
        │
        ▼
[V0 Schema] → [V1 引用] → [V5 资产] → [V2 空间]
        → [V3 教学映射] → [V4 任务逻辑] → [V6 性能]
        → [V7 幂等/确定性] → [V8 语义抽查（可选）]
        │
        ▼
ValidationReport → 修复路由 → 重生成 / 降级 / 发布
```

| 层 | 检查对象 | 实现 | 是否 LLM | 阻断发布 |
|---|---|---|---|---|
| V0 Schema | 顶层字段、类型、枚举、ID 格式 | JSON Schema | 否 | fatal 阻断 |
| V1 引用 | ID 唯一、引用存在、无孤儿 | 哈希表 + 图遍历 | 否 | fatal 阻断 |
| V2 空间 | 多边形、路径、可达、坡度、门户 | 计算几何 + A* | 否 | fatal 阻断 |
| V3 教学 | KP/目标/误解/评估/多样性 | 覆盖矩阵 + 规则 | 否 | fatal 阻断 |
| V4 任务 | DAG、门禁、完成条件、奖励 | 拓扑排序 + 闭包 | 否 | fatal 阻断 |
| V5 资产 | 存在、尺寸、kit、许可、预算 | 索引查询 | 否 | fatal 阻断 |
| V6 性能 | draw call、三角面、纹理、加载 | 求和 + 阈值 | 否 | major 阻断 |
| V7 幂等 | 哈希、重复应用、版本、迁移 | 重算 + dry-run | 否 | fatal 阻断 |
| V8 语义 | 主题一致、年龄适配、答案泄露 | 小模型抽样 | 是，可选 | 仅安全/许可阻断 |

---

## 2. 规则目录

### 2.1 V0 Schema

| ID | 检查 | 严重度 | 失败示例 | 修复 owner |
|---|---|---|---|---|
| V0-01 | 必填顶层字段齐全（29 个运行时字段） | fatal | 缺 `assessmentPlan` | compiler |
| V0-02 | 通过 JSON Schema | fatal | `bounds.x` 不是两元素数组 | compiler |
| V0-03 | 枚举值合法 | fatal | `region.type = "tutorial"`（未定义） | compiler |
| V0-04 | ID 符合 `schema-common` 模式 | fatal | `region.Spectral Tower` | compiler |
| V0-05 | 数组按 ID 稳定排序（1.0 基线按源文件字节，不重排） | minor | `regions[]` 顺序随机 | compiler |
| V0-06 | 数值单位/范围合法 | fatal | `path.width = -5` | compiler |

### 2.2 V1 引用完整性

| ID | 检查 | 严重度 | 失败示例 | 修复 owner |
|---|---|---|---|---|
| V1-01 | 同类型 ID 唯一 | fatal | 两个 `region.spectral-tower` | compiler |
| V1-02 | 所有引用可解析 | fatal | `quest.buildingId = building.missing` | compiler |
| V1-03 | 无孤儿对象 | major | 一个 interactable 不属于任何区域 | agent-c |
| V1-04 | 传送门成对 | fatal | `portal.a` 的 `exitPortalId` 指向不存在 | agent-c |
| V1-05 | 出生点存在且唯一 | fatal | `spawn.player.start` 缺失 | agent-c |
| V1-06 | `assetReferences` 只引用 manifest 中存在的资产；缺失项进 `missingAssets` | fatal | `assetRef = env.unknown` 且未声明 missing | agent-d |
| V1-07 | learningMapping 的 `regionIds[]`（或 1.0 单值 `worldRegionId`/`regionId`）指向已知区域/室内 | fatal | 映射到 `region.removed` | compiler |
| V1-08 | quest → activity → interactable 链完整 | fatal | 任务没有可交互对象 | agent-b/c |

### 2.3 V2 空间

| ID | 检查 | 严重度 | 失败示例 | 修复 owner |
|---|---|---|---|---|
| V2-01 | 区域多边形简单、不自交 | fatal | 多边形边交叉 | agent-c |
| V2-02 | 区域面积在 sizeClass 范围 | major | S 区 2400 m² | agent-c |
| V2-03 | 区域不重叠，除非声明垂直分隔 | fatal | 两个教学区压在一起 | agent-c |
| V2-04 | 路径图连通所有区域 | fatal | 特征花园无路可达 | agent-c |
| V2-05 | entry→hub→climax 主路连续、宽 ≥5 m | fatal | 主路被建筑截断 | agent-c |
| V2-06 | 每个 interactable/NPC/建筑入口距路径 ≤6 m（超过记 minor，不阻断） | minor | NPC 站在 12 m 外的空地上 | agent-c |
| V2-07 | 传送门成对、出口偏移合法 | fatal | 出口在墙里 | agent-c |
| V2-08 | 坡度 ≤30°、台阶 ≤0.4 m | major | 桥面 45° | agent-c |
| V2-09 | 建筑 footprint 不压主路 | fatal | 展厅横跨主路 | agent-c |
| V2-10 | hub 能看到至少 1 个地标 | minor | 地标被建筑挡住 | agent-c |
| V2-11 | 入口到终审步行 ≤ 25% 课时 | major | 90 分钟课走 30 分钟 | agent-c |
| V2-12 | 区域密度在预算内 | minor | 每 100 m² 放 12 个交互物 | agent-c |
| V2-13 | 无不可达孤岛 | fatal | 一个区域只有装饰没有路 | agent-c |

### 2.4 V3 教学映射

| ID | 检查 | 严重度 | 失败示例 | 修复 owner |
|---|---|---|---|---|
| V3-01 | 每个 KP 有实体 + 交互 + 评估 | fatal | `kp.eigenvalue` 只有展板 | agent-a/b/c |
| V3-02 | 每个目标被至少一个任务/评估覆盖 | fatal | `goal.2` 无评估 | agent-b |
| V3-03 | 每个误解有可触发的失败路径 | major | 误解只写在提示里 | agent-b/c |
| V3-04 | 评估类型/门禁匹配蓝图 | fatal | 蓝图要求 gate，实际 quiz | agent-b |
| V3-05 | 交互多样性：相邻不重复，单原语 ≤30% | major | 连续 3 个选择题 | agent-b/c |
| V3-06 | 每个新生成交互有 ≥3 层提示（1.0 基线豁免） | major | 只有「再试一次」 | agent-b |
| V3-07 | 课时在目标 ±20% | minor | 90 分钟课设计成 150 分钟 | agent-a/b |
| V3-08 | Bloom 层级与任务动作匹配 | major | 目标 apply，任务只要求记忆 | agent-b |
| V3-09 | 新生成实体有 `altText`（1.0 基线豁免） | minor | 装饰物无无障碍文本 | compiler |
| V3-10 | 对话不泄露评估答案 | major | NPC 直接说选项 B | agent-b/c |

### 2.5 V4 任务逻辑

| ID | 检查 | 严重度 | 失败示例 | 修复 owner |
|---|---|---|---|---|
| V4-01 | 任务 DAG 无环 | fatal | Q2 依赖 Q3，Q3 依赖 Q2 | agent-b |
| V4-02 | 所有前置可满足 | fatal | 门禁要求未定义 flag | agent-b |
| V4-03 | 无死锁门禁 | fatal | 门外任务需要门内证据 | agent-b/c |
| V4-04 | 每个任务有完成条件与奖励 | major | 任务完成无状态变化 | agent-b |
| V4-05 | 老玩家门禁 `open-if-prerequisite-met` | fatal | 新章节把老玩家锁在门外 | compiler |
| V4-06 | 任务标记可达 | major | 标记在不可行走区域 | agent-c |
| V4-07 | 无孤儿 activity/object | major | 交互物不绑定任何任务 | compiler |
| V4-08 | 任务链长度在课时内 | minor | 12 个主线任务 | agent-b |

### 2.6 V5 资产

| ID | 检查 | 严重度 | 失败示例 | 修复 owner |
|---|---|---|---|---|
| V5-01 | `assetReferences` 的 assetId 必须存在于 manifest；`missingAssets` 只记录缺口 | fatal | `assetReferences` 指向不存在 ID | agent-d |
| V5-02 | 资产尺寸与实体 footprint 兼容 | major | 6 m 塔塞进 3 m 房间 | agent-d |
| V5-03 | kit 与 Grammar 兼容 | major | 实验室用城堡 kit | agent-d |
| V5-04 | 许可允许分发 | fatal | 版权不明资产 | agent-d / human |
| V5-05 | 三角面/draw call 在预算内 | major | 单资产 8k 面 | agent-d |
| V5-06 | 远景资产有 LOD | minor | far 层高模 | agent-d |
| V5-07 | 纹理内存 ≤40 MB | major | 4 张 4K 贴图 | agent-d |
| V5-08 | assetRef 不含路径/URL | fatal | `res://...` 写进资产引用 | compiler |

### 2.7 V6 性能

| ID | 检查 | 严重度 | 失败示例 | 修复 owner |
|---|---|---|---|---|
| V6-01 | 可见 draw call ≤250 | major | 室外 320 | agent-c/d |
| V6-02 | 三角面 ≤150k | major | 210k | agent-d |
| V6-03 | 纹理内存 ≤40 MB | major | 58 MB | agent-d |
| V6-04 | 目标设备加载 ≤ 预算 | minor | Web 首屏 12 s | compiler |
| V6-05 | 室内退出即卸载 | major | 三个室内同时驻留 | agent-c |

### 2.8 V7 幂等/确定性

| ID | 检查 | 严重度 | 失败示例 | 修复 owner |
|---|---|---|---|---|
| V7-01 | 同 `idempotencyKey` 产出同哈希 | fatal | 两次生成 ID 不同 | orchestrator |
| V7-02 | 同 Patch 重复 apply 为 no-op | fatal | 第二次又加了一个区域 | compiler |
| V7-03 | 数组顺序稳定 | minor | 每次编译顺序变化 | compiler |
| V7-04 | 版本单调递增 | fatal | 1.1.0 → 1.0.9 | compiler |
| V7-05 | 存档迁移 dry-run 通过 | fatal | 迁移后任务丢失 | compiler |

### 2.9 V8 语义抽查（可选）

| ID | 检查 | 严重度 | 失败示例 | 修复 owner |
|---|---|---|---|---|
| V8-01 | 主题与 KP 一致 | minor | 力学世界讲成了光学 | agent-c |
| V8-02 | 年龄/受众适配 | major | 本科内容写给小学 | agent-a/b |
| V8-03 | 不泄露答案 | major | 对话直接给选项 | agent-b/c |
| V8-04 | 命名一致 | minor | 同一 NPC 两个名字 | agent-c |
| V8-05 | 文化/安全合规 | fatal | 歧视、暴力、版权 | human |

> V8 只抽样 10–20% 的文本字段；结果作为建议。只有 V8-05 可直接阻断，且必须人工复核。

---

## 3. ValidationReport Schema

```ts
interface ValidationReport {
  reportVersion: "1.0";
  reportId: string;                  // vr.patch.la.eigen.001
  worldId: string;
  worldVersion: string;
  specHash: string;                  // sha256:...
  patchId?: string;
  status: "pass" | "pass-with-warnings" | "fail";
  summary: { fatal: number; major: number; minor: number; info: number };
  checks: Array<{
    checkId: string;                 // V2-04
    layer: "V0" | "V1" | "V2" | "V3" | "V4" | "V5" | "V6" | "V7" | "V8";
    severity: "fatal" | "major" | "minor" | "info";
    objectIds: string[];
    message: string;                 // 失败原因
    fixHint: string;                 // 可操作修复方向
    autoFixable: boolean;
    owner: "agent-a" | "agent-b" | "agent-c" | "agent-d" | "compiler" | "orchestrator" | "human";
  }>;
  repairPlan: {
    scope: string[];                 // ["mod.la.eigen"]
    owner: string;
    maxAttempts: number;
    estimatedTokens: number;
  } | null;
  gates: Record<"G0" | "G1" | "G2" | "G3" | "G4" | "G5" | "G6", "pass" | "fail" | "skipped">;
  generatedAt: string;
  rulesVersion: string;
}
```

### 示例

```json
{
  "reportVersion": "1.0",
  "reportId": "vr.patch.la.eigen.001",
  "worldId": "world.rank-basin",
  "worldVersion": "1.1.0",
  "specHash": "sha256:7c1e...",
  "patchId": "patch.la.eigen.001",
  "status": "pass-with-warnings",
  "summary": {"fatal": 0, "major": 0, "minor": 1, "info": 0},
  "checks": [
    {
      "checkId": "V2-06",
      "layer": "V2",
      "severity": "minor",
      "objectIds": ["npc.pu"],
      "message": "NPC 距最近路径节点 6.4 m，超过建议的 6 m",
      "fixHint": "把 npc.pu 向 path.spectral-bridge 移动 1 m",
      "autoFixable": true,
      "owner": "agent-c"
    }
  ],
  "repairPlan": null,
  "gates": {"G0": "pass", "G1": "pass", "G2": "pass", "G3": "pass", "G4": "pass", "G5": "pass", "G6": "pass"},
  "generatedAt": "2026-12-06T10:00:00Z",
  "rulesVersion": "1.0.0"
}
```

---

## 4. 质量门 G0–G6

| 门 | 时机 | 通过条件 | 阻断 | Owner |
|---|---|---|---|---|
| G0 | S0 之后 | 课程/章节/受众/时长齐全；预算可用 | 是 | orchestrator |
| G1 | A 之后 | LD Schema + `quality.status != fail` + 先修 DAG 无环 | 是 | agent-a |
| G2 | B 之后 | GD Schema + 机制白名单 + 任务 DAG 无环 | 是 | agent-b |
| G3 | C/布局之后 | 区域图连通、区域数在预算、主路可达 | 是 | agent-c |
| G4 | 汇编之后 | V0–V7 无 fatal；major 已修或豁免 | 是 | validator |
| G5 | Patch 之后 | base 哈希、ops、迁移 dry-run、进度防火墙 | 是 | validator |
| G6 | 编译之后 | Godot 冒烟：加载、出生、3 个任务、1 个室内、存档 | 是 | orchestrator |

**发布状态**：

- `pass`：0 fatal，0 major；可发布。
- `pass-with-warnings`：0 fatal，有 minor；可发布，UI 标注。
- `fail`：有 fatal 或未豁免 major；不得发布。

---

## 5. 修复路由与重试预算

### 5.1 路由表

| 错误前缀 | 首要 owner | 次要 owner | 处理 |
|---|---|---|---|
| V0 | compiler | — | 程序修复字段/类型；修不了回 C |
| V1 | compiler | agent-c | 补引用/删孤儿 |
| V2 | agent-c | layout solver | 重规划该区域或路径 |
| V3 | agent-a / agent-b | agent-c | 教学缺失回 A；任务/交互回 B |
| V4 | agent-b | agent-c | 重写任务链/门禁 |
| V5 | agent-d | compiler | 换资产/补请求 |
| V6 | agent-c / agent-d | — | 减密度/换低模 |
| V7 | orchestrator | compiler | 修确定性 bug，不重生成内容 |
| V8 | agent-b / agent-c | human | 改文本；安全问题人工 |

### 5.2 重试预算

| 层级 | 上限 | 说明 |
|---|---:|---|
| 单检查组 | 2 次 | 例如 V2 连续失败 2 次即降级 |
| 单阶段 | 2 次 | A/B/C 各自 |
| 单世界 | 6 次 | 所有修复合计 |
| 单次修复 token | 6k | 只带错误列表 + 目标片段 |
| 单次修复范围 | 1 个模块 | 禁止整世界重生成 |

### 5.3 修复 Prompt 的最小内容

```json
{
  "task": "repair",
  "scope": "mod.la.eigen / region.spectral-tower",
  "errors": [
    {"checkId": "V2-04", "message": "特征花园无路可达", "fixHint": "从 path.spectral-bridge 加一条 4 m 支路"}
  ],
  "constraints": ["不得修改已完成任务", "不得改 worldScale", "保持 regionId"],
  "outputSchema": "RegionPatch"
}
```

> 修复不重发整份 `WorldSpec`，只发目标区域片段 + 错误列表。这样既省 token，也避免模型「顺手改坏别处」。

### 5.4 无无限重试的保证

- 每个 owner 有独立计数器；计数器只增不减。
- 达到上限 → 进入降级阶梯，不进入下一轮。
- 降级也失败 → `status=fail`，输出报告，等待人工。
- 不存在「模型自己觉得好了就发布」的路径。

---

## 6. 降级阶梯

| 级别 | 动作 | 可接受条件 | 不可接受 |
|---|---|---|---|
| D1 | 删除 optional 区域/支线 | 主线仍完整 | 删除必学 KP |
| D2 | 缺失资产换兼容替代/占位 | 交互仍可判定 | 伪造资产存在 |
| D3 | 简化布局（少支路、拉直主路） | 可达、可教学 | 把区域压成一条走廊 |
| D4 | 减少非门禁评估 | 门禁与终审保留 | 删除 gate-check |
| D5 | 回退到同 Grammar 的已验证槽位骨架（重跑求解器，不复制坐标） | 保留 KP 与评估 | 用固定地图假装是定制世界 |
| D6 | 以 `review` 发布 | 0 fatal，有 minor | 有 fatal 仍发布 |

**永远不允许**：伪造 playable、伪造资产、跳过许可、删除必学内容、静默忽略 fatal。

---

## 7. 测试策略

### 7.1 黄金世界

| 世界 | 用途 | 断言 |
|---|---|---|
| `world.rank-basin` v1.0.0 | 兼容性基线 | 1.0 视图字节级等于 `WorldSpec-矩阵的秩.json`；哈希 `2da170f8...` |
| `world.force-field` v1.0.0 | 新课程首次生成 | 0 fatal；6/6 KP 覆盖；可达性 100% |
| `world.rank-basin` v1.1.0 | 增量补丁 | 旧 7 区域哈希不变（除 connections）；旧任务状态保留；回滚可回到 1.0.0 |

### 7.2 合同测试

- 对两个 Bundle 运行同一 `runtime-contract` 检查：必填字段、类型、ID 唯一、资产引用、learningMapping、portal 成对。
- 断言 `WorldAdapter._validate().errors == []`（warning 允许）。
- 断言两个 Bundle 都不含学科专用字段/分支。

### 7.3 属性测试

随机生成 100 个布局，断言：

- 区域不重叠；
- 路径连通；
- 主路从 entry 到 climax；
- 每个交互物距路径 ≤6 m；
- 坡度和台阶在范围。

### 7.4 变异测试

向黄金世界注入 20 类错误（悬空引用、重叠区域、断主路、缺评估、任务环、无许可资产、版本倒退等），断言对应 checkId 必须捕获。捕获率 < 95% 视为验证器缺陷。

### 7.5 回归测试

- 同一输入两次生成：`specHash` 相同（或 L1 命中）。
- 同一 Patch 两次 apply：第二次 no-op。
- 旧存档迁移：样本 20 份，全部 dry-run 通过。

### 7.6 Runtime 冒烟

不修改 `godot-client`，用数据替换方式：

1. 复制 `godot-client` 到临时目录（或使用导出包）。
2. 写入新 `world-spec.json` / `asset-manifest.json`。
3. 启动 headless 或窗口模式。
4. 断言：`WorldAdapter` 无 error；玩家出生；走到第一个任务；进入一个室内；保存/加载；退出无崩溃。

---

## 8. 指标

| 指标 | 定义 | 目标 |
|---|---|---:|
| 首轮通过率 | 第一次 G4 无 fatal 的比例 | ≥ 75% |
| 修复后 fatal 清零 | 6 次预算内 fatal=0 | ≥ 99% |
| 平均修复次数 | 每个世界 | ≤ 1.5 |
| KP 覆盖率 | 有实体+交互+评估的 KP / 总 KP | 100% |
| 目标覆盖率 | 有任务/评估的目标 / 总目标 | 100% |
| 可达性 | 可达区域 / 总区域 | 100% |
| 资产解决率 | 已绑定或已请求 / 总需求 | ≥ 95% |
| 冒烟通过率 | G6 pass / 总构建 | 100% |
| 世界签名重复率 | 同 Grammar 签名距离 <0.30 的比例 | 0% |
| 修复 token 占比 | 修复 token / 总 token | ≤ 25% |

---

## 9. 与现有 `validate.js` 的关系

- `world-design/validate.js` 是轻量 Schema 校验，保留不动。
- WGS Validator 是**超集**：在 Schema 之上增加引用、空间、教学、任务、资产、性能、幂等、语义。
- `world-design/schemas/*.schema.json` 继续作为 1.0 的字段级 Schema；WGS 的 2.0 Schema 引用 `architecture/schema/schema-common.json`。
- 两者不冲突：`validate.js` 可在本地快速跑；WGS Validator 在发布前跑全量。
