# 坐标标准

本规范定义世界单位、原点、轴向、朝向、建筑高度、室内局部坐标、世界/局部转换和精度。它服务三件事：**AI 生成的坐标可被验证**、**Godot 运行时可直接消费**、**不同课程世界不共享错误的坐标假设**。

---

## 1. 单位与轴向

| 项 | 规定 | 说明 |
|---|---|---|
| 单位 | 米（meter） | 所有 `position`、`bounds`、`footprint`、`width`、`height`、`range` 都是米 |
| 上轴 | `+Y` | 重力方向为 `-Y` |
| 前向 | `+Z` | 内容与资产的“正面”朝 `+Z` |
| 右向 | `+X` | 从 `+Y` 俯视，`+X` 为东 |
| 北向 | `-Z` | `+Z` 为南，`-Z` 为北 |
| 手性 | 右手系 | `X × Y = Z`；与 Godot 4 一致 |
| 原点 | 每个世界自定义 | 写在 `coordinateSystem.origin`；通常是主广场/出生区中心地面，`Y=0` |
| 角度 | 度（degree） | 所有 yaw / azimuth / elevation 用度，不用弧度 |
| 比例 | 1 世界单位 = 1 米 | 资产导入缩放为 1；不得逐实例随意缩放 |

### 1.1 轴向图

```text
        -Z 北
          ↑
          |
 -X 西 ←——+——→ +X 东
          |
          ↓
        +Z 南

          +Y 上
          |
          +——→ +X
         /
        +Z
```

### 1.2 Godot 兼容

Godot 4 是 Y-up、右手系。内容前向 `+Z`，与 Godot `Node3D` 的局部 `-Z` 相机前向不同；这是**内容约定**，不是引擎坐标系。

运行时把方向转成 yaw：

```gdscript
# dir 是 XZ 平面单位向量；结果直接赋给 rotation.y（弧度）
var yaw := atan2(dir.x, dir.z)
```

对应关系：

| 方向 | `facing` | yaw |
|---|---|---|
| `+Z` 南 | `south` | `0°` |
| `+X` 东 | `east` | `90°` |
| `-Z` 北 | `north` | `180°` |
| `-X` 西 | `west` | `270°`（或 `-90°`） |

正角度为**从 +Y 俯视逆时针**（`counter-clockwise-top-view`），与 Godot `rotation.y` 正方向一致。Schema 也接受 `clockwise-top-view`，但新世界应使用默认的逆时针。

---

## 2. 世界坐标

### 2.1 世界边界

`worldScale.bounds` 是所有室外坐标的硬边界：

```json
{
  "x": [-56, 56],
  "y": [-1.2, 12],
  "z": [-68, 44]
}
```

- 区间**闭合**：`x = -56` 与 `x = 56` 都合法。
- `min <= max`，否则 `COORD-001`。
- 室外 `position` 的 X/Z 必须在世界边界内，否则 `COORD-002`。
- Y 超出世界高度是 warning `COORD-003`，不是 error；允许少量装饰/地形高于 bounds，但不应成为常态。
- `bounds` 不是碰撞体，只是作者与验证器的安全框。

### 2.2 区域（Region）

```json
{
  "regionId": "region.central-plaza",
  "bounds": { "x": [-20, 20], "y": [0, 1.2], "z": [-18, 18] },
  "polygon": [[-20, -18], [20, -18], [20, 18], [-20, 18]]
}
```

- `bounds` 是区域 AABB；`polygon` 是 XZ 平面多边形（可选）。
- 区域 `bounds.x/z` 必须落在世界边界内（`COORD-005`）。
- 区域之间可以重叠；重叠区由 `connections` 与运行时优先级处理，不靠坐标切分。
- 区域 `bounds.y` 表示该区域允许的地面/建筑高度范围，不是地形高度图。

### 2.3 路径（Path）

```json
{
  "pathId": "path.garden-main",
  "width": 6,
  "points": [[0, 38], [0, 24], [0, 10], [0, 4]],
  "from": "region.sunlit-garden",
  "to": "region.chloroplast-lab"
}
```

- `points` 是 XZ 平面点列：`[x, z]`，不是 `[x, y, z]`。
- 路径高度由地形/ramp 决定；若需要高架，另建 `ramp` 或 `terrain.layer`。
- `from` / `to` 允许指向 `region.*`、`interior.*`、`path.*`、`building.*`、`landmark.*`，以兼容 v1 的“路径接路径/建筑入口”写法（`LINK-014`）。
- 路径点必须落在世界 X/Z 内（`COORD-002`）。

### 2.4 地形（Terrain）

```json
{
  "terrain": {
    "base": { "id": "terrain.base", "y": 0, "material": "ivory-grass" },
    "layers": [
      { "id": "terrain.lab-terrace", "y": 0.3, "bounds": { "x": [-14, 14], "y": [0.3, 0.3], "z": [-18, 8] } }
    ],
    "ramps": [
      { "id": "ramp.lab-south", "fromY": 0, "toY": 0.3, "bounds": { "x": [-6, 6], "y": [0, 0.3], "z": [8, 10] }, "width": 6 }
    ]
  }
}
```

- `base.y` 是默认地面高度；通常是 0。
- `layer.y` 是该层顶面高度；`layer.bounds.y` 通常写成 `[y, y]`。
- `ramp` 从 `fromY` 线性过渡到 `toY`；`bounds` 是 ramp 的 XZ 覆盖范围。
- 建筑、NPC、交互物的 Y 应落在其所在地形/楼层顶面上。
- 导航 `walkable` 只列可走的面；`blocked` 列不可走实体。

---

## 3. 建筑坐标

```json
{
  "buildingId": "building.chloroplast-station",
  "footprint": { "x": [-8, 8], "y": [0.3, 6.3], "z": [-14, -2] },
  "height": 6.3,
  "entrance": { "position": [0, 0.3, -2], "facing": "south", "width": 2.4 }
}
```

### 3.1 footprint

- `footprint` 是**世界坐标 AABB**；`x/z` 是占地，`y` 是建筑从基座到屋顶的高度范围。
- `footprint.x/z` 必须在世界边界内（`COORD-006`）。
- v2 建筑默认轴对齐；不支持任意 yaw 的 footprint。需要旋转时，在 `extensions` 里写 `rotationY`，或拆成轴对齐体块。

### 3.2 height

`height` 有两种 v1 写法，验证器都接受：

| 写法 | 含义 | 示例 |
|---|---|---|
| 屋顶绝对高度（推荐） | `height === footprint.y[1]` | `footprint.y=[0.3,6.3]`, `height=6.3` |
| 建筑总高 | `height === footprint.y[1] - footprint.y[0]` | `footprint.y=[0.3,6.3]`, `height=6.0` |

新世界统一用**屋顶绝对高度**。`COORD-007` 在两者都不匹配时 warning。

### 3.3 entrance

- `entrance.position` 是世界坐标，必须落在 `footprint` 边界附近（`COORD-008`）。
- `entrance.position.y` 必须在 `footprint.y` 内。
- `entrance.facing` 是门朝向：`south` 表示门朝 `+Z`，`north` 朝 `-Z`，`east` 朝 `+X`，`west` 朝 `-X`。
- `entrance.width` 是门洞宽度，单位米。

---

## 4. 室内局部坐标

室内是独立场景。`InteriorSpec.bounds`、`spawn`、`zones`、`layoutObjects`、`interactables`、`Portal.from.position`（当 scene 是室内时）都使用**室内局部坐标**。

### 4.1 原点

```text
origin_x = (bounds.x[0] + bounds.x[1]) / 2
origin_y = bounds.y[0]                  # 室内地面
origin_z = (bounds.z[0] + bounds.z[1]) / 2
```

- 原点在室内地面中心。
- `+X` 室内东，`+Z` 室内南，`+Y` 上。
- 室内 bounds 仍以原点为中心书写，例如 `x:[-12,12]`、`z:[-9,9]`。
- 室内不做世界边界校验的硬约束；验证器只检查点是否在室内 `bounds` 内（`COORD-004`）。世界边界检查对室内点是宽松的，不能拿它当室内世界定位。

### 4.2 室内与世界的锚定

室内不直接写世界坐标。用 Portal 锚定：

```json
{
  "portalId": "portal.lab-entry",
  "from": { "scene": "region.chloroplast-lab", "position": [0, 0.3, -2], "facing": "south" },
  "to": { "scene": "interior.chloroplast-lab", "spawn": "spawn.lab.interior", "position": [8, 0, 0] }
}
```

含义：

- `to.position` 是室内局部入口点。
- `from.position` 是该入口在世界中的对应点。
- `from.facing` 是玩家从世界进入室内时的朝向，也定义室内局部轴相对世界的 yaw。

### 4.3 局部 → 世界（作者换算）

设：

- `p_l`：室内局部点；
- `p_a_l = portal.to.position`：室内锚点；
- `p_a_w = portal.from.position`：世界锚点；
- `yaw = facingToYaw(portal.from.facing)`。

则：

\[
p_w = p_{a,w} + R_y(yaw)\,(p_l - p_{a,l})
\]

其中：

\[
R_y(\theta) =
\begin{bmatrix}
\cos\theta & 0 & \sin\theta \\
0 & 1 & 0 \\
-\sin\theta & 0 & \cos\theta
\end{bmatrix}
\]

Y 轴单独处理：

\[
y_w = y_{a,w} + (y_l - y_{a,l})
\]

### 4.4 世界 → 局部（反向）

\[
p_l = p_{a,l} + R_y(-yaw)\,(p_w - p_{a,w})
\]

### 4.5 运行时注意

Godot 运行时把室内当独立场景加载，玩家进入后直接放在 `spawn` 的局部坐标，不需要把整间室内搬到世界坐标。上面的换算是**作者/验证/小地图**用的，不是运行时加载流程。这样室内可以独立卸载，也不会因为世界坐标精度问题抖动。

---

## 5. 出生点与传送门

### 5.1 SpawnPoint

```json
{
  "spawn.player.start": {
    "scene": "region.sunlit-garden",
    "position": [0, 0, 36],
    "facing": [0, 0, -1],
    "spawnType": "player-start"
  }
}
```

- `scene` 必须是 `region.*` 或 `interior.*`。
- `position` 的坐标系由 `scene` 决定：区域是世界坐标，室内是局部坐标。
- `facing` 可以是 `"north" | "south" | "east" | "west"`，也可以是单位向量 `[x,y,z]`。
- `spawn.player.start` 是默认开局点；没有时运行时回退到第一个区域中心。

### 5.2 Portal

```json
{
  "portalId": "portal.lab-exit",
  "from": { "scene": "interior.chloroplast-lab", "position": [9, 0, 0], "facing": "east" },
  "to": { "scene": "region.chloroplast-lab", "spawn": "spawn.player.lab-exit", "position": [0, 0.3, -2] },
  "trigger": "interact",
  "exitPortalId": "portal.lab-entry"
}
```

- `from.position` 与 `to.position` 各自使用所在场景的坐标系。
- `exitPortalId` 必须双向回指（`LINK-010`、`LINK-011`）。
- `to.spawn` 可以为 `null`（v1 兼容），此时运行时用 `to.position`。
- 传送门不写旋转矩阵；朝向只由 `from.facing` / `to.spawn.facing` 表达。

---

## 6. 资产坐标约定

所有 GLB 资产必须满足：

| 项 | 规定 |
|---|---|
| 前向 | `+Z` |
| 原点 | 底部中心（center-bottom） |
| 最低点 | `minY = 0` |
| 缩放 | 1 资产单位 = 1 米；导入缩放 1 |
| 旋转 | 只允许绕 Y 轴 yaw；不得有烘焙的 pitch/roll |
| 非均匀缩放 | 默认禁止；必须时写进 `extensions` 并说明 |
| 碰撞 | 由运行时按资产/建筑生成，不写进资产文件路径 |

若资产原生前向不是 `+Z`，在 Asset Manifest 的 `runtime.yawDeg` 里修正，而不是在每个 WorldSpec 实例里改。

---

## 7. 相机与等距视图

相机不是合同的一部分，但坐标必须让固定等距相机可读。项目采用：

```json
{
  "projection": "orthogonal",
  "azimuthDeg": 45,
  "elevationDeg": 35.264,
  "orthoSize": 20,
  "followPlayer": true,
  "rotate": false
}
```

- 方位角 45°、仰角 35.264° 是经典等距角。
- 相机固定，不随玩家旋转；玩家用移动方向与 `facing` 表达朝向。
- 建筑入口、路径、地标的主轴尽量对齐 `+X/+Z`，避免在等距视图里被自身遮挡。
- 高差超过 1.2 m 时，用 ramp 或可见台阶，不用纯碰撞台阶。

---

## 8. 精度与取整

| 项 | 规则 |
|---|---|
| 位置/尺寸 | 保留最多 3 位小数；建议 0.05 m 网格 |
| 角度 | 保留最多 1 位小数 |
| 比较容差 | `1e-3` m；角度 `0.1°` |
| 禁止 | 字符串数字、`NaN`、`Infinity`、科学计数法以外的非 JSON 数字 |
| 写入 | 统一用 JSON number，不用 `"1.0"` |
| 计算 | 运行时用 float；合同不承诺 double 精度 |

`validate-world.mjs` 对坐标用 `±0.01` 的容差判断边界，这是**校验容差**，不是建模精度。作者仍应按 0.05 m 网格落点。

---

## 9. 坐标校验规则

| 代码 | 级别 | 条件 | 修复 |
|---|---|---|---|
| `COORD-001` | error | 任一 `bounds`/`footprint` 的 `x/y/z` 不是两个有限数字，或 `min > max` | 改成 `[min,max]` |
| `COORD-002` | error | 室外点 X/Z 超出 `worldScale.bounds` | 移回世界边界内 |
| `COORD-003` | warning | 点 Y 超出世界高度 | 检查是否漂浮/埋地 |
| `COORD-004` | error | 点不在其场景 `bounds` 内 | 修正场景或点 |
| `COORD-005` | error | 区域 `bounds.x/z` 超出世界 | 缩小区域或扩世界 |
| `COORD-006` | error | 建筑 `footprint.x/z` 超出世界 | 移动/缩小建筑 |
| `COORD-007` | warning | `height` 既不等于屋顶 Y，也不等于 Y 跨度 | 统一 height 语义 |
| `COORD-008` | warning | 入口不在 footprint 边界附近，或入口 Y 不在高度内 | 把门放到墙边、地面高度 |

---

## 10. 两个世界的坐标对照

| 项 | 《秩域·主元盆地》v1 | 示例《光域》v2 |
|---|---|---|
| 世界 bounds | `x[-56,56] y[-1.2,12] z[-68,44]` | `x[-30,30] y[0,10] z[-20,40]` |
| 原点 | 主元广场中心地面 | 日光花园中心地面 |
| 区域数 | 7 | 2 |
| 室内坐标 | `x[-12,12] z[-9,9] y[0,4.2]`，局部 | `x[-10,10] z[-8,8] y[0,4.5]`，局部 |
| 建筑高度 | 屋顶绝对高度/跨度混用 | 屋顶绝对高度 `6.3` |
| 传送门 | 6 个，双向回指 | 2 个，双向回指 |
| 兼容 | 原样通过 | 原样通过 |

---

## 11. 一句话原则

**世界用米、Y 上、+Z 南；室内用局部、原点在地面中心；建筑 footprint 是世界坐标；资产朝 +Z、脚底在 0；只绕 Y 转。**
