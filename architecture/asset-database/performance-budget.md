# 性能预算 Performance Budget

目标平台：Godot 4.7.2、GDScript、Compatibility Renderer、Web 发布、Polished Stylized Isometric 2.5D。以下预算以 `WorldDesign-矩阵的秩` 的硬约束为基线，并结合 138 件库的实测数据。

## 1. 场景级预算

| 指标 | 室外 | 室内 | 可见总计 | 依据 |
|---|---:|---:|---:|---|
| Draw calls | ≤180 | ≤120 | ≤250 | 矩阵世界设计 |
| 三角面 | ≤150k | ≤150k | ≤150k | 同上 |
| 纹理 | ≤1024，≤40 MB | 同左 | 同左 | Web 加载 |
| 内存 | ≤220 MB | 同左 | 同左 | 三室内驻留 |
| 阴影 | 主光 1 盏，1024，40 m | 假阴影 | — | Compatibility |
| 后处理 | 禁用 SSAO / SSR / 体积雾 | 同左 | — | Web 兼容 |
| 天空盒 | 1 张 2D 渐变 | — | — | 程序化渐变可先顶 |

课程章节 `matrix-chapter.json` 的更宽预算（desktop 1.2M tris / 900 calls；mobile 400k / 350；perIsland 600k / 450；maxAssetCount 60）是章节级上限，**不是**单场景目标；单场景仍按上表执行。

## 2. 资产库总账

| 指标 | 实测 |
|---|---:|
| 资产数 | 138 |
| 三角面 | 63,701 |
| 文件大小 | 6,470,612 bytes（约 6.17 MiB） |
| 材质 | 238 |
| 贴图内存（未压缩 RGBA） | 94,592 KB（约 92.4 MiB） |
| draw call 估算（每个资产各一次） | 298 |
| LOD | 0/138 |
| 碰撞 | proxy-valid 110 / not-required 25 / missing 3 |
| 动画 | static 132 / animated 6 |

### 成本分布

| 类别 | 数量 | 说明 |
|---|---:|---|
| light（≤300 tris 级） | 114 | 模块、家具、小设备 |
| medium | 12 | 中型设备/家具 |
| heavy | 8 | 角色 + house/workshop |
| very-heavy | 4 | laboratory/tower/research-center/library |

## 3. 单资产成本

### 最重的 12 件

| 资产 | 三角面 | tier | 材质 | 贴图 KB | 建议 |
|---|---:|---|---:|---:|---|
| arch.laboratory-01 | 9,522 | very-high | 4 | 1,600 | LOD1；同屏 ≤1 |
| arch.tower-01 | 8,094 | very-high | 4 | 1,600 | LOD1；远景 |
| arch.research-center-01 | 7,314 | very-high | 4 | 1,600 | LOD1 |
| arch.library-01 | 5,406 | very-high | 4 | 1,600 | LOD1 |
| arch.house-01 | 2,902 | high | 4 | 1,600 | LOD1 可选 |
| char.researcher-01 | 1,772 | high | 1 | 4,096 | 同屏 ≤3 |
| char.shopkeeper-01 | 1,772 | high | 1 | 4,096 | 同屏 ≤3 |
| char.npc-01 | 1,772 | high | 1 | 4,096 | 同屏 ≤3 |
| arch.workshop-01 | 1,698 | high | 4 | 1,600 | LOD1 可选 |
| char.teacher-01 | 1,604 | high | 1 | 4,096 | 同屏 ≤3 |
| char.scientist-01 | 1,604 | high | 1 | 4,096 | 同屏 ≤3 |
| char.student-01 | 1,552 | high | 1 | 4,096 | 同屏 ≤3 |

### 轻量常用件

| 资产 | 三角面 | 贴图 KB | 用途 |
|---|---:|---:|---|
| env.floor-tile-01 | 12 | 1,024 | 地砖，必须 MultiMesh |
| env.wall-01 | 10 | 1,024 | 墙，必须合批 |
| deco.ceiling-lamp-01 | 60 | 1,024 | 吊灯，按面积 |
| furn.workbench-01 | 226 | 1,024 | 站立实验台 |
| eq.lab-equipment-02 | 122 | 1,024 | 低矮分析台 |
| eq.computer-terminal-01 | 140 | 1,024 | 桌面终端 |
| furn.cabinet-01 | 114 | 1,024 | 低柜 |
| furn.stool-01 | 142 | 1,024 | 高脚凳 |

## 4. 两个课程配方的实测预算

### 物理 · 力学实验（10×10 m）

| 项 | 数值 |
|---|---:|
| 室内三角面 | 8,732 |
| 室内 draw calls（未合并） | 133 |
| 室内 draw calls（合并后） | 约 48 |
| 室外三角面 | 9,522 |
| 室外 draw calls | 8 |
| 贴图内存 | 27,200 KB |
| 结论 | 三角面/贴图在预算内；未合并 draw calls 略超 120，合并后达标 |

### 矩阵 · 增广诊断室（24×18 m）

| 项 | 数值 |
|---|---:|
| 室内三角面 | 15,664 |
| 室内 draw calls（未合并） | 383 |
| 室内 draw calls（合并后） | 约 48 |
| 室外三角面 | 9,522 |
| 室外 draw calls | 8 |
| 贴图内存 | 27,200 KB |
| 结论 | 三角面/贴图在预算内；未合并 383 远超 120，必须合并地砖/墙/吊灯 |

## 5. Draw call 模型

组合工具的 `drawCallEstimate` 来自 GLB 的 primitive/mesh 数，按实例累加：

```
raw = Σ(asset.drawCallEstimate × qty)
merged ≈ Σ(asset.drawCallEstimate)   # 每个唯一资产一次
```

实验室 10×10：raw 133 → 48。原因是 25 块地砖、18 面墙、7 盏灯各算一次；按资产合批后只算一次。

合并手段优先级：

1. `MultiMeshInstance3D`：地砖、墙、窗、吊灯、同款家具。
2. 网格合并：同材质静态模块合并为一个 `ArrayMesh`。
3. 材质图集：把 512² 小贴图合并，减少材质切换。
4. 实例化：Godot `MultiMesh` 的 per-instance transform，不复制节点。
5. 透明单独排序：玻璃不并入不透明合批。

## 6. 纹理内存

未压缩 RGBA 估算：`width × height × 4 bytes`。

| 组 | 数量 | 单件 KB | 合计 KB |
|---|---:|---:|---:|
| 角色 1024² | 6 | 4,096 | 24,576 |
| 预制体 768² + 512² | 6 | 1,600 | 9,600 |
| 512² 资产 | 59 | 1,024 | 60,416 |
| 无贴图/纯色 | 67 | 0 | 0 |
| 合计 | 138 | — | 94,592 |

Web 端 40 MB 纹理预算下，未压缩 92.4 MB 已超；必须：

- 导出 ASTC/ETC2（按平台），目标 4–8× 压缩；
- 角色皮肤 1024² 保留，但同屏 ≤3；
- 512² 图集合并；
- 不使用运行时生成的 4K 贴图；
- 玻璃/透明材质不额外加贴图。

## 7. LOD 策略

全库 `lodStatus=none`，这是当前最大性能缺口。优先级：

| 资产 | 现三角面 | LOD1 目标 | 触发距离 |
|---|---:|---:|---:|
| arch.laboratory-01 | 9,522 | ≤2,500 | 25 m |
| arch.tower-01 | 8,094 | ≤2,000 | 30 m |
| arch.research-center-01 | 7,314 | ≤2,000 | 30 m |
| arch.library-01 | 5,406 | ≤1,500 | 25 m |
| arch.house-01 | 2,902 | ≤900 | 20 m |
| arch.workshop-01 | 1,698 | ≤600 | 20 m |
| 6 角色 | 1,552–1,772 | ≤800 | 15 m |

LOD1 可以由美术生成，也可以在 Godot 用 `MeshInstance3D.lod_bias`/简化工具；在资产库补 LOD 前，用“同屏 ≤1 个 very-high 预制体”作为硬限制。

## 8. 阴影与透明

- 只开 1 盏主光投影，1024 map，40 m 距离；室内用假阴影/贴花。
- 玻璃幕墙：`arch.laboratory-01`、`arch.library-01`、`arch.research-center-01`、`arch.tower-01` 都有透明材质；Compatibility 无折射，透明排序成本高。
- 透明层数 ≤2；不要在同一视野叠 3 层以上玻璃。
- 禁用 SSAO/SSR/体积雾；只用 ACESFilmic + PCFSoft。
- 角色皮肤是平面贴图，不需要额外透明层。

## 9. 角色预算

| 项 | 单角色 | 6 角色同屏 |
|---|---:|---:|
| 三角面 | 1,552–1,772 | 9,648–10,632 |
| 贴图 | 4,096 KB | 24,576 KB |
| 骨骼 | 45 joints | 270 joints |
| 动画 | 10 clips | 60 clips |
| draw calls | 1 | 6 |

建议同屏 2–3 个角色；超过 3 个时，远端角色用 impostor/低模，或只保留 1 个可交互角色。

## 10. 验收方法

1. 构建后跑索引校验：138/138 路径、三角面、包围盒、材质、贴图、动画、许可。
2. 组合查询输出 `budget.status=within-budget`；未合并 draw calls 超 120 时必须有 `optimization`。
3. Godot 运行时用 `Performance.get_monitor` 采样：
   - `RENDER_TOTAL_DRAW_CALLS_IN_FRAME`；
   - `RENDER_TOTAL_PRIMITIVES_IN_FRAME`；
   - `RENDER_VIDEO_MEM_USED`；
   - `TIME_FPS`。
4. Web 导出后在目标浏览器测 30 分钟，记录 P50/P95 frame time、内存峰值、加载时间。
5. 室内切换时卸载上一房间；三室内不常驻。
6. 任何超预算项写入 `reports/`，不静默通过。

## 11. 预算红线

| 红线 | 处理 |
|---|---|
| 单场景 >150k tris | 合并/删减/换低模 |
| 室内 >120 draw calls | MultiMesh/合批；仍超则删装饰 |
| 可见 >250 draw calls | 区域剔除/距离剔除 |
| 纹理 >40 MB | ASTC/ETC2、图集、降分辨率 |
| 内存 >220 MB | 按需加载、退出释放 |
| 同屏 >1 个 very-high 预制体 | LOD1 或分场景 |
| 同屏 >3 角色 | impostor/减角色 |
| 透明层 >2 | 删玻璃/改不透明 |
