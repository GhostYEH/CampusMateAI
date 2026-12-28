# 全场景预制校园（Master Campus）

> 第一阶段先把「世界模型」固定下来；这一阶段把它做成一张完整的校园总图：13 栋建筑全部到场，每门课只打开主线用到的三处，其余建筑保留外观、锁门。

![全场景预制总图](./world/master-campus-map.png)

## 1. 结论

- 现在有一张固定的 **112m × 112m 校园总图**，含 13 个场所、6 种建筑资产、17 条连接路径。
- 四门不同类型的课共用这张图：`shell.master.lab`、`shell.master.archive`、`shell.master.workshop`、`shell.master.general`。
- 四个变体的 `geometryHash` 完全相同：`903f0fa388c5b3de281617c3a8c2596e9514c09858615d0503cb5b831b5cd04e`。
- 课程只决定 **entry / practice / review** 三处 active 场所；其余 10 处写入 `extensions.locked=true`，Godot 运行时跳过它们的传送门——看得到，进不去。
- 未来主线/支线只要把对应场所的 `locked` 改为 `false`，或按任务条件解锁，就能复用同一张图。

## 2. 总图布局

### 2.1 场所清单

| 场所 ID | 名称 | 建筑套件 | 网格 | 可进入 | `master.lab` 状态 |
|---|---|---|---|---|---|
| `gate` | 南门导览亭 | `arch.house-01` | `[0,-3]` | 否 | 主线起点，开放 |
| `workshop-south` | 南工坊 | `arch.workshop-01` | `[3,-3]` | 是 | 锁门 |
| `lab-east` | 东实验楼（课程中显示“研习馆”） | `arch.laboratory-01` | `[3,0]` | 是 | **实践点，开放** |
| `studio-northeast` | 东北研习馆 | `arch.research-center-01` | `[3,3]` | 是 | 锁门 |
| `review` | 北庭讨论亭 | `arch.house-01` | `[0,3]` | 否 | 讲评点，开放 |
| `archive-northwest` | 西北档案楼 | `arch.library-01` | `[-3,3]` | 是 | 锁门 |
| `studio-west` | 西研习馆 | `arch.research-center-01` | `[-3,0]` | 是 | 锁门 |
| `workshop-southwest` | 西南工坊 | `arch.workshop-01` | `[-3,-3]` | 是 | 锁门 |
| `lab-inner` | 中央实验楼 | `arch.laboratory-01` | `[-1,-1]` | 是 | 锁门 |
| `archive-inner` | 中央档案室 | `arch.library-01` | `[1,-1]` | 是 | 锁门 |
| `studio-inner` | 中央研习馆 | `arch.research-center-01` | `[-1,1]` | 是 | 锁门 |
| `pavilion-inner` | 中央导览亭 | `arch.house-01` | `[1,1]` | 否 | 锁门 |
| `tower` | 学院钟塔 | `arch.tower-01` | `[0,0]` | 否 | 锁门 |

9 栋可进入建筑：`workshop-south`、`lab-east`、`studio-northeast`、`archive-northwest`、`studio-west`、`workshop-southwest`、`lab-inner`、`archive-inner`、`studio-inner`。  
4 栋只保留外观：`gate`、`review`、`pavilion-inner`、`tower`。

### 2.2 连接

外环 8 条：

```
gate → workshop-south → lab-east → studio-northeast → review
  → archive-northwest → studio-west → workshop-southwest → gate
```

内环 4 条：

```
lab-inner → archive-inner → pavilion-inner → studio-inner → lab-inner
```

辐条 5 条：

```
lab-inner → lab-east
archive-inner → archive-northwest
studio-inner → studio-west
pavilion-inner → gate
pavilion-inner → tower
```

合计 17 条。钟塔通过 `pavilion-inner → tower` 接入，保证所有 13 个场所都在同一张可达图里。

## 3. 四个课程变体

| shellId | 适用课程 | entry | practice | review |
|---|---|---|---|---|
| `shell.master.lab` | 物理/化学等对照实验（`comparison`） | `gate` | `lab-east` | `review` |
| `shell.master.archive` | 历史、文学、法律等材料研读 | `gate` | `archive-northwest` | `review` |
| `shell.master.workshop` | 工程、技术、计算机、工坊类 | `gate` | `workshop-south` | `review` |
| `shell.master.general` | 其他通用课程 | `gate` | `studio-inner` | `review` |

自动选择规则在 `map-designer.mjs` 的 `masterShellFor()`：先看 `lesson.practice.kind === 'comparison'` → lab；再看 `subjectArea === 'history'` 或课程名含“史料/档案/历史” → archive；再看工程/技术/计算机或课程名含“工坊/工程/制造/工艺” → workshop；其余 general。

## 4. 用法

### CLI

```bash
# 全场景模式：按课程类型自动选四个变体之一
node architecture/ai-learning-loop/cli.mjs generate --input course.md --out build/course \
  --mode deterministic --world-shell master

# 强制某个变体（同一张图，不同主线）
node architecture/ai-learning-loop/cli.mjs generate --input course.md --out build/course \
  --mode deterministic --world-shell shell.master.archive

# 旧的轻量三场所骨架仍保留
node architecture/ai-learning-loop/cli.mjs generate --input course.md --out build/course \
  --mode deterministic --world-shell fixed

# 旧的每课随机地图
node architecture/ai-learning-loop/cli.mjs generate --input course.md --out build/course \
  --mode hybrid --world-shell random

# 查看全部骨架（含 master 四变体）
node architecture/ai-learning-loop/cli.mjs list-world-shells --json
```

CLI 的默认值仍是 `fixed`，避免破坏既有测试；要全场景请显式传 `master` 或具体 `shell.master.*`。

### API / UI

- `GET /api/ai-course/world-shells` 现在返回 7 个骨架：3 个轻量固定骨架 + 4 个 master 变体；`default` 为 `master`。
- `POST /api/ai-course/generate` 的 `worldShell` 默认改为 `master`，也接受 `fixed`、`random` 或具体 `shell.master.*`。
- `ai-course.html` 的“世界布局”默认选中“全场景预制校园（按课程开放三处）”；下拉框里 master 变体显示为“全场景·实验园区”等，轻量骨架显示为“固定·……”。
- 如果 8787 仍是旧进程、`/api/ai-course/world-shells` 还没有 master 变体，页面会自动回退到 `fixed`，避免提交被旧 API 拒绝；重启 app 后 master 才会真正生效。

## 5. 锁门机制

生成时，`applyMasterMap()` 会：

1. 把 13 个场所的区域、建筑、路径、室内、路块全部编译出来；
2. 只给 active 的 entry / practice / review 放导师、实践台、任务、知识点槽和学习映射；
3. 对非 active 的可进入建筑，把建筑和对应传送门写 `extensions.locked=true`；
4. active practice 的 `entry` / `exit` 两个传送门保持 `locked=false`，其余 16 个传送门全部锁门。

Godot 通用运行时在 `GenericWorldBuilder._spawn_portals()` 里增加了：

```gdscript
var ext: Dictionary = portal.get("extensions", {})
if bool(ext.get("locked", false)):
    continue
```

因此锁门建筑仍会生成外观和碰撞，但门口不会生成可交互传送门。后续做主线解锁时，只需要把对应 portal 的 `locked` 置为 `false`，或把 `lockedBy` 接到任务条件上。

## 6. 不变量与验收

### 几何不变量

`geometry-key.mjs` 的几何投影刻意排除名称、任务、NPC、活动、`shellId`、`role` 和 `activeSites`，只保留：

- 区域 `bounds` / `polygon` / `elevation`
- 建筑 `footprint` / `entrances` / `interiorId`
- 路径 `pathId` / `points` / `width` / `from` / `to` / `surface`
- `spawnPoints`、`portals`、室内 `bounds` / `layoutObjects`
- `terrain`、`navigation`、`layoutRoadTiles`、`layoutFrontages`、`scenery`
- `extensions.worldShell` 的 `familyId` / `geometryHash` / `mode` / `master`

所以四个 master 变体虽然 `shellId` 和 active 场所不同，`geometryHash` 仍相同。

### 自动测试

```bash
node --test architecture/ai-learning-loop/tests/pendulum-generation.test.mjs \
  architecture/ai-learning-loop/tests/world-shell.test.mjs
```

当前 7/7 通过，其中 master 专项断言：

- `shell.master.lab` 与 `shell.master.archive` 的 `geometryHash` 相等；
- 两者都是 13 栋建筑、9 个室内、17 条路径；
- 路径点、出生点逐字节一致；
- 6 种建筑资产全部出现（`arch.house-01`、`arch.library-01`、`arch.laboratory-01`、`arch.research-center-01`、`arch.workshop-01`、`arch.tower-01`）；
- 只有 active practice 的 `entry` / `exit` 两个传送门未锁，其余 16 个全部 `locked`；
- `activeSites.practice` 分别为 `lab-east` 与 `archive-northwest`。

### Schema

`validate-world.mjs` 对 master bundle：`errors=0`，`warnings=8`。8 条 warning 都是“未使用的室内没有活动、NPC 或交互物”（`TEACH-009`），属于预期：这些室内就是为后续主线预留的空壳，不是结构错误。

## 7. 性能备注

全场景总图比原来的三场所骨架重：

- 254 块路块；
- 13 栋建筑、9 个室内、18 个传送门；
- 当前 `quality-report` 的 `draw-calls` 估算 706，超过 advisory 阈值，但不属于 `gateFail`；程序化门禁仍通过。
- `model-face-count` 约 22.9 万三角面，属于 advisory warn。

后续如果要在低端设备上跑，优先做两件事：

1. 把路块按材质合并成 MultiMesh / 单个网格，减少 draw call；
2. 只实例化 active 和相邻区域的室内，锁门建筑只保留外壳。

## 8. 文件

| 文件 | 作用 |
|---|---|
| `world/world-shells-master.json` | 13 场所、17 连接、4 变体的数据定义 |
| `world/master-map.mjs` | `compileMasterMap()` 编译总图；`applyMasterMap()` 装填课程与锁门 |
| `world/map-designer.mjs` | 加载 master、`resolveWorldShell('master')`、`validateMasterProposal()` |
| `world/world-composer.mjs` | 检测 `compiled.master` 后调用 `applyMasterMap()` |
| `world/geometry-key.mjs` | master 变体归一化后的几何指纹 |
| `tests/world-shell.test.mjs` | 固定骨架 + master 总图专项测试 |
| `godot-client/scripts/world/GenericWorldBuilder.gd` | 跳过 `locked=true` 传送门 |
| `world/master-campus-map.png` | 由实际 bundle 编译结果渲染的总图预览 |

## 9. 下一步

- 把当前 `master` 设为 UI/API 默认（已完成）；CLI 默认仍保留 `fixed`，需要时可以切。
- 做主线任务时，用 `world.extensions.masterMap.lockedSites` 和 portal 的 `lockedBy` 驱动解锁。
- 如果希望“所有建筑都能进”，把对应 site 的 `enterable` 改为 `true`，并在 `master-map.mjs` 的 `buildInterior()` 里补室内布局；当前只给 9 栋可进入建筑生成了室内。
- 低端设备优化：合并路块、按区域流式加载室内。
