# 固定世界骨架（World Shell）

## 为什么需要它

`--mode hybrid` / `--map-agent` 走的是「每门课重新设计一张地图」：地图 Agent 会重新给出三处场所的网格坐标、朝向和连接关系，再据此重新算路。结果是同一门课重新生成一次，场所位置、入口方向、路径点甚至出生点都会变；不同课之间更不可能共用同一张地图。

固定世界骨架把「世界模型」和「课程内容」拆成两层：

- **世界骨架（shell）**：场所角色、建筑套件、入口朝向、网格坐标、场所连接、路面套件。这一层冻结在 `world/world-shells.json`，所有课共用。
- **课程内容（lesson）**：标题、导入、目标、讲解、对照/分类活动、检查题、总结、NPC 对话、任务文本。这一层仍然按课生成，塞进骨架的固定槽位。

同一个 shell 下，区域边界、建筑 footprint、路径点、出生点、传送门、室内灰盒和路块逐字节一致；变的是「这门课在这里做什么」。

> 全场景版本：13 栋建筑、9 个可进入室内、17 条连接、4 个课程变体，见 [MASTER-CAMPUS.md](./MASTER-CAMPUS.md)。

## 内置骨架

| shellId | 适用 | 场所布局 | 路面 |
|---|---|---|---|
| `shell.campus-general` | 通用（默认） | 导览亭 → 研习馆（可进入）→ 讨论亭，三角环路 | 园区步道 |
| `shell.campus-lab` | 物理/化学/工程等对照实验 | 实验导览站 → 实验楼（可进入）→ 数据研习馆，三角环路 | 校园铺装路 |
| `shell.archive-court` | 历史/文学/法律等材料研读 | 课程导览亭 → 案例研习馆（可进入）→ 结论讨论区，一线两段 | 园区步道 |

`--world-shell fixed`（默认）会按课程自动选择：对照实验 → 实验园区；历史/史料 → 档案院落；其余 → 通用园区。也可以指定具体 shell，让完全不同的课强制共用同一张地图。

## 用法

### CLI

```bash
# 默认：自动匹配固定骨架
node architecture/ai-learning-loop/cli.mjs generate --input course.md --out build/course --mode deterministic

# 指定骨架：所有课共用同一张地图
node architecture/ai-learning-loop/cli.mjs generate --input course.md --out build/course \
  --mode deterministic --world-shell shell.campus-general

# 保留旧的「每课单独设计地图」
node architecture/ai-learning-loop/cli.mjs generate --input course.md --out build/course \
  --mode hybrid --world-shell random

# 查看可用骨架
node architecture/ai-learning-loop/cli.mjs list-world-shells --json
```

### API / UI

- `GET /api/ai-course/world-shells` 返回 7 个骨架（3 个轻量固定骨架 + 4 个 master 变体）与默认值 `master`。
- `POST /api/ai-course/generate` 增加可选字段 `worldShell`：`master`、`fixed`、`random` 或具体 `shellId`；缺省为 `master`。
- `ai-course.html` 的「世界布局」默认「全场景预制校园（按课程开放三处）」，也可以选轻量固定园区、具体 master 变体或「每课单独设计地图」。
- CLI 的 `--world-shell` 默认仍为 `fixed`，保持既有测试与旧行为；要全场景请显式传 `master`。

### 结果字段

`result.json` / job result 增加：

```jsonc
{
  "worldShell": "shell.campus-general", // null 表示每课单独设计
  "fixedMap": true,
  "geometryHash": "…",                   // 世界几何指纹；同骨架必相同
  "mapDesign": {
    "source": "world-shell",
    "shellId": "shell.campus-general",
    "shellHash": "…",                    // 骨架定义本身的指纹
    "fixed": true,
    "master": false,                    // 全场景总图时为 true
    "familyId": "…",                    // master 时固定为 master.campus
    "activeSites": { "entry": "…", "practice": "…", "review": "…" },
    "lockedSites": ["…"]
  }
}
```

`bundle.worldSpec.extensions` 同时写入：

```jsonc
{
  "worldShell": { "shellId": "…", "version": "world-shell/1.0", "geometryHash": "…", "mode": "fixed" },
  "geometryHash": "…"
}
```

## 不变量与验收

固定骨架的几何指纹只覆盖地图骨架，刻意排除名称、任务、NPC、活动等内容：

- 区域 `bounds` / `polygon` / `elevation`
- 建筑 `footprint` / `entrances` / `interiorId`
- 路径 `pathId` / `points` / `width` / `from` / `to` / `surface`
- `spawnPoints`、`portals`、室内 `bounds` / `layoutObjects`
- `terrain`、`navigation`、`layoutRoadTiles`、`layoutFrontages`、`scenery`
- `extensions.worldShell`

自动验收：

```bash
node --test architecture/ai-learning-loop/tests/world-shell.test.mjs
```

测试会用同一 `shell.campus-general` 生成两门完全不同的课（单摆 / 史料互证），断言 `geometryHash`、路径点、出生点、区域边界、建筑 footprint 全部相等，而标题与任务不同。

master 专项还会用 `shell.master.lab` 和 `shell.master.archive` 断言：13 栋建筑、9 个室内、17 条路径、6 种建筑资产全部到场；两个变体 `geometryHash` 相等；只有 active practice 的 entry/exit 两个传送门未锁，其余 16 个全部 `locked`。

## 新增骨架

在 `world/world-shells.json` 里加一条，字段与现有条目一致：

```jsonc
{
  "shellId": "shell.my-campus",
  "label": "我的园区",
  "description": "…",
  "roadKit": "garden",              // garden | campus
  "sites": [
    { "role": "entry",    "kit": "pavilion", "entrance": "north", "grid": [0, 1],  "name": "导览亭" },
    { "role": "practice", "kit": "studio",   "entrance": "south", "grid": [0, 0],  "name": "研习馆" },
    { "role": "review",   "kit": "pavilion", "entrance": "east",  "grid": [-1, 0], "name": "讨论亭" }
  ],
  "links": [["entry", "practice"], ["practice", "review"], ["review", "entry"]],
  "rationale": "为什么这样布置"
}
```

约束：三个角色各一个，`grid` 坐标在 `-2..2` 且不重复，`links` 为 2–3 条且覆盖全部三个角色。保存后 `list-world-shells` 会给出新的 `geometryHash`；改动骨架等于换世界，已有课程的 `geometryHash` 会随之变化。

## 注意

- 固定的是**地图骨架和路径**，不是 NPC/任务数量。不同课的 NPC、补充互动点和任务仍按内容生成，位置允许不同；这些不属于几何指纹。
- 如果确实需要为某门课定制独特地图，显式传 `--world-shell random`（或 UI 选「每课单独设计地图」），不要改默认骨架。
- `shellHash` 是骨架定义指纹，`geometryHash` 是编译后世界的几何指纹；排查「地图是否真的一样」看后者。
