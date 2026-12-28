# -*- coding: utf-8 -*-
"""Generate assets/spec/batch2.json — the curated second batch."""
import json, os

PROJ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(PROJ, "assets", "spec", "batch2.json")

PACKS = {
    "nature":      ("nature-kit", "Nature Kit", "https://kenney.nl/assets/nature-kit"),
    "survival":    ("survival-kit", "Survival Kit", "https://kenney.nl/assets/survival-kit"),
    "pirate":      ("pirate-kit", "Pirate Kit", "https://kenney.nl/assets/pirate-kit"),
    "furniture":   ("furniture-kit", "Furniture Kit", "https://kenney.nl/assets/furniture-kit"),
    "space":       ("space-station-kit", "Space Station Kit", "https://kenney.nl/assets/space-station-kit"),
    "modularspace":("modular-space-kit", "Modular Space Kit", "https://kenney.nl/assets/modular-space-kit"),
    "factory":     ("factory-kit", "Factory Kit", "https://kenney.nl/assets/factory-kit"),
    "roads":       ("city-kit-roads", "City Kit Roads", "https://kenney.nl/assets/city-kit-roads"),
    "building":    ("building-kit", "Building Kit", "https://kenney.nl/assets/building-kit"),
    "characters":  ("animated-characters-protagonists", "Animated Characters Protagonists", "https://kenney.nl/assets/animated-characters-protagonists"),
}

def src_path(pack_key, name):
    slug, _, _ = PACKS[pack_key]
    base = f"assets/incoming/kenney/kenney_{slug}/Models"
    if pack_key == "nature":
        return f"{base}/GLTF format/{name}.glb"
    return f"{base}/GLB format/{name}.glb"

def entry(pack, name, aid, slug, cname, category, slot, group, target, axis, kind,
          role, tags, biome=None, grammar=None, region=None, collision="box",
          nav="blocked", yaw=0.0, double_sided=False, note=None):
    return {
        "id": aid, "slug": slug, "name": cname, "category": category, "slot": slot, "group": group,
        "src": src_path(pack, name),
        "targetSize": target, "targetAxis": axis, "kind": kind, "yaw": yaw,
        "doubleSided": double_sided,
        "source": {"site": "Kenney", "pack": PACKS[pack][1], "url": PACKS[pack][2],
                   "packSlug": PACKS[pack][0], "originalFile": src_path(pack, name)},
        "semanticRole": role, "tags": tags,
        "compatibleBiome": biome or [], "compatibleGrammar": grammar or [], "compatibleRegion": region or [],
        "collisionType": collision, "navigationType": nav, "note": note or "",
    }

N, A, F, E, I, C = "nature", "architecture", "furniture", "education", "interactive", "characters"
out = []

# ---------------------------------------------------------------- A. terrain
terrain = [
    ("ground_grass", "nat-grass", "nat.grass", "草地瓦片 2×2 m", "Grass", 2.0, "xz",
     "草地地表模块", ["tile", "grass", "terrain"], ["meadow", "campus"], ["ground"], ["open-island"]),
    ("ground_pathStraight", "nat-path-straight", "nat.path-straight", "石板直路 2×2 m", "Paths", 2.0, "xz",
     "石板道路直段", ["tile", "path", "stone"], ["meadow", "campus"], ["path"], ["open-island"]),
    ("ground_pathCorner", "nat-path-corner", "nat.path-corner", "石板转角 2×2 m", "Paths", 2.0, "xz",
     "石板道路转角", ["tile", "path", "stone"], ["meadow", "campus"], ["path"], ["open-island"]),
    ("ground_pathCross", "nat-path-cross", "nat.path-cross", "石板十字路 2×2 m", "Paths", 2.0, "xz",
     "石板道路十字交叉", ["tile", "path", "stone"], ["meadow", "campus"], ["path"], ["open-island"]),
    ("ground_pathTile", "nat-path-tile", "nat.path-tile", "石板铺地 2×2 m", "Paths", 2.0, "xz",
     "石板广场铺地", ["tile", "plaza", "stone"], ["campus"], ["plaza"], ["open-island"]),
    ("ground_riverStraight", "nat-water-straight", "nat.water-straight", "水渠直段 2×2 m", "Water", 2.0, "xz",
     "流水直段", ["tile", "water", "river"], ["wetland", "meadow"], ["water"], ["open-island"]),
    ("ground_riverBend", "nat-water-bend", "nat.water-bend", "水渠转角 2×2 m", "Water", 2.0, "xz",
     "流水转角", ["tile", "water", "river"], ["wetland", "meadow"], ["water"], ["open-island"]),
    ("ground_riverCross", "nat-water-cross", "nat.water-cross", "水渠十字 2×2 m", "Water", 2.0, "xz",
     "流水十字", ["tile", "water", "river"], ["wetland"], ["water"], ["open-island"]),
    ("ground_riverTile", "nat-water-tile", "nat.water-tile", "水面 2×2 m", "Water", 2.0, "xz",
     "静水面（湖/池）", ["tile", "water", "lake"], ["wetland", "lake"], ["water"], ["open-island"]),
    ("patch-sand", "nat-sand", "pir.sand-patch", "沙地 2×2 m", "Sand", 2.0, "xz",
     "沙地地表模块", ["tile", "sand", "beach"], ["beach", "desert"], ["ground"], ["open-island"]),
    ("floor-old", "nat-dirt", "sur.dirt-floor", "夯土地面 2×2 m", "Dirt", 2.0, "xz",
     "泥土/夯土地表", ["tile", "dirt", "soil"], ["meadow", "forest"], ["ground"], ["open-island"]),
]
for name, slug, aid, cname, slot, target, axis, role, tags, biome, grammar, region in terrain:
    pack = "pirate" if name.startswith("patch") else ("survival" if name.startswith("floor") else "nature")
    out.append(entry(pack, name, aid, slug, cname, N, slot, "A", target, axis,
                     "terrain" if "water" not in slug else "water", role, tags, biome, grammar, region,
                     collision="none", nav="walkable"))

# ---------------------------------------------------------------- cliffs / rocks
rocks = [
    ("nature", "cliff_block_stone", "nat-cliff", "nat.cliff", "崖壁块 2×2×2 m", "Cliffs", 2.0, "x",
     "垂直崖壁模块", ["cliff", "stone"], "box", "blocked"),
    ("nature", "cliff_top_stone", "nat-cliff-top", "nat.cliff-top", "崖顶台 2 m", "Cliffs", 2.0, "x",
     "崖壁顶部盖块", ["cliff", "top"], "box", "walkable"),
    ("nature", "cliff_corner_stone", "nat-cliff-corner", "nat.cliff-corner", "崖壁转角", "Cliffs", 2.0, "x",
     "崖壁转角模块", ["cliff", "corner"], "box", "blocked"),
    ("nature", "cliff_steps_stone", "nat-cliff-steps", "nat.cliff-steps", "崖壁台阶", "Cliffs", 2.0, "x",
     "崖壁内置台阶", ["cliff", "stairs"], "trimesh", "climbable"),
    ("nature", "cliff_waterfall_stone", "nat-waterfall", "nat.waterfall", "崖壁瀑布", "Cliffs", 2.4, "y",
     "带落水的崖壁", ["cliff", "waterfall", "water"], "box", "blocked"),
    ("nature", "rock_largeA", "nat-rock-a", "nat.rock-a", "大岩石 A", "Rocks", 1.8, "xz",
     "主景大岩石", ["rock", "boulder"], "box", "blocked"),
    ("nature", "rock_largeC", "nat-rock-b", "nat.rock-b", "大岩石 B", "Rocks", 1.6, "xz",
     "次景大岩石", ["rock", "boulder"], "box", "blocked"),
    ("nature", "rock_smallA", "nat-rock-small", "nat.rock-small", "小石块", "Rocks", 0.35, "xz",
     "地面碎石", ["rock", "pebble", "detail"], "none", "walkable"),
    ("nature", "rock_largeE", "nat-stone-tall", "nat.stone-tall", "立石", "Rocks", 1.8, "y",
     "竖立景观石", ["stone", "monolith"], "box", "blocked"),
]
for pack, name, aid, slug, cname, slot, target, axis, role, tags, col, nav in rocks:
    out.append(entry(pack, name, aid, slug, cname, N, slot, "A", target, axis, "nature", role, tags,
                     ["highland", "meadow"], ["ground"], ["open-island"], collision=col, nav=nav))

# ---------------------------------------------------------------- vegetation
veg = [
    ("tree_oak", "nat-tree-oak", "nat.tree-oak", "橡树", "Trees", 4.2, "y", "阔叶主树", ["tree", "broadleaf"], "trimesh"),
    ("tree_default", "nat-tree-broad", "nat.tree-broad", "圆冠树", "Trees", 3.6, "y", "圆冠阔叶树", ["tree", "broadleaf"], "trimesh"),
    ("tree_pineTallA", "nat-tree-pine", "nat.tree-pine", "高松", "Trees", 5.2, "y", "针叶高树", ["tree", "conifer"], "trimesh"),
    ("tree_pineRoundA", "nat-tree-pine-round", "nat.tree-pine-round", "圆冠松", "Trees", 4.4, "y", "针叶圆冠树", ["tree", "conifer"], "trimesh"),
    ("tree_small", "nat-tree-small", "nat.tree-small", "小树", "Trees", 2.2, "y", "幼树/小乔木", ["tree", "small"], "trimesh"),
    ("plant_bushLarge", "nat-bush-large", "nat.bush-large", "大灌木", "Bushes", 1.6, "xz", "大灌木丛", ["bush", "shrub"], "trimesh"),
    ("plant_bushDetailed", "nat-bush", "nat.bush", "灌木", "Bushes", 1.2, "xz", "中灌木", ["bush", "shrub"], "trimesh"),
    ("plant_bushSmall", "nat-bush-small", "nat.bush-small", "小灌木", "Bushes", 0.8, "xz", "小灌木", ["bush", "small"], "none"),
    ("grass_large", "nat-grass-tuft", "nat.grass-tuft", "草丛", "Grass", 0.9, "xz", "高草丛", ["grass", "detail"], "none"),
    ("grass", "nat-grass-small", "nat.grass-small", "矮草", "Grass", 0.6, "xz", "矮草簇", ["grass", "detail"], "none"),
    ("flower_redA", "nat-flower-red", "nat.flower-red", "红花", "Flowers", 0.45, "xz", "红色野花", ["flower", "red"], "none"),
    ("flower_yellowA", "nat-flower-yellow", "nat.flower-yellow", "黄花", "Flowers", 0.45, "xz", "黄色野花", ["flower", "yellow"], "none"),
    ("flower_purpleA", "nat-flower-purple", "nat.flower-purple", "紫花", "Flowers", 0.45, "xz", "紫色野花", ["flower", "purple"], "none"),
    ("mushroom_red", "nat-mushroom", "nat.mushroom", "红蘑菇", "Flowers", 0.35, "xz", "森林蘑菇点缀", ["mushroom", "detail"], "none"),
    ("log", "nat-log", "nat.log", "倒木", "Rocks", 2.2, "x", "倒伏树干", ["log", "wood"], "box"),
    ("stump_round", "nat-stump", "nat.stump", "树桩", "Rocks", 1.0, "xz", "砍伐树桩", ["stump", "wood"], "box"),
]
for name, aid, slug, cname, slot, target, axis, role, tags, col in veg:
    out.append(entry("nature", name, aid, slug, cname, N, slot, "A", target, axis, "nature", role, tags,
                     ["meadow", "forest"], ["vegetation"], ["open-island"], collision=col, nav="blocked" if col != "none" else "walkable"))

# ---------------------------------------------------------------- structures
out.append(entry("nature", "bridge_wood", "nat-bridge-wood", "nat.bridge-wood", "木桥", N, "Bridges", "A", 3.2, "x",
                 "nature", "跨水木桥", ["bridge", "wood"], ["wetland", "campus"], ["water-crossing"], ["open-island"],
                 collision="trimesh", nav="walkable"))
out.append(entry("nature", "bridge_stone", "nat-bridge-stone", "nat.bridge-stone", "石桥", N, "Bridges", "A", 3.2, "x",
                 "nature", "跨水石桥", ["bridge", "stone"], ["wetland", "campus"], ["water-crossing"], ["open-island"],
                 collision="trimesh", nav="walkable"))
out.append(entry("nature", "fence_simple", "nat-fence", "nat.fence", "木栅栏 2 m", N, "Terrain Edges", "A", 2.0, "x",
                 "nature", "边界木栅栏", ["fence", "edge"], ["meadow", "campus"], ["boundary"], ["open-island"],
                 collision="box", nav="blocked"))
out.append(entry("nature", "fence_gate", "nat-fence-gate", "nat.fence-gate", "栅栏门 2 m", N, "Terrain Edges", "A", 2.0, "x",
                 "nature", "可通行栅栏门", ["fence", "gate"], ["meadow", "campus"], ["boundary"], ["open-island"],
                 collision="box", nav="walkable"))

# roads
out.append(entry("roads", "road-straight", "road-straight", "road.straight", "柏油路直段 4×4 m", N, "Roads", "A", 4.0, "xz",
                 "road", "园区道路直段", ["road", "asphalt"], ["campus"], ["road"], ["open-island"],
                 collision="none", nav="walkable"))
out.append(entry("roads", "road-bend", "road-bend", "road.bend", "道路弯道", N, "Roads", "A", 4.0, "xz",
                 "road", "园区道路弯道", ["road", "bend"], ["campus"], ["road"], ["open-island"],
                 collision="none", nav="walkable"))
out.append(entry("roads", "road-crossroad", "road-cross", "road.cross", "道路十字", N, "Roads", "A", 4.0, "xz",
                 "road", "园区道路十字", ["road", "crossing"], ["campus"], ["road"], ["open-island"],
                 collision="none", nav="walkable"))
out.append(entry("roads", "road-side", "road-sidewalk", "road.sidewalk", "人行道边 4 m", N, "Roads", "A", 4.0, "xz",
                 "road", "道路人行道边缘", ["road", "sidewalk"], ["campus"], ["road"], ["open-island"],
                 collision="none", nav="walkable"))
out.append(entry("roads", "road-bridge", "road-bridge", "road.bridge", "公路桥", N, "Roads", "A", 4.0, "xz",
                 "road", "道路跨水桥", ["road", "bridge"], ["campus"], ["road"], ["open-island"],
                 collision="trimesh", nav="walkable"))

# ---------------------------------------------------------------- furniture additions
furn = [
    ("bookcaseOpen", "furn-bookcase-open", "furn.bookcase-open", "开架书柜（大）", "Bookshelf", 2.0, "y", "图书馆开架", "bookcase"),
    ("bookcaseClosedWide", "furn-bookcase-wide", "furn.bookcase-wide", "宽书柜", "Bookshelf", 2.0, "y", "靠墙书柜", "bookcase"),
    ("bench", "furn-bench", "furn.bench", "长椅", "Chairs", 1.6, "x", "公共长椅", "bench"),
    ("benchCushion", "furn-bench-cushion", "furn.bench-cushion", "软垫长椅", "Chairs", 1.6, "x", "休息长椅", "bench"),
    ("chairModernCushion", "furn-chair-modern", "furn.chair-modern", "现代软椅", "Chairs", 0.9, "y", "阅览座椅", "chair"),
    ("chairDesk", "furn-chair-desk", "furn.chair-desk", "学习椅", "Chairs", 1.0, "y", "课桌座椅", "chair"),
    ("deskCorner", "furn-desk-corner", "furn.desk-corner", "转角书桌", "Desk", 2.0, "x", "转角工作位", "desk"),
    ("laptop", "furn-laptop", "furn.laptop", "笔记本电脑", "Storage", 0.4, "x", "桌面电脑", "device"),
    ("computerScreen", "furn-monitor", "furn.monitor", "显示器", "Storage", 0.6, "y", "桌面显示器", "device"),
    ("kitchenFridge", "furn-fridge", "furn.fridge", "冰箱", "Storage", 1.8, "y", "茶水间冰箱", "appliance"),
    ("coatRackStanding", "furn-coat-rack", "furn.coat-rack", "落地衣帽架", "Storage", 1.8, "y", "入口衣帽架", "rack"),
    ("books", "furn-books", "furn.books", "成摞书籍", "Bookshelf", 0.35, "xz", "桌面书堆", "books"),
]
for name, aid, slug, cname, slot, target, axis, role, tag in furn:
    out.append(entry("furniture", name, aid, slug, cname, F, slot, "C", target, axis, "prop", role,
                     [tag, "interior"], ["indoor", "library"], ["interior"], ["indoor"],
                     collision="box", nav="blocked"))

# ---------------------------------------------------------------- educational equipment
edu = [
    ("space", "computer-system", "eq-lab-terminal", "equip.lab-terminal", "实验终端机", "Computer Terminals", 1.6, "y",
     "实验室主控终端", ["terminal", "computer"]),
    ("space", "computer-screen", "eq-data-screen", "equip.data-screen", "数据屏", "Scientific Displays", 1.4, "y",
     "科研数据展示屏", ["screen", "display"]),
    ("space", "display-wall", "eq-display-wall", "equip.display-wall", "整面展示墙", "Scientific Displays", 2.4, "y",
     "科学展示墙", ["display", "wall"]),
    ("space", "container-flat", "eq-sample-tray", "equip.sample-tray", "样本托盘", "Laboratory Equipment", 0.8, "x",
     "样本收纳托盘", ["sample", "tray"]),
    ("space", "container", "eq-sample-container", "equip.sample-container", "样本容器", "Laboratory Equipment", 0.9, "y",
     "实验样本容器", ["sample", "container"]),
    ("factory", "cog-a", "eq-gear", "equip.gear", "大齿轮", "Physics Equipment", 1.2, "xz",
     "机械原理展示齿轮", ["gear", "mechanism"]),
    ("factory", "conveyor-stripe", "eq-conveyor", "equip.conveyor", "传送带", "Experiment Stations", 2.4, "x",
     "实验传送带", ["conveyor", "mechanism"]),
    ("factory", "button-floor-round", "eq-button-panel", "equip.button-panel", "地面圆按钮", "Experiment Stations", 0.5, "xz",
     "实验控制踏板", ["button", "control"]),
    ("factory", "crane", "eq-hoist", "equip.hoist", "小型吊机", "Laboratory Equipment", 2.2, "y",
     "工坊/实验吊装设备", ["crane", "hoist"]),
    ("factory", "machine-window", "eq-machine-window", "equip.machine-window", "观察窗机器", "Laboratory Equipment", 2.0, "y",
     "带观察窗的实验机", ["machine", "observation"]),
]
for pack, name, aid, slug, cname, slot, target, axis, role, tags in edu:
    out.append(entry(pack, name, aid, slug, cname, E, slot, "D", target, axis, "prop", role,
                     tags + ["education"], ["indoor", "lab"], ["interior"], ["indoor"],
                     collision="box", nav="blocked"))

# ---------------------------------------------------------------- interactive additions
inter = [
    ("building", "door-rotate-round-a", "int-door-arch", "int.door-arch", "可交互圆顶门", "Doors", 2.4, "y",
     "室内外过渡门（可交互）", ["door", "portal"]),
    ("building", "door-rotate-square-a", "int-door-square", "int.door-square", "可交互方门", "Doors", 2.4, "y",
     "室内方门（可交互）", ["door"]),
    ("space", "door-single", "int-door-sliding", "int.door-sliding", "滑动舱门", "Doors", 2.2, "y",
     "实验室滑动门", ["door", "sci-fi"]),
    ("factory", "button-floor-square", "int-plate", "int.pressure-plate", "方形压力板", "Pedestals", 0.6, "xz",
     "解谜压力板", ["plate", "puzzle"]),
    ("factory", "arrow", "int-direction-arrow", "int.direction-arrow", "地面指示箭头", "Markers", 0.9, "xz",
     "地面导航指示", ["arrow", "wayfinding"]),
]
for pack, name, aid, slug, cname, slot, target, axis, role, tags in inter:
    out.append(entry(pack, name, aid, slug, cname, I, slot, "E", target, axis, "prop", role,
                     tags + ["interactive"], ["indoor", "campus"], ["interaction"], ["indoor"],
                     collision="none", nav="walkable"))

json.dump(out, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("entries", len(out))
from collections import Counter
print(Counter(e["category"] for e in out))
