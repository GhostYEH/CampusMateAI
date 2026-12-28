"""Curated semantic metadata for the 138 delivered assets.

This module is intentionally data-only: no file access, no GLB parsing.
`build_asset_index.py` merges these curated fields with verified GLB facts and
the original `asset-manifest-v2.json` record (which is preserved verbatim).

Design notes
------------
* `category` is the primary retrieval category (8 values, mirrors delivery
  folders). `categories` additionally carries functional space programmes
  (laboratory / classroom / library / ...), so a query like
  `category=laboratory` can match a lab bench, a lab prefab and a lab door.
* `compatibleGrammar` from the original manifest is a *placement* grammar
  (wall / floor / ground / road ...). It is preserved verbatim. The official
  15-value world grammar from `world-design/schemas/world-spec.schema.json`
  is stored separately as `worldGrammar`. Never conflate the two.
* `compatibleBiome` in the manifest mixes biome and sub-biome values
  (meadow / campus / indoor / library ...). It is preserved verbatim; the
  normalized official 8-value biome lives in `biome` / `biomes`, and the
  manifest values live in `landscape`.
"""

CATEGORIES = [
    "structure", "nature", "furniture", "equipment", "interactive",
    "decoration", "building", "character",
]

PROGRAMS = [
    "laboratory", "classroom", "library", "workshop", "office",
    "control-room", "storage", "circulation", "exhibition",
    "outdoor-campus", "landmark",
]

ROOMS = [
    "laboratory", "lab-annex", "classroom", "library-hall", "reading-room",
    "workshop-floor", "office", "control-room", "storage-room", "corridor",
    "entrance-lobby", "exhibition-hall", "outdoor-plaza", "campus-grounds",
    "landmark-terrace",
]

WORLD_GRAMMARS = [
    "archipelago", "district", "museum", "workshop", "laboratory",
    "training-ground", "job-site", "archive", "debate-hall", "studio",
    "observatory", "memory-palace", "spiral-tower", "bazaar", "theater",
]

BIOMES = ["urban", "industrial", "nature", "space", "abstract", "interior",
          "underwater", "historical"]

BUILDINGS = ["house", "library", "laboratory", "research-center", "workshop", "tower"]

PROGRAM_ROOMS = {
    "laboratory": ["laboratory", "lab-annex"],
    "classroom": ["classroom"],
    "library": ["library-hall", "reading-room"],
    "workshop": ["workshop-floor"],
    "office": ["office"],
    "control-room": ["control-room"],
    "storage": ["storage-room"],
    "circulation": ["corridor", "entrance-lobby"],
    "exhibition": ["exhibition-hall"],
    "outdoor-campus": ["outdoor-plaza", "campus-grounds"],
    "landmark": ["landmark-terrace"],
}

PROGRAM_BUILDINGS = {
    "laboratory": ["laboratory", "research-center", "workshop"],
    "classroom": ["library", "laboratory", "research-center"],
    "library": ["library", "research-center"],
    "workshop": ["workshop", "laboratory"],
    "office": ["research-center", "library"],
    "control-room": ["laboratory", "research-center", "tower"],
    "storage": ["laboratory", "workshop", "research-center"],
    "circulation": BUILDINGS,
    "exhibition": ["library", "laboratory", "research-center"],
    "outdoor-campus": BUILDINGS,
    "landmark": ["tower", "research-center"],
}

PROGRAM_GRAMMAR = {
    "laboratory": ["laboratory", "observatory"],
    "classroom": ["museum", "archive", "laboratory", "memory-palace", "debate-hall"],
    "library": ["archive", "museum", "memory-palace"],
    "workshop": ["workshop", "job-site"],
    "office": ["district", "archive"],
    "control-room": ["laboratory", "observatory"],
    "storage": ["laboratory", "workshop", "archive"],
    "circulation": ["district", "laboratory", "workshop", "museum", "archive",
                    "studio", "theater", "bazaar", "training-ground",
                    "memory-palace", "spiral-tower"],
    "exhibition": ["museum", "archive", "studio", "theater", "bazaar"],
    "outdoor-campus": ["archipelago", "district", "training-ground", "job-site"],
    "landmark": ["observatory", "spiral-tower", "district"],
}


def _m(category, subcategory, programs, tags, slot="", mount="floor",
       clearance=0.6, interaction="none", risks=None, note="",
       extra_biomes=None, stackable=False, extra_grammar=None):
    return {
        "category": category,
        "subcategory": subcategory,
        "programs": list(programs),
        "tags": list(tags),
        "slot": slot,
        "mount": mount,
        "clearanceM": clearance,
        "interaction": interaction,
        "risks": list(risks or []),
        "note": note,
        "extraBiomes": list(extra_biomes or []),
        "stackable": stackable,
        "extraGrammar": list(extra_grammar or []),
    }


META = {}


def add(ids, **kw):
    if isinstance(ids, str):
        ids = [ids]
    for i in ids:
        META[i] = _m(**kw)


# ===== Environment / modular building shell (17) ======================
add(["env.arch-01"], category="structure", subcategory="doorway",
    programs=["circulation", "laboratory", "classroom", "library", "workshop", "office"],
    tags=["门洞", "拱门", "入口", "doorway", "arch", "opening", "entry", "2m"],
    slot="shell.doorway", mount="wall", clearance=1.2, note="2 m 宽拱形门洞，不含门扇；需与 env.door-01 组合。")
add(["env.wall-corner-01"], category="structure", subcategory="corner-wall",
    programs=["circulation", "laboratory", "classroom", "library", "workshop", "office"],
    tags=["转角墙", "墙角", "corner wall", "corner", "modular", "2m"],
    slot="shell.corner", mount="floor", clearance=0.2, note="L 形转角，与 2 m 墙段同平面。")
add(["env.door-01"], category="structure", subcategory="door",
    programs=["circulation", "laboratory", "classroom", "library", "workshop"],
    tags=["圆拱门", "门扇", "拱形门", "arched door", "door", "entrance", "static"],
    slot="shell.door", mount="wall", clearance=1.2, interaction="openable-static",
    note="静态门扇；要开合动画需运行时加 AnimationPlayer 或换 int-door-*。")
add(["env.door-02"], category="structure", subcategory="door",
    programs=["circulation", "laboratory", "classroom", "library", "workshop"],
    tags=["方角门", "门扇", "方门", "square door", "door", "entrance", "static"],
    slot="shell.door", mount="wall", clearance=1.2, interaction="openable-static",
    note="静态门扇；门洞净宽需按 0.925 m 校验。")
add(["env.floor-tile-01"], category="structure", subcategory="floor",
    programs=["circulation", "laboratory", "classroom", "library", "workshop", "office"],
    tags=["地砖", "地板", "2x2", "floor tile", "floor", "modular", "grid"],
    slot="shell.floor", mount="ground", clearance=0, stackable=True, note="2×2 m 标准地砖。")
add(["env.floor-tile-02"], category="structure", subcategory="floor",
    programs=["circulation", "laboratory", "classroom", "library", "workshop", "office"],
    tags=["地砖", "半宽地砖", "1x2", "floor tile", "edge", "modular"],
    slot="shell.floor.edge", mount="ground", clearance=0, stackable=True, note="1×2 m 收边地砖。")
add(["env.floor-tile-03"], category="structure", subcategory="floor",
    programs=["circulation", "laboratory", "classroom", "library", "workshop", "office"],
    tags=["地砖", "小地砖", "1x1", "floor tile", "patch", "modular"],
    slot="shell.floor.patch", mount="ground", clearance=0, stackable=True, note="1×1 m 补块。")
add(["env.pillar-01"], category="structure", subcategory="pillar",
    programs=["circulation", "laboratory", "classroom", "library", "workshop"],
    tags=["方柱", "柱", "结构柱", "pillar", "column", "structural"],
    slot="shell.pillar", mount="floor", clearance=0.3, note="标准方柱，2.4 m 模数。")
add(["env.pillar-02"], category="structure", subcategory="pillar",
    programs=["circulation", "laboratory", "classroom", "library", "workshop"],
    tags=["宽柱", "柱", "门柱", "wide pillar", "column", "entrance"],
    slot="shell.pillar.wide", mount="floor", clearance=0.4, note="宽柱，适合入口两侧。")
add(["env.platform-01"], category="structure", subcategory="platform",
    programs=["laboratory", "workshop", "circulation", "exhibition"],
    tags=["金属平台", "平台", "设备基座", "metal platform", "platform", "1.2m"],
    slot="shell.platform", mount="floor", clearance=0.3, stackable=True,
    note="1.2×1.2 m 金属平台，可作设备基座。")
add(["env.platform-02"], category="structure", subcategory="platform",
    programs=["laboratory", "workshop", "circulation", "exhibition"],
    tags=["加高平台", "平台", "台阶", "raised platform", "platform", "0.36m"],
    slot="shell.platform.raised", mount="floor", clearance=0.3, stackable=True,
    note="加高平台，0.36 m 高差。")
add(["env.railing-01"], category="structure", subcategory="railing",
    programs=["circulation", "laboratory", "workshop", "exhibition"],
    tags=["护栏", "栏杆", "防护", "railing", "guardrail", "safety"],
    slot="shell.railing", mount="edge", clearance=0.1, note="平台/高差边缘防护。")
add(["env.stairs-01"], category="structure", subcategory="stairs",
    programs=["circulation", "laboratory", "classroom", "library", "workshop"],
    tags=["楼梯", "台阶", "封闭楼梯", "stairs", "staircase", "2.5m"],
    slot="shell.stairs", mount="floor", clearance=1.4,
    note="封闭楼梯，约 2.5 m 层高；缺 0.3–0.6 m 小高差坡道。")
add(["env.wall-01"], category="structure", subcategory="wall",
    programs=["circulation", "laboratory", "classroom", "library", "workshop", "office"],
    tags=["墙", "墙体", "2x2.4", "wall", "modular", "partition"],
    slot="shell.wall", mount="floor", clearance=0.1, stackable=True, note="2×2.4 m 标准墙。")
add(["env.wall-low-01"], category="structure", subcategory="low-wall",
    programs=["circulation", "laboratory", "classroom", "library", "office"],
    tags=["半高墙", "矮墙", "隔断", "low wall", "half wall", "1.2m"],
    slot="shell.wall.low", mount="floor", clearance=0.1, stackable=True,
    note="1.2 m 半高墙，可作实验区隔断。")
add(["env.window-01"], category="structure", subcategory="window",
    programs=["circulation", "laboratory", "classroom", "library", "office"],
    tags=["宽窗", "窗墙", "4m", "window wall", "window", "daylight", "glass"],
    slot="shell.window.wide", mount="wall", clearance=0.2, extra_biomes=["interior"],
    risks=["玻璃为 alphaMode=BLEND，Compatibility 下无折射，且叠窗会增加透明 overdraw。"],
    note="4 m 宽窗墙，窗台约 0.9 m。")
add(["env.window-02"], category="structure", subcategory="window",
    programs=["circulation", "laboratory", "classroom", "library", "office"],
    tags=["圆窗", "窗墙", "圆窗墙", "round window", "window", "feature"],
    slot="shell.window.round", mount="wall", clearance=0.2, extra_biomes=["interior"],
    risks=["圆窗窗格几何较碎，单件 216 tris；成排布置时注意合并网格。"],
    note="圆窗墙，适合观测台/塔身。")

# ===== Furniture, first batch (11) ====================================
add(["furn.bookshelf-01"], category="furniture", subcategory="shelving",
    programs=["library", "classroom", "office", "storage"],
    tags=["书柜", "书架", "开架", "bookshelf", "open shelf", "archive", "library"],
    slot="library.shelf", clearance=0.9, note="开架书柜，靠墙布置，通道侧留 0.9 m。")
add(["furn.bookshelf-02"], category="furniture", subcategory="shelving",
    programs=["library", "classroom", "office", "storage"],
    tags=["书柜", "书架", "闭架", "bookshelf", "closed shelf", "archive", "storage"],
    slot="library.shelf.closed", clearance=0.9, note="闭架书柜，适合档案/储物。")
add(["furn.cabinet-01"], category="furniture", subcategory="cabinet",
    programs=["laboratory", "storage", "office", "workshop"],
    tags=["低柜", "柜", "储物柜", "cabinet", "low cabinet", "storage"],
    slot="storage.cabinet", clearance=0.7, note="低柜，可靠墙或作工作台侧柜。")
add(["furn.cabinet-02"], category="furniture", subcategory="cabinet",
    programs=["laboratory", "storage", "office", "workshop"],
    tags=["抽屉柜", "柜", "抽屉", "drawer cabinet", "cabinet", "tools"],
    slot="storage.drawers", clearance=0.7, note="抽屉柜，需预留抽屉拉出空间。")
add(["furn.chair-01"], category="furniture", subcategory="seating",
    programs=["office", "classroom", "control-room", "laboratory"],
    tags=["办公椅", "椅子", "座椅", "office chair", "chair", "seating", "swivel"],
    slot="seating.task", clearance=0.6, note="办公椅，座高约 0.45 m；配 0.75 m 桌高。")
add(["furn.chair-02"], category="furniture", subcategory="seating",
    programs=["classroom", "library", "office", "laboratory"],
    tags=["木椅", "椅子", "座椅", "wooden chair", "chair", "seating"],
    slot="seating.wood", clearance=0.6, note="木椅，适合教室/阅览。")
add(["furn.desk-01"], category="furniture", subcategory="desk",
    programs=["office", "classroom", "laboratory"],
    tags=["办公桌", "书桌", "桌子", "desk", "table", "work surface"],
    slot="desk.work", clearance=0.75, note="办公桌，桌面约 0.75 m 高。")
add(["furn.display-case-01"], category="furniture", subcategory="display",
    programs=["exhibition", "library", "laboratory"],
    tags=["展示柜", "玻璃展示台", "展台", "display case", "vitrine", "exhibit"],
    slot="exhibition.case", clearance=0.8,
    risks=["玻璃材质在 Compatibility 下透明排序开销；连续展柜建议合并网格。"],
    note="玻璃展示台，适合展品/样本。")
add(["furn.stool-01"], category="furniture", subcategory="seating",
    programs=["laboratory", "workshop"],
    tags=["高脚凳", "凳子", "实验凳", "stool", "lab stool", "high stool"],
    slot="seating.lab", clearance=0.6, note="高脚凳，配 1.0–1.1 m 高工作台。")
add(["furn.storage-cart-01"], category="furniture", subcategory="cart",
    programs=["laboratory", "storage", "workshop"],
    tags=["推车", "手推车", "储物车", "cart", "trolley", "mobile storage"],
    slot="storage.cart", clearance=0.8, note="移动推车，需留出推拉路径。")
add(["furn.workbench-01"], category="furniture", subcategory="workbench",
    programs=["laboratory", "workshop"],
    tags=["工作台", "实验台", "操作台", "workbench", "lab bench", "standing desk", "1.07m"],
    slot="lab.workbench", clearance=0.9, note="1.07 m 高站立工作台，适合实验操作；桌面 1.21×1.13 m。")

# ===== Equipment, first batch (10) ====================================
add(["eq.computer-terminal-01"], category="equipment", subcategory="terminal",
    programs=["laboratory", "control-room", "classroom", "library"],
    tags=["计算机终端", "终端", "电脑", "computer terminal", "terminal", "query", "workstation"],
    slot="control.terminal", clearance=0.7, note="桌面终端，屏幕朝玩家动线。")
add(["eq.control-console-01"], category="equipment", subcategory="console",
    programs=["control-room", "laboratory"],
    tags=["控制台", "主控台", "console", "control desk", "operation"],
    slot="control.console", clearance=0.9, note="落地控制台，操作面朝玩家；占地约 1.02×1.12 m。")
add(["eq.display-screen-01"], category="equipment", subcategory="screen",
    programs=["classroom", "laboratory", "control-room", "exhibition"],
    tags=["显示屏", "屏幕", "壁挂", "display screen", "screen", "wall mounted", "briefing"],
    slot="display.wall", mount="wall", clearance=0.4, note="壁挂显示屏，可作任务板/数据墙。")
add(["eq.industrial-machine-01"], category="equipment", subcategory="industrial-machine",
    programs=["laboratory", "workshop"],
    tags=["工业机", "观察窗", "机器", "industrial machine", "machine", "observation window"],
    slot="lab.machine", clearance=0.8, extra_biomes=["industrial"],
    risks=["428 tris；玻璃观察窗增加一次透明绘制。"],
    note="带观察窗的工业设备，适合实验室/工坊。")
add(["eq.industrial-machine-02"], category="equipment", subcategory="industrial-machine",
    programs=["laboratory", "workshop"],
    tags=["管线", "接口机", "工业机", "pipe manifold", "industrial machine", "utility"],
    slot="lab.utility", clearance=0.7, extra_biomes=["industrial"],
    note="管线接口机，靠墙布置，管线朝上。")
add(["eq.industrial-machine-03"], category="equipment", subcategory="hopper",
    programs=["laboratory", "workshop", "storage"],
    tags=["料斗", "方形料斗", "供料", "hopper", "feeder", "bulk"],
    slot="lab.hopper", clearance=0.7, extra_biomes=["industrial"],
    note="方形料斗，适合样本/物料流程。")
add(["eq.lab-equipment-01"], category="equipment", subcategory="scanner",
    programs=["laboratory"],
    tags=["扫描门", "实验设备", "检测门", "scanner", "scan gate", "lab equipment"],
    slot="lab.scanner", clearance=1.2, extra_biomes=["industrial"],
    note="落地扫描门，玩家可穿过；需在门洞两侧留 1.2 m。")
add(["eq.lab-equipment-02"], category="equipment", subcategory="lab-bench",
    programs=["laboratory"],
    tags=["实验台", "分析台", "实验分析台", "analysis table", "lab bench", "low table", "sample"],
    slot="lab.analysis-bench", clearance=0.8, extra_biomes=["industrial"],
    risks=["高度仅 0.44 m，是低矮分析台，不是站立实验台；站立操作请用 furn.workbench-01（1.07 m）。"],
    note="0.44 m 高低台，适合坐着分析/放置样本，不适合站立操作。")
add(["eq.storage-equipment-01"], category="equipment", subcategory="storage",
    programs=["laboratory", "storage"],
    tags=["储物罐", "高罐", "样本罐", "storage canister", "canister", "cylinder"],
    slot="storage.canister", clearance=0.6, extra_biomes=["industrial"],
    note="高储物罐，靠墙或角落。")
add(["eq.storage-equipment-02"], category="equipment", subcategory="storage",
    programs=["laboratory", "storage", "workshop"],
    tags=["周转箱", "储物箱", "料箱", "crate", "storage bin", "tote"],
    slot="storage.crate", clearance=0.5, extra_biomes=["industrial"], stackable=True,
    note="周转箱，可堆叠；建议 2–3 个一组。")

# ===== Decoration, first batch (9) ====================================
add(["deco.books-01"], category="decoration", subcategory="books",
    programs=["library", "classroom", "office", "exhibition"],
    tags=["书堆", "书", "档案", "books", "book stack", "paper", "archive"],
    slot="decor.books", mount="tabletop", clearance=0.1, note="桌面书堆，随机 15–25° 旋转。")
add(["deco.ceiling-lamp-01"], category="decoration", subcategory="lamp",
    programs=["laboratory", "classroom", "library", "office", "control-room", "exhibition"],
    tags=["吊灯", "天花灯", "照明", "ceiling lamp", "pendant", "lighting"],
    slot="lighting.ceiling", mount="ceiling", clearance=0, interaction="light",
    note="天花吊灯，悬挂高度按层高 2.4–4.0 m 调整。")
add(["deco.container-01"], category="decoration", subcategory="container",
    programs=["laboratory", "storage", "workshop"],
    tags=["圆桶", "容器", "桶", "barrel", "container", "drum"],
    slot="decor.container", clearance=0.4, extra_biomes=["industrial"], note="圆桶容器，靠墙/设备旁。")
add(["deco.container-02"], category="decoration", subcategory="bin",
    programs=["classroom", "office", "library", "outdoor-campus"],
    tags=["垃圾桶", "垃圾箱", "bin", "trash", "waste"],
    slot="decor.bin", clearance=0.3, note="垃圾桶，放长椅/路标旁，不占主路。")
add(["deco.prop-01"], category="decoration", subcategory="ornament",
    programs=["exhibition", "laboratory", "outdoor-campus"],
    tags=["方尖碑", "摆件", "纪念物", "obelisk", "ornament", "monument"],
    slot="decor.ornament", clearance=0.4, note="方尖碑摆件，可作小地标。")
add(["deco.prop-02"], category="decoration", subcategory="ornament",
    programs=["laboratory", "workshop", "exhibition"],
    tags=["齿轮", "摆件", "机械", "gear ornament", "cog", "mechanism", "decor"],
    slot="decor.mechanism", clearance=0.4, extra_biomes=["industrial"],
    note="齿轮摆件，可作机械主题装饰；不是可转动机构。")
add(["deco.desk-lamp-01"], category="decoration", subcategory="lamp",
    programs=["office", "library", "laboratory", "classroom"],
    tags=["台灯", "桌面灯", "照明", "desk lamp", "task light", "lighting"],
    slot="lighting.desk", mount="tabletop", clearance=0, interaction="light",
    note="桌面台灯，需放在 0.75–1.0 m 桌面。")
add(["deco.plant-01"], category="decoration", subcategory="plant",
    programs=["laboratory", "classroom", "library", "office", "exhibition", "outdoor-campus"],
    tags=["盆栽", "植物", "绿植", "potted plant", "plant", "greenery"],
    slot="decor.plant", clearance=0.3, note="盆栽，入口两侧/角落成组。")
add(["deco.wall-lamp-01"], category="decoration", subcategory="lamp",
    programs=["laboratory", "classroom", "library", "office", "control-room"],
    tags=["壁灯", "墙面灯", "照明", "wall lamp", "sconce", "lighting"],
    slot="lighting.wall", mount="wall", clearance=0, interaction="light",
    note="壁灯，y≈2.2 m，门两侧对称。")

# ===== Interactive, first batch (7) ===================================
add(["int.button-01"], category="interactive", subcategory="button",
    programs=["control-room", "laboratory"],
    tags=["圆形地钮", "按钮", "地钮", "round button", "floor button", "press"],
    slot="interaction.button", mount="floor", clearance=0.5, interaction="press",
    extra_biomes=["abstract"], extra_grammar=["training-ground", "theater"],
    note="圆形地钮；需要 CollisionShape/Area3D 触发。")
add(["int.button-02"], category="interactive", subcategory="button",
    programs=["control-room", "laboratory"],
    tags=["方形地钮", "按钮", "地钮", "square button", "floor button", "press"],
    slot="interaction.button.square", mount="floor", clearance=0.5, interaction="press",
    extra_biomes=["abstract"], extra_grammar=["training-ground", "theater"],
    note="方形地钮；需要触发体。")
add(["int.holographic-projector-01"], category="interactive", subcategory="projector",
    programs=["laboratory", "exhibition", "control-room"],
    tags=["全息投影", "投影台", "全息", "holographic projector", "hologram", "display"],
    slot="interaction.hologram", clearance=0.8, interaction="activate",
    extra_biomes=["abstract"], risks=["全息内容需 SubViewport/Shader 实现；资产本身只有投影台底座。"],
    note="全息投影台；可配合 SubViewport 显示矩阵/数据。")
add(["int.interactive-pedestal-01"], category="interactive", subcategory="pedestal",
    programs=["laboratory", "exhibition", "control-room"],
    tags=["交互基座", "基座", "操作台", "interactive pedestal", "pedestal", "console base"],
    slot="interaction.pedestal", clearance=0.9, interaction="activate",
    extra_biomes=["abstract"], note="交互基座，可放全息/屏幕组件。")
add(["int.lever-01"], category="interactive", subcategory="lever",
    programs=["control-room", "laboratory", "workshop"],
    tags=["操纵杆", "拉杆", "拨杆", "lever", "joystick", "toggle"],
    slot="interaction.lever", clearance=0.6, interaction="toggle",
    extra_biomes=["abstract"], note="单杆操纵杆；需运行时旋转动画。")
add(["int.switch-01"], category="interactive", subcategory="switch",
    programs=["control-room", "laboratory", "classroom"],
    tags=["开关", "墙面开关", "电源", "switch", "wall switch", "toggle"],
    slot="interaction.switch", mount="wall", clearance=0.3, interaction="toggle",
    extra_biomes=["abstract"], note="墙面开关，y≈1.2 m。")
add(["int.task-marker-01"], category="interactive", subcategory="marker",
    programs=["outdoor-campus", "circulation", "laboratory"],
    tags=["任务标记", "任务箭头", "任务点", "task marker", "quest marker", "waypoint"],
    slot="interaction.quest", mount="floor", clearance=0.2, interaction="quest",
    extra_biomes=["abstract"], note="地面任务柱；不是 billboard 感叹号。")

# ===== Nature / terrain / outdoor infrastructure (45) =================
add(["nat.grass"], category="nature", subcategory="ground",
    programs=["outdoor-campus"], tags=["草地", "草坪", "地表", "grass", "lawn", "ground", "2x2"],
    slot="terrain.ground", mount="ground", clearance=0, stackable=True, note="2×2 m 草地瓦片。")
add(["nat.path-straight", "nat.path-corner", "nat.path-cross"], category="nature", subcategory="path",
    programs=["outdoor-campus"], tags=["石板路", "石路", "小径", "stone path", "path", "paving", "2x2"],
    slot="terrain.path", mount="ground", clearance=0, stackable=True,
    note="2×2 m 石板路模块；直/转/十字可拼。")
add(["nat.path-tile"], category="nature", subcategory="path",
    programs=["outdoor-campus"], tags=["石板铺地", "广场铺装", "铺地", "paving", "plaza", "stone tile", "2x2"],
    slot="terrain.plaza", mount="ground", clearance=0, stackable=True, note="2×2 m 广场铺地。")
add(["nat.water-straight", "nat.water-bend", "nat.water-cross"], category="nature", subcategory="water",
    programs=["outdoor-campus"], tags=["水渠", "水道", "water channel", "canal", "water", "2x2"],
    slot="terrain.water", mount="ground", clearance=0, stackable=True,
    risks=["静态水面，无流动 shader；透明面片增加 overdraw。"],
    note="2×2 m 水渠模块；直/转/十字。")
add(["nat.water-tile"], category="nature", subcategory="water",
    programs=["outdoor-campus"], tags=["水面", "池塘", "water surface", "pond", "water", "2x2"],
    slot="terrain.water.surface", mount="ground", clearance=0, stackable=True,
    risks=["半透明静态面片，无折射/反射；大面积水面在 Web 上需控制层数。"],
    note="2×2 m 水面。")
add(["pir.sand-patch"], category="nature", subcategory="ground",
    programs=["outdoor-campus"], tags=["沙地", "沙", "sand", "beach", "ground", "2x2"],
    slot="terrain.sand", mount="ground", clearance=0, stackable=True, note="2×2 m 沙地。")
add(["sur.dirt-floor"], category="nature", subcategory="ground",
    programs=["outdoor-campus"], tags=["夯土", "泥地", "土地", "dirt", "packed earth", "ground", "2x2"],
    slot="terrain.dirt", mount="ground", clearance=0, stackable=True, note="2×2 m 夯土地面。")
add(["nat-cliff", "nat-cliff-top", "nat-cliff-corner", "nat-cliff-steps"], category="nature", subcategory="cliff",
    programs=["outdoor-campus"], tags=["崖壁", "崖顶", "断崖", "cliff", "cliff top", "terrain", "modular"],
    slot="terrain.cliff", mount="ground", clearance=0.3, stackable=True,
    risks=["崖壁拼块无 LOD；高处/远景使用需合并或替换为低模。"],
    note="2×2×2 m 崖壁模块；台阶件可走。")
add(["nat-waterfall"], category="nature", subcategory="cliff",
    programs=["outdoor-campus"], tags=["瀑布", "崖壁瀑布", "waterfall", "cliff", "water feature"],
    slot="terrain.waterfall", mount="ground", clearance=0.4,
    risks=["静态瀑布，无粒子/流动；需要运行时补 VFX。"],
    note="崖壁瀑布模块，静态几何。")
add(["nat-rock-a", "nat-rock-b"], category="nature", subcategory="rock",
    programs=["outdoor-campus"], tags=["岩石", "大岩石", "rock", "boulder", "nature"],
    slot="terrain.rock.large", mount="ground", clearance=0.4, note="大岩石，可作边界/地标。")
add(["nat-rock-small"], category="nature", subcategory="rock",
    programs=["outdoor-campus"], tags=["小石块", "碎石", "rock", "stone", "small rock"],
    slot="terrain.rock.small", mount="ground", clearance=0.1, note="小石块，装饰/路径边缘。")
add(["nat-stone-tall"], category="nature", subcategory="rock",
    programs=["outdoor-campus"], tags=["立石", "石柱", "standing stone", "monolith", "landmark"],
    slot="terrain.stone.tall", mount="ground", clearance=0.4, note="立石，可作小地标。")
add(["nat-tree-oak", "nat-tree-broad", "nat-tree-pine", "nat-tree-pine-round", "nat-tree-small"],
    category="nature", subcategory="tree", programs=["outdoor-campus"],
    tags=["树", "乔木", "橡树", "松树", "tree", "oak", "pine", "canopy", "vegetation"],
    slot="terrain.tree", mount="ground", clearance=0.8,
    risks=["全部树木无 LOD；成片种植必须用 MultiMeshInstance3D 或补 LOD1。"],
    note="风格化树木；单棵 62–204 tris，适合实例化。")
add(["nat-bush-large", "nat-bush", "nat-bush-small"], category="nature", subcategory="bush",
    programs=["outdoor-campus"], tags=["灌木", "绿篱", "bush", "shrub", "hedge", "vegetation"],
    slot="terrain.bush", mount="ground", clearance=0.4, note="灌木，可作路径边缘/遮挡。")
add(["nat-grass-tuft", "nat-grass-small"], category="nature", subcategory="grass",
    programs=["outdoor-campus"], tags=["草丛", "矮草", "草簇", "grass tuft", "grass", "detail"],
    slot="terrain.grass.detail", mount="ground", clearance=0, note="草丛细节，适合实例化散布。")
add(["nat-flower-red", "nat-flower-yellow", "nat-flower-purple"], category="nature", subcategory="flower",
    programs=["outdoor-campus"], tags=["花", "野花", "flower", "wildflower", "color accent", "detail"],
    slot="terrain.flower", mount="ground", clearance=0, note="三色野花，成组点缀。")
add(["nat-mushroom"], category="nature", subcategory="mushroom",
    programs=["outdoor-campus"], tags=["蘑菇", "菌类", "mushroom", "fungus", "detail"],
    slot="terrain.mushroom", mount="ground", clearance=0, note="红蘑菇，林下细节。")
add(["nat-log", "nat-stump"], category="nature", subcategory="log",
    programs=["outdoor-campus"], tags=["倒木", "树桩", "枯木", "fallen log", "stump", "deadwood"],
    slot="terrain.deadwood", mount="ground", clearance=0.5, note="倒木/树桩，可作自然障碍。")
add(["nat-bridge-wood", "nat-bridge-stone"], category="nature", subcategory="bridge",
    programs=["outdoor-campus"], tags=["桥", "木桥", "石桥", "bridge", "footbridge", "water crossing"],
    slot="terrain.bridge", mount="ground", clearance=1.2,
    risks=["桥面无碰撞体；需要生成盒体/三角网碰撞，并校验栏杆高度。"],
    note="人行桥，跨度约 2 m 级；需与水域宽度匹配。")
add(["nat-fence", "nat-fence-gate"], category="nature", subcategory="fence",
    programs=["outdoor-campus"], tags=["栅栏", "围栏", "栅栏门", "fence", "gate", "boundary"],
    slot="terrain.fence", mount="ground", clearance=0.3, note="2 m 木栅栏；门为静态。")
add(["road-straight", "road-bend", "road-cross"], category="nature", subcategory="road",
    programs=["outdoor-campus"], tags=["柏油路", "道路", "马路", "road", "asphalt", "street", "4x4"],
    slot="terrain.road", mount="ground", clearance=0, stackable=True,
    extra_biomes=["urban"], note="4×4 m 道路模块；直/弯/十字。")
add(["road-sidewalk"], category="nature", subcategory="road",
    programs=["outdoor-campus"], tags=["人行道", "路缘", "sidewalk", "pavement", "curb", "4m"],
    slot="terrain.sidewalk", mount="ground", clearance=0, stackable=True,
    extra_biomes=["urban"], note="4 m 人行道边。")
add(["road-bridge"], category="nature", subcategory="bridge",
    programs=["outdoor-campus"], tags=["公路桥", "车行桥", "road bridge", "bridge", "vehicle"],
    slot="terrain.road.bridge", mount="ground", clearance=1.4,
    risks=["桥面较宽，需校验与道路模块的接缝和碰撞。"],
    extra_biomes=["urban"], note="公路桥，需与道路模块对齐。")

# ===== Furniture, batch 2 indoor (12) ================================
add(["furn-bookcase-open"], category="furniture", subcategory="shelving",
    programs=["library", "classroom", "office", "storage"],
    tags=["书柜", "开架书柜", "大书柜", "bookcase", "open shelf", "library", "archive"],
    slot="library.shelf.large", clearance=0.9, note="大型开架书柜，靠墙。")
add(["furn-bookcase-wide"], category="furniture", subcategory="shelving",
    programs=["library", "classroom", "office", "storage"],
    tags=["宽书柜", "书柜", "bookcase", "wide shelf", "library", "archive"],
    slot="library.shelf.wide", clearance=0.9, note="宽书柜，适合整面墙。")
add(["furn-bench", "furn-bench-cushion"], category="furniture", subcategory="seating",
    programs=["library", "classroom", "outdoor-campus", "exhibition"],
    tags=["长椅", "长凳", "软垫长椅", "bench", "seating", "waiting"],
    slot="seating.bench", clearance=0.7, note="长椅，可靠墙/沿窗；软垫版适合阅览。")
add(["furn-chair-modern", "furn-chair-desk"], category="furniture", subcategory="seating",
    programs=["classroom", "library", "office", "laboratory"],
    tags=["椅子", "软椅", "学习椅", "modern chair", "desk chair", "student chair", "seating"],
    slot="seating.student", clearance=0.6, note="学生/阅览座椅，配 0.75 m 桌高。")
add(["furn-desk-corner"], category="furniture", subcategory="desk",
    programs=["office", "classroom", "library"],
    tags=["转角书桌", "书桌", "转角桌", "corner desk", "desk", "study"],
    slot="desk.corner", clearance=0.8, note="转角书桌，适合角落工位。")
add(["furn-laptop"], category="furniture", subcategory="device",
    programs=["office", "classroom", "library", "laboratory"],
    tags=["笔记本电脑", "电脑", "laptop", "notebook", "computer", "device"],
    slot="desk.laptop", mount="tabletop", clearance=0.1, note="桌面笔记本，需配桌面。")
add(["furn-monitor"], category="furniture", subcategory="screen",
    programs=["office", "classroom", "control-room", "laboratory"],
    tags=["显示器", "屏幕", "monitor", "screen", "desktop", "display"],
    slot="desk.monitor", mount="tabletop", clearance=0.2, note="桌面显示器，需配桌面。")
add(["furn-fridge"], category="furniture", subcategory="appliance",
    programs=["storage", "office", "laboratory"],
    tags=["冰箱", "冷藏", "fridge", "refrigerator", "appliance", "sample storage"],
    slot="storage.fridge", clearance=0.7, extra_biomes=["industrial"],
    note="冰箱，可靠墙；样本冷藏语义需运行时标注。")
add(["furn-coat-rack"], category="furniture", subcategory="coat-rack",
    programs=["office", "classroom", "library", "circulation"],
    tags=["衣帽架", "挂衣架", "coat rack", "hanger", "entrance"],
    slot="entry.coat-rack", clearance=0.5, note="落地衣帽架，入口附近。")
add(["furn-books"], category="furniture", subcategory="books",
    programs=["library", "classroom", "office", "exhibition"],
    tags=["书籍", "成摞书", "books", "book stack", "paper", "study"],
    slot="decor.books.large", mount="tabletop", clearance=0.1, note="成摞书籍，桌面/书架。")

# ===== Equipment / education, batch 2 indoor (10) =====================
add(["eq-lab-terminal"], category="equipment", subcategory="terminal",
    programs=["laboratory", "control-room", "classroom"],
    tags=["实验终端", "终端机", "lab terminal", "terminal", "workstation", "data entry"],
    slot="control.terminal.lab", clearance=0.7, extra_biomes=["industrial"],
    note="实验终端机，桌面/落地均可；屏幕朝操作者。")
add(["eq-data-screen"], category="equipment", subcategory="screen",
    programs=["laboratory", "classroom", "control-room", "exhibition"],
    tags=["数据屏", "屏幕", "数据墙", "data screen", "dashboard", "display"],
    slot="display.data", mount="wall", clearance=0.4, extra_biomes=["industrial"],
    note="数据屏，壁挂/支架；适合实验数据/矩阵结果。")
add(["eq-display-wall"], category="equipment", subcategory="display",
    programs=["classroom", "laboratory", "exhibition", "control-room"],
    tags=["展示墙", "整面墙", "display wall", "video wall", "briefing", "exhibition"],
    slot="display.wall.large", mount="wall", clearance=0.8,
    note="整面展示墙；需较大墙面，建议 4 m 以上。")
add(["eq-sample-tray"], category="equipment", subcategory="sample",
    programs=["laboratory"],
    tags=["样本托盘", "托盘", "sample tray", "tray", "specimen"],
    slot="lab.sample.tray", mount="tabletop", clearance=0.1, extra_biomes=["industrial"],
    note="样本托盘，放在 0.44–1.07 m 台面。")
add(["eq-sample-container"], category="equipment", subcategory="storage",
    programs=["laboratory", "storage"],
    tags=["样本容器", "样本罐", "sample container", "specimen jar", "storage"],
    slot="lab.sample.container", mount="tabletop", clearance=0.1, extra_biomes=["industrial"],
    note="样本容器，桌面/柜内。")
add(["eq-gear"], category="equipment", subcategory="mechanical",
    programs=["laboratory", "workshop", "exhibition"],
    tags=["齿轮", "大齿轮", "机械传动", "gear", "cog", "mechanical", "mechanism"],
    slot="lab.mechanism", mount="wall", clearance=0.5, extra_biomes=["industrial"],
    note="大齿轮，可作机械原理展示；不是完整传动系。")
add(["eq-conveyor"], category="equipment", subcategory="conveyor",
    programs=["laboratory", "workshop", "storage"],
    tags=["传送带", "输送", "conveyor", "belt", "material flow"],
    slot="lab.conveyor", clearance=0.8, extra_biomes=["industrial"],
    risks=["长条设备，需校验与工作台/通道的间距；无动画。"],
    note="传送带，静态；需要运行时滚动 shader 或动画。")
add(["eq-button-panel"], category="equipment", subcategory="button",
    programs=["laboratory", "control-room", "classroom"],
    tags=["地面按钮", "圆按钮", "按钮面板", "floor button", "button panel", "control"],
    slot="interaction.button.panel", mount="floor", clearance=0.5, interaction="press",
    extra_biomes=["industrial", "abstract"], note="地面圆按钮，适合矩阵/实验步骤输入。")
add(["eq-hoist"], category="equipment", subcategory="hoist",
    programs=["laboratory", "workshop"],
    tags=["吊机", "小型吊机", "起重", "hoist", "crane", "lifting"],
    slot="lab.hoist", clearance=1.0, extra_biomes=["industrial"],
    risks=["564 tris；吊臂高度较高，需检查层高 2.4 m 下是否穿模。"],
    note="小型吊机，适合工坊/重物实验。")
add(["eq-machine-window"], category="equipment", subcategory="industrial-machine",
    programs=["laboratory", "workshop"],
    tags=["观察窗", "机器", "工业机", "machine window", "industrial machine", "observation"],
    slot="lab.machine.window", clearance=0.8, extra_biomes=["industrial"],
    note="带观察窗的机器，适合靠墙。")

# ===== Interactive, batch 2 indoor (5) ===============================
add(["int-door-arch", "int-door-square"], category="interactive", subcategory="door",
    programs=["circulation", "laboratory", "classroom", "library"],
    tags=["可交互门", "圆顶门", "方门", "interactive door", "door", "portal", "static"],
    slot="interaction.door", mount="wall", clearance=1.2, interaction="openable-static",
    extra_biomes=["abstract"],
    risks=["collisionType=none；作为门必须补碰撞/触发器，否则玩家可穿模。"],
    note="可交互门外观，静态；开合动画需运行时实现。")
add(["int-door-sliding"], category="interactive", subcategory="door",
    programs=["circulation", "laboratory", "control-room"],
    tags=["滑动门", "舱门", "实验室门", "sliding door", "airlock", "sci-fi door"],
    slot="interaction.door.sliding", mount="wall", clearance=1.2, interaction="openable-static",
    extra_biomes=["industrial", "abstract"],
    risks=["collisionType=none；滑动门必须有触发器与碰撞代理，否则可穿模。"],
    note="实验室滑动舱门，2.2 m 高；需运行时位移。")
add(["int-plate"], category="interactive", subcategory="pressure-plate",
    programs=["laboratory", "control-room"],
    tags=["压力板", "踏板", "pressure plate", "floor plate", "trigger"],
    slot="interaction.plate", mount="floor", clearance=0.4, interaction="press",
    extra_biomes=["abstract"], extra_grammar=["training-ground"],
    note="方形压力板；需 Area3D/碰撞触发。")
add(["int-direction-arrow"], category="interactive", subcategory="wayfinding",
    programs=["circulation", "outdoor-campus", "laboratory"],
    tags=["指示箭头", "地面箭头", "导视", "direction arrow", "wayfinding", "floor decal"],
    slot="interaction.arrow", mount="ground", clearance=0, interaction="none",
    extra_biomes=["abstract"], note="地面指示箭头，贴地放置。")

# ===== Building prefabs (6) ==========================================
add(["arch.house-01"], category="building", subcategory="house",
    programs=["outdoor-campus", "classroom"],
    tags=["民宅", "住宅", "小屋", "house", "residence", "cottage", "prefab", "shell"],
    slot="site.building", mount="ground", clearance=2.0,
    risks=["建筑为外壳，室内是独立场景；不可在开放地图中直接摆放室内家具。",
           "2902 tris，无 LOD；街区重复时建议 LOD1/实例化。"],
    note="6.1×3.66×6.5 m 单层民宅外壳，含标牌。")
add(["arch.library-01"], category="building", subcategory="library",
    programs=["library", "classroom", "exhibition", "landmark"],
    tags=["图书馆", "藏书楼", "library", "archive", "learning center", "prefab", "shell"],
    slot="site.building", mount="ground", clearance=2.5,
    risks=["5406 tris，无 LOD；2 层窗洞重复，远景需 LOD1。",
           "外壳 only；24×18 m 室内无法由该预制体容纳，室内需模块化搭建。"],
    note="14.1×6.06×10.5 m 两层图书馆外壳。")
add(["arch.laboratory-01"], category="building", subcategory="laboratory",
    programs=["laboratory", "classroom", "landmark"],
    tags=["实验楼", "实验室", "science building", "laboratory", "lab", "prefab", "shell", "physics"],
    slot="site.building", mount="ground", clearance=2.5,
    risks=["9522 tris，全库最重；Web 端必须出 LOD1 或限制同屏数量。",
           "玻璃幕墙模块堆叠，透明面多，overdraw 风险高。",
           "外壳 only；10.1×10.5 m，小于矩阵课程的 24×18 m 室内，不能直接当室内用。"],
    note="10.1×6.06×10.5 m 两层实验楼外壳，含中英标牌。")
add(["arch.research-center-01"], category="building", subcategory="research-center",
    programs=["laboratory", "control-room", "exhibition", "landmark"],
    tags=["研究中心", "研究院", "research center", "institute", "prefab", "shell", "observatory"],
    slot="site.building", mount="ground", clearance=3.0,
    risks=["7314 tris，无 LOD；屋顶观测台增加轮廓复杂度。"],
    note="14.1×8.4×10.5 m 两层 + 屋顶观测台。")
add(["arch.workshop-01"], category="building", subcategory="workshop",
    programs=["workshop", "storage", "laboratory"],
    tags=["工坊", "车间", "workshop", "maker space", "factory", "prefab", "shell"],
    slot="site.building", mount="ground", clearance=2.0,
    risks=["1698 tris，较轻；但外壳 only，设备需另置。"],
    note="12.0×3.66×6.5 m 单层工坊外壳。")
add(["arch.tower-01"], category="building", subcategory="tower",
    programs=["landmark", "laboratory", "exhibition"],
    tags=["钟塔", "塔楼", "地标", "clock tower", "tower", "landmark", "prefab", "shell"],
    slot="site.landmark", mount="ground", clearance=2.5,
    risks=["8094 tris，全库第二重；3 层窗洞重复，必须 LOD1 用于远景。",
           "塔顶无塔冠，天际线简单；缺塔冠资产。"],
    note="6.1×8.46×6.5 m 三层钟塔外壳，地标/观景。")

# ===== Characters (6) ================================================
_CHAR_RISKS = [
    "Kenney Protagonists 头身比约 1:3.5，偏 chunky，需美术复核（qualityStatus=needs-style-review）。",
    "皮肤为 1024² 平面贴图，近景（<2 m）会显平；无面部绑定、无口型。",
    "10 段动画为 idle/walk/run/jump/attack/kick/punch/shoot/crouch/death，缺教学动作（阅读/书写/讲解/操作）。",
    "包围盒宽度含 T-Pose 手臂（约 1.65 m），不能用 bbox 宽当碰撞直径；运行时胶囊半径建议 0.28–0.32 m。",
]
add(["char.student-01"], category="character", subcategory="student",
    programs=["classroom", "library", "outdoor-campus"],
    tags=["学生", "同学", "student", "pupil", "npc", "learner", "humanoid"],
    slot="npc.student", mount="ground", clearance=0.4, interaction="dialogue",
    risks=_CHAR_RISKS, extra_biomes=["interior"],
    note="1.62 m 身高；适合课堂/校园。")
add(["char.teacher-01"], category="character", subcategory="teacher",
    programs=["classroom", "laboratory", "library"],
    tags=["教师", "老师", "teacher", "instructor", "npc", "lecturer", "humanoid"],
    slot="npc.teacher", mount="ground", clearance=0.4, interaction="dialogue",
    risks=_CHAR_RISKS, extra_biomes=["interior"],
    note="1.72 m 身高；适合课堂/实验指导。")
add(["char.scientist-01"], category="character", subcategory="scientist",
    programs=["laboratory", "control-room"],
    tags=["科学家", "研究员", "scientist", "lab researcher", "npc", "humanoid"],
    slot="npc.scientist", mount="ground", clearance=0.4, interaction="dialogue",
    risks=_CHAR_RISKS, extra_biomes=["interior", "industrial"],
    note="1.70 m 身高；适合实验室。")
add(["char.researcher-01"], category="character", subcategory="researcher",
    programs=["laboratory", "library"],
    tags=["研究员", "学者", "researcher", "scholar", "npc", "humanoid"],
    slot="npc.researcher", mount="ground", clearance=0.4, interaction="dialogue",
    risks=_CHAR_RISKS, extra_biomes=["interior"],
    note="1.68 m 身高；适合研究/档案场景。")
add(["char.shopkeeper-01"], category="character", subcategory="shopkeeper",
    programs=["outdoor-campus", "library"],
    tags=["店主", "商人", "shopkeeper", "vendor", "merchant", "npc", "humanoid"],
    slot="npc.shopkeeper", mount="ground", clearance=0.4, interaction="dialogue",
    risks=_CHAR_RISKS, note="1.80 m 身高；适合校园服务点。")
add(["char.npc-01"], category="character", subcategory="npc",
    programs=["outdoor-campus", "classroom", "laboratory", "library", "workshop"],
    tags=["通用NPC", "路人", "generic npc", "npc", "humanoid", "crowd"],
    slot="npc.generic", mount="ground", clearance=0.4, interaction="dialogue",
    risks=_CHAR_RISKS, extra_biomes=["interior"],
    note="1.76 m 身高；通用填充 NPC。")


def missing_meta(asset_ids):
    return [i for i in asset_ids if i not in META]
