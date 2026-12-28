class_name GenericWorldBuilder
extends Node3D
## GenericWorldBuilder — generic 模式户外数据驱动装配。
## 区域/地形/路径/建筑/NPC/交互物/传送门全部按 WorldAdapter 读取的 bundle 快照生成；
## 并额外消费全库 138 项素材：A–G 七个类别各取一套，公用/共享素材单独成廊。
## 未知 assetId 使用程序化回退几何并 warning，不崩溃。legacy 模式不走本类。

const CATEGORY_ORDER := ["environment", "furniture", "equipment", "decoration", "interactive", "nature"]
const NATURE_SKIP_LAB := ["ground", "path", "water", "road", "bridge", "cliff"]
const NATURE_SKIP_ANY := ["ground", "path", "road"]

var _assets: AssetLoader
var _font: Font
var _rng := RandomNumberGenerator.new()

var _bounds := Rect2()
var _world_center := Vector3.ZERO
var _spawn_position := Vector3.ZERO
var _palette: Dictionary = {}
var _terrain_layers: Array = []
var _regions: Array[Dictionary] = []
var _path_segments: Array[Dictionary] = []
var _blocked_rects: Array[Dictionary] = []
var _occupied: Array[Dictionary] = []
var _catalog: Array = []
var _catalog_by_category: Dictionary = {}
var _spawned_ids: Dictionary = {}
var _labeled_categories: Dictionary = {}
var _placed_total := 0
var _cluster_total := 0
var _is_lab_world := false

func build_outdoor(root: Node3D) -> void:
    _font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
    _assets = AssetLoader.new()
    _assets.name = "GenericAssetLoader"
    add_child(_assets)
    _rng.seed = hash(WorldAdapter.get_world_id() + "|generic-dressing-v3")
    _cache_spec()
    _collect_catalog()
    _build_ground(root)
    _build_terrain(root)
    _build_regions(root)
    _collect_path_segments()
    _build_paths(root)
    _build_buildings(root)
    _build_landmarks(root)
    var generated_map := not _layout_tiles().is_empty()
    if not generated_map:
        _build_colonnade(root)
        _build_plaza_ring(root)
    _reserve_gameplay_sites()
    _spawn_npcs(root)
    _spawn_interactables(root)
    _spawn_interactable_visuals(root)
    if generated_map:
        _build_designed_scenery(root)
    else:
        _build_shared_gallery(root)
        _build_category_clusters(root)
    _build_nature(root)
    _build_path_furniture(root)
    _build_perimeter_tree_line(root)
    _build_outer_nature(root)
    _build_horizon(root)
    _spawn_portals(root)
    var category_counts := {}
    for asset_id in _spawned_ids.keys():
        var asset := WorldAdapter.get_asset(str(asset_id))
        var category := str(asset.get("category", "unknown"))
        category_counts[category] = int(category_counts.get(category, 0)) + 1
    print("[GenericWorldBuilder] dressing world=%s catalog=%d placed=%d unique=%d clusters=%d categories=%s" % [
        WorldAdapter.get_world_id(), _catalog.size(), _placed_total, _spawned_ids.size(), _cluster_total, str(category_counts)
    ])

func _outdoor_scene_ids() -> Array:
    return WorldAdapter.get_region_scene_ids()

# —— 数据准备 ——

func _cache_spec() -> void:
    var spec: Dictionary = WorldAdapter.spec
    _bounds = WorldAdapter.bounds_rect(WorldAdapter.get_bounds())
    if _bounds.size.x > 0.0 and _bounds.size.y > 0.0:
        _world_center = Vector3(_bounds.position.x + _bounds.size.x * 0.5, 0.0, _bounds.position.y + _bounds.size.y * 0.5)
    var art: Dictionary = spec.get("artDirection", {})
    _palette = art.get("palette", {})
    _terrain_layers = spec.get("terrain", {}).get("layers", [])
    var text := (WorldAdapter.get_world_id() + " " + str(spec.get("title", "")) + " " + str(spec.get("worldTheme", ""))).to_lower()
    _is_lab_world = text.contains("lab") or text.contains("laboratory") or text.contains("物理") or text.contains("实验") or text.contains("pendulum") or text.contains("摆")
    var regions_value: Variant = spec.get("regions", [])
    if typeof(regions_value) == TYPE_ARRAY:
        for region_value in regions_value:
            if typeof(region_value) != TYPE_DICTIONARY:
                continue
            var region: Dictionary = region_value
            var rect := WorldAdapter.bounds_rect(region.get("bounds", {}))
            if rect.size.x <= 0.0 or rect.size.y <= 0.0:
                continue
            _regions.append({
                "data": region,
                "id": str(region.get("regionId", "")),
                "rect": rect,
                "center": Vector3(rect.position.x + rect.size.x * 0.5, 0.0, rect.position.y + rect.size.y * 0.5),
                "area": rect.size.x * rect.size.y,
            })
    var spawn := _entry_spawn()
    _spawn_position = WorldAdapter.vec3(spawn.get("position", [0, 0, 0]))

func _collect_catalog() -> void:
    var values: Array = WorldAdapter.get_catalog_assets()
    if values.is_empty():
        values = WorldAdapter.manifest.get("assets", [])
    _catalog.clear()
    _catalog_by_category.clear()
    for value in values:
        if typeof(value) != TYPE_DICTIONARY:
            continue
        var asset: Dictionary = value
        var asset_id := str(asset.get("id", ""))
        if asset_id == "":
            continue
        _catalog.append(asset)
        var category := str(asset.get("category", ""))
        if not _catalog_by_category.has(category):
            _catalog_by_category[category] = []
        _catalog_by_category[category].append(asset)
    _catalog.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
        return str(a.get("id", "")) < str(b.get("id", ""))
    )

func _entry_spawn() -> Dictionary:
    var entry: Dictionary = WorldAdapter.get_entry_scene()
    var spawn_id := str(entry.get("spawnId", ""))
    if spawn_id != "":
        var spawn_point: Dictionary = WorldAdapter.get_spawn(spawn_id)
        if not spawn_point.is_empty():
            return spawn_point
    if entry.has("position"):
        return entry
    return {}

# —— 地面 / 台地 / 区域 ——

func _build_ground(root: Node3D) -> void:
    if _bounds.size.x <= 0.0 or _bounds.size.y <= 0.0:
        return
    var ground := _ground_color()
    var center := Vector3(_world_center.x, 0.0, _world_center.z)
    # 一张足够大的连续草地，避免相机在出生点南侧看到“地图边缘”和远景接缝。
    Geo.plane(root, Vector2(_bounds.size.x + 180.0, _bounds.size.y + 180.0), Vector3(center.x, -0.12, center.z), ground, "GenericGround", true)

func _build_terrain(root: Node3D) -> void:
    for layer_value in _terrain_layers:
        if typeof(layer_value) != TYPE_DICTIONARY:
            continue
        var layer: Dictionary = layer_value
        var rect := WorldAdapter.bounds_rect(layer.get("bounds", {}))
        if rect.size.x <= 0.0 or rect.size.y <= 0.0:
            continue
        var top_y := float(layer.get("y", 0.0))
        var surface := str(layer.get("surface", ""))
        var color := _hex_color(str(layer.get("color", "")), _region_color())
        if surface.contains("grass"):
            color = Color("#7f9a63")
        elif surface.contains("stone"):
            color = Color("#c2b7a2")
        elif surface.contains("gravel"):
            color = Color("#a89d88")
        else:
            color = color.lerp(_ground_color().lightened(0.08), 0.82)
        var center := Vector3(rect.position.x + rect.size.x * 0.5, top_y + 0.002, rect.position.y + rect.size.y * 0.5)
        Geo.plane(root, Vector2(rect.size.x, rect.size.y), center, color, "Terrain_" + str(layer.get("id", "")).replace(".", "_"), false)

func _build_regions(root: Node3D) -> void:
    if not _layout_tiles().is_empty():
        return
    for region in _regions:
        var data: Dictionary = region["data"]
        var rect: Rect2 = region["rect"]
        var center_x := rect.position.x + rect.size.x * 0.5
        var center_z := rect.position.y + rect.size.y * 0.5
        var top_y := _terrain_height_at(center_x, center_z)
        if top_y <= 0.001:
            top_y = 0.03
            var color := _hex_color(str(data.get("mapColor", "")), _region_color())
            Geo.box(root, Vector3(rect.size.x - 0.35, 0.035, rect.size.y - 0.35), Vector3(center_x, top_y, center_z), color, "RegionPad_" + str(region["id"]).replace(".", "_"), false)
        var label_value: Variant = data.get("mapLabel", null)
        if _font != null and typeof(label_value) == TYPE_ARRAY and label_value.size() >= 2:
            Geo.label(root, str(data.get("name", "")), Vector3(float(label_value[0]), top_y + 0.72, float(label_value[1])), Palette.ink(), _font, 30, 0.007, 0.0, true)

func _collect_path_segments() -> void:
    _path_segments.clear()
    for path_value in WorldAdapter.get_paths():
        if typeof(path_value) != TYPE_DICTIONARY:
            continue
        var path: Dictionary = path_value
        var points: Array = path.get("points", [])
        if points.size() < 2:
            continue
        for index in points.size() - 1:
            var a := WorldAdapter.vec2_xz(points[index])
            var b := WorldAdapter.vec2_xz(points[index + 1])
            _path_segments.append({
                "a": a,
                "b": b,
                "width": float(path.get("width", 5.0)),
                "kind": str(path.get("kind", "secondary")),
            })

func _build_paths(root: Node3D) -> void:
    var tiles := _layout_tiles()
    if not tiles.is_empty():
        for frontage: Dictionary in WorldAdapter.spec.get("extensions", {}).get("layoutFrontages", []):
            var door := WorldAdapter.vec3(frontage["door"])
            var gate := WorldAdapter.vec3(frontage["gate"])
            Geo.path_segment(root, Vector2(door.x, door.z), Vector2(gate.x, gate.z),
                float(frontage["width"]), _stone_color(), 0.025, "EntrancePaving")
        for layout: Dictionary in tiles:
            var asset_id := str(layout["assetId"])
            var position := WorldAdapter.vec3(layout["position"])
            var yaw := float(layout["yaw"])
            var span := float(layout["span"])
            var piece := _assets.spawn(asset_id, root, position, yaw, 1.0, false)
            if piece != null:
                var size := WorldAdapter.get_asset_size(asset_id)
                piece.scale = Vector3(span / maxf(size.x, 0.01), 1.0, span / maxf(size.z, 0.01))
                _spawned_ids[asset_id] = true
            else:
                Geo.box(root, Vector3(span, 0.06, span), position, _path_color(), "RoadTileFallback", false)
        return
    for segment in _path_segments:
        var a: Vector2 = segment["a"]
        var b: Vector2 = segment["b"]
        var width := float(segment["width"])
        var kind := str(segment["kind"])
        var mid := (a + b) * 0.5
        var y := _terrain_height_at(mid.x, mid.y) + 0.035
        var color := _path_color()
        if kind == "main":
            color = color.lightened(0.06)
        Geo.path_segment(root, a, b, width + 0.95, _stone_color().darkened(0.22), y + 0.008, "PathRim")
        Geo.path_segment(root, a, b, width, color, y + 0.032, "Path")
        if kind == "main":
            Geo.path_segment(root, a, b, 0.16, _accent_color().lightened(0.12), y + 0.045, "PathCenterLine")

func _layout_tiles() -> Array:
    return WorldAdapter.spec.get("extensions", {}).get("layoutRoadTiles", [])

func _build_designed_scenery(root: Node3D) -> void:
    for item: Dictionary in WorldAdapter.spec.get("extensions", {}).get("scenery", []):
        var x := float(item["x"])
        var z := float(item["z"])
        if not _position_free(x, z, 0.65):
            continue
        var pos := Vector3(x, _terrain_height_at(x, z), z)
        var asset_id := str(item["asset"])
        var node := _spawn_asset(asset_id, root, pos, float(item["yaw"]), float(item["scale"]), false)
        if node != null:
            _spawned_ids[asset_id] = true
            _reserve(pos, 0.65, "site-scenery")

# —— 建筑 ——

func _build_buildings(root: Node3D) -> void:
    for building_value in WorldAdapter.get_buildings():
        if typeof(building_value) != TYPE_DICTIONARY:
            continue
        var building: Dictionary = building_value
        var rect := WorldAdapter.bounds_rect(building.get("footprint", {}))
        if rect.size.x <= 0.0 or rect.size.y <= 0.0:
            continue
        var w := rect.size.x
        var d := rect.size.y
        var cx := rect.position.x + w * 0.5
        var cz := rect.position.y + d * 0.5
        var base_y := _building_base_y(building)
        var h := maxf(float(building.get("height", 5.0)), 2.4)
        _blocked_rects.append({"rect": rect.grow(2.2), "tag": "building"})
        Geo.box(root, Vector3(w + 0.9, 0.22, d + 0.9), Vector3(cx, base_y - 0.08, cz), _stone_color(), "BuildingBase", false)
        var prefab := _building_prefab_id(building)
        if prefab != "":
            _build_building_prefab(root, building, prefab, Vector3(cx, base_y, cz), Vector3(w, h, d))
        else:
            _build_modular_building(root, building, Vector3(cx, base_y, cz), Vector3(w, h, d))
        Geo.add_box_collision(root, Vector3(w, h, d), Vector3(cx, base_y + h * 0.5, cz), 0.0, "BuildingCollision")
        if _font != null:
            Geo.label(root, str(building.get("name", "")), Vector3(cx, base_y + h + 1.25, cz), Palette.ink(), _font, 32, 0.008, 0.0, true)

func _build_building_prefab(root: Node3D, building: Dictionary, asset_id: String, base: Vector3, target_size: Vector3) -> void:
    var yaw := float(building.get("extensions", {}).get("orientationDeg", 0.0))
    var node := _assets.spawn(asset_id, root, base, yaw, 1.0, false)
    if node == null:
        _build_modular_building(root, building, base, target_size)
        return
    var size := WorldAdapter.get_asset_size(asset_id)
    var turned_sideways := roundi(yaw / 90.0) % 2 != 0
    node.scale = Vector3(
        (target_size.z if turned_sideways else target_size.x) / maxf(size.x, 0.01),
        target_size.y / maxf(size.y, 0.01),
        (target_size.x if turned_sideways else target_size.z) / maxf(size.z, 0.01)
    )
    _spawned_ids[asset_id] = true
    _add_entrance_canopy(root, building, base, target_size)

func _build_modular_building(root: Node3D, building: Dictionary, base: Vector3, target_size: Vector3) -> void:
    var body_color := _structure_color()
    Geo.box(root, target_size, base + Vector3(0, target_size.y * 0.5, 0), body_color, "ModularBody", false)
    var roof_rise := maxf(target_size.y * 0.24, 0.8)
    Geo.gable_roof(root, base, target_size.x + 0.5, target_size.z + 0.5, roof_rise, target_size.y, _roof_color(), Palette.gold(), body_color.lightened(0.05), "x", "ModularRoof")
    var entrances: Array = building.get("entrances", [])
    var door_pos := base + Vector3(0, 0, target_size.z * 0.5 + 0.05)
    if entrances.size() > 0 and typeof(entrances[0]) == TYPE_DICTIONARY:
        door_pos = WorldAdapter.vec3(entrances[0].get("position", []), door_pos)
    door_pos.y = base.y + 0.02
    var door := _assets.spawn("env.door-01", root, door_pos, 0.0, 1.0, false)
    if door == null:
        Geo.box(root, Vector3(1.2, 2.1, 0.18), door_pos + Vector3(0, 1.05, 0), _wood_color(), "FallbackDoor", false)
    else:
        _spawned_ids["env.door-01"] = true
    for side in [-1.0, 1.0]:
        var window_pos := base + Vector3(side * target_size.x * 0.27, 1.25, target_size.z * 0.5 + 0.08)
        var window := _assets.spawn("env.window-02", root, window_pos, 0.0, 0.72, false)
        if window != null:
            _spawned_ids["env.window-02"] = true
    _add_entrance_canopy(root, building, base, target_size)

func _add_entrance_canopy(root: Node3D, building: Dictionary, base: Vector3, target_size: Vector3) -> void:
    var entrances: Array = building.get("entrances", [])
    if entrances.is_empty() or typeof(entrances[0]) != TYPE_DICTIONARY:
        return
    var door_pos := WorldAdapter.vec3(entrances[0].get("position", []), base + Vector3(0, 0, target_size.z * 0.5))
    var yaw := float(building.get("extensions", {}).get("orientationDeg", 0.0))
    var angle := deg_to_rad(yaw)
    var front := Vector3.BACK.rotated(Vector3.UP, angle)
    var across := Vector3.RIGHT.rotated(Vector3.UP, angle)
    var canopy_y := base.y + 2.55
    var canopy := Vector3(door_pos.x, canopy_y, door_pos.z)
    Geo.box(root, Vector3(3.0, 0.16, 1.5), canopy + front * 0.45, _accent_color(), "EntranceCanopy", false).rotation.y = angle
    Geo.box(root, Vector3(3.0, 0.08, 0.12), canopy + front * 1.12 - Vector3.UP * 0.12, Palette.gold_light(), "EntranceCanopyTrim", false).rotation.y = angle
    for side in [-1.0, 1.0]:
        var post := Vector3(door_pos.x, base.y + 1.25, door_pos.z) + front * 1.05 + across * float(side) * 1.25
        Geo.cylinder(root, 0.07, 0.07, 2.5, post, _stone_color(), "CanopyPost", 8, false)

func _building_prefab_id(building: Dictionary) -> String:
    var extensions: Dictionary = building.get("extensions", {})
    var prefab_value: Variant = extensions.get("prefabAssetId", "")
    var prefab := "" if prefab_value == null else str(prefab_value)
    if prefab != "" and prefab != "<null>":
        return prefab
    for ref_value in building.get("assetRefs", []):
        if ref_value == null:
            continue
        var asset_id := str(ref_value)
        if asset_id.begins_with("arch."):
            return asset_id
    return ""

func _building_base_y(building: Dictionary) -> float:
    var footprint: Dictionary = building.get("footprint", {})
    var y_value: Variant = footprint.get("y", [0.0, 0.0])
    if typeof(y_value) == TYPE_ARRAY and y_value.size() >= 1:
        return float(y_value[0])
    return 0.0

# —— 地标 ——

func _build_landmarks(root: Node3D) -> void:
    for landmark_value in WorldAdapter.get_landmarks():
        if typeof(landmark_value) != TYPE_DICTIONARY:
            continue
        var landmark: Dictionary = landmark_value
        var pos := WorldAdapter.vec3(landmark.get("position", [0, 0, 0]))
        var pad_y := _terrain_height_at(pos.x, pos.z)
        pos.y = pad_y
        Geo.cylinder(root, 2.45, 2.55, 0.14, pos + Vector3(0, 0.07, 0), _stone_color(), "LandmarkPad", 24, false)
        Geo.torus(root, 2.32, 2.46, pos + Vector3(0, 0.16, 0), Palette.gold(), "LandmarkRing", 32)
        var stack_y := pos.y + 0.14
        var refs: Array = landmark.get("assetRefs", [])
        for index in refs.size():
            var asset_id := str(refs[index])
            if asset_id == "":
                continue
            var offset := Vector3(0, 0, 0)
            if index == 1:
                offset = Vector3(0, 1.55, 0)
            elif index > 1:
                offset = Vector3(0.95 * float(index - 1), 0.0, 0.55)
            var node := _spawn_asset(asset_id, root, Vector3(pos.x, stack_y, pos.z) + offset, float(index) * 17.0, 1.0, false)
            if node != null:
                _spawned_ids[asset_id] = true
                if index == 0:
                    stack_y += WorldAdapter.get_asset_size(asset_id).y * 0.72
        Geo.cylinder(root, 0.09, 0.14, 7.2, pos + Vector3(0, 3.7, 0), _accent_color(), "LandmarkBeam", 8, false)
        if _font != null:
            Geo.label(root, str(landmark.get("name", "")), pos + Vector3(0, 3.2, 0), Palette.ink(), _font, 26, 0.007, 0.0, true)
        _reserve(pos, 4.0, "landmark")

# —— 游戏点位 / NPC / 交互物 ——

func _build_colonnade(root: Node3D) -> void:
    # 广场北缘的拱廊：把门洞、方柱、地砖、栏杆这些“结构构件”用在真实位置上。
    var base := Vector3(0, _terrain_height_at(0.0, 33.0), 33.0)
    for index in 4:
        var tile := _spawn_asset("env.floor-tile-01", root, Vector3(base.x - 3.0 + 2.0 * float(index), base.y + 0.015, base.z), 0.0, 1.0, false)
        if tile != null:
            _spawned_ids["env.floor-tile-01"] = true
    for index in 4:
        var pillar := _spawn_asset("env.pillar-01", root, Vector3(base.x - 3.0 + 2.0 * float(index), base.y, base.z), 0.0, 1.0, false)
        if pillar != null:
            _spawned_ids["env.pillar-01"] = true
    for index in 3:
        var arch := _spawn_asset("env.arch-01", root, Vector3(base.x - 2.0 + 2.0 * float(index), base.y, base.z), 0.0, 1.0, false)
        if arch != null:
            _spawned_ids["env.arch-01"] = true
    for side in [-1, 1]:
        var railing := _spawn_asset("env.railing-01", root, Vector3(base.x + 4.25 * float(side), base.y, base.z), 90.0, 1.0, false)
        if railing != null:
            _spawned_ids["env.railing-01"] = true
    _reserve(base, 4.6, "colonnade")

func _build_plaza_ring(root: Node3D) -> void:
    # 中央广场的环形座椅与盆栽，让核心区本身也有停留感，而不是一圈展台围着空地。
    var center := Vector3(0, 0, 20)
    for index in 8:
        var angle := TAU * float(index) / 8.0
        var pos := center + Vector3(sin(angle) * 8.0, 0.0, cos(angle) * 8.0)
        var top := _terrain_height_at(pos.x, pos.z)
        var facing := center - pos
        var bench := _spawn_asset("furn-bench", root, Vector3(pos.x, top + 0.04, pos.z), rad_to_deg(atan2(facing.x, facing.z)), 1.0, false)
        if bench != null:
            _spawned_ids["furn-bench"] = true
            _reserve(pos, 1.3, "plaza-bench")
        if index % 2 == 0:
            var plant_angle := angle + 0.36
            var plant_pos := center + Vector3(sin(plant_angle) * 9.5, 0.0, cos(plant_angle) * 9.5)
            var plant_top := _terrain_height_at(plant_pos.x, plant_pos.z)
            var plant := _spawn_asset("deco.plant-01", root, Vector3(plant_pos.x, plant_top + 0.04, plant_pos.z), _rng.randf_range(0.0, 360.0), 1.05, false)
            if plant != null:
                _spawned_ids["deco.plant-01"] = true
                _reserve(plant_pos, 0.9, "plaza-plant")

func _reserve_gameplay_sites() -> void:
    _reserve(_spawn_position, 3.4, "spawn")
    for npc_value in WorldAdapter.get_npcs_in_scenes(_outdoor_scene_ids()):
        if typeof(npc_value) != TYPE_DICTIONARY:
            continue
        var npc: Dictionary = npc_value
        var pos := WorldAdapter.vec3(npc.get("location", {}).get("position", npc.get("position", [0, 0, 0])))
        _reserve(pos, 2.2, "npc")
    for item_value in WorldAdapter.get_interactables_in_scenes(_outdoor_scene_ids()):
        if typeof(item_value) != TYPE_DICTIONARY:
            continue
        var item: Dictionary = item_value
        var pos := WorldAdapter.vec3(item.get("location", {}).get("position", [0, 0, 0]))
        _reserve(pos, 2.6, "interactable")
    for portal_value in WorldAdapter.get_portals():
        if typeof(portal_value) != TYPE_DICTIONARY:
            continue
        var portal: Dictionary = portal_value
        var ext: Dictionary = portal.get("extensions", {})
        if bool(ext.get("locked", false)):
            continue
        if not _outdoor_scene_ids().has(str(portal.get("from", {}).get("scene", ""))):
            continue
        var pos := WorldAdapter.vec3(portal.get("from", {}).get("position", [0, 0, 0]))
        _reserve(pos, 1.8, "portal")

func _spawn_npcs(root: Node3D) -> void:
    var manager := NPCManager.new()
    manager.name = "GenericNPCManager"
    add_child(manager)
    manager.spawn_for_scenes(root, _outdoor_scene_ids())

func _spawn_interactables(root: Node3D) -> void:
    var scene_ids := _outdoor_scene_ids()
    for item_value in WorldAdapter.get_interactables_in_scenes(scene_ids):
        if typeof(item_value) != TYPE_DICTIONARY:
            continue
        var item: Dictionary = item_value
        var position := WorldAdapter.vec3(item.get("location", {}).get("position", [0, 0, 0]))
        var activity_id := str(item.get("activityId", ""))
        if activity_id != "":
            var activity := WorldAdapter.get_activity(activity_id)
            if not activity.is_empty():
                var node := StationInteractable.new()
                node.name = "Station_" + activity_id.replace(".", "_")
                node.setup(activity)
                node.position = position
                root.add_child(node)
            continue
        var body := str(item.get("prompt", item.get("name", "调查点")))
        var node := InspectInteractable.new()
        node.name = "Inspect_" + str(item.get("interactableId", "")).replace(".", "_")
        node.setup_from_data(item, body)
        node.position = position
        root.add_child(node)

func _spawn_interactable_visuals(root: Node3D) -> void:
    for item_value in WorldAdapter.get_interactables_in_scenes(_outdoor_scene_ids()):
        if typeof(item_value) != TYPE_DICTIONARY:
            continue
        var item: Dictionary = item_value
        var pos := WorldAdapter.vec3(item.get("location", {}).get("position", [0, 0, 0]))
        var refs: Array = item.get("assetRefs", [])
        for index in refs.size():
            var asset_id := str(refs[index])
            if asset_id == "" or not _catalog_has(asset_id):
                continue
            var offset := _interactable_visual_offset(asset_id, index)
            var node := _spawn_asset(asset_id, root, pos + offset, _face_center_yaw(pos + offset), 1.0, false)
            if node != null:
                _spawned_ids[asset_id] = true
                _reserve(pos + offset, _asset_radius(asset_id) * 0.75, "interactable_visual")

func _interactable_visual_offset(asset_id: String, index: int) -> Vector3:
    if asset_id.begins_with("eq.display-screen") or asset_id.begins_with("eq.data-screen"):
        return Vector3(0.7, 0.0, 0.55)
    if asset_id.begins_with("int.interactive-pedestal"):
        return Vector3.ZERO
    if asset_id.begins_with("env.pillar"):
        return Vector3(-0.9, 0.0, 0.45)
    if asset_id.begins_with("deco.prop"):
        return Vector3(0.85, 0.9 + float(index) * 0.2, 0.45)
    if asset_id.begins_with("int.holographic"):
        return Vector3.ZERO
    return Vector3(0.8 + float(index) * 0.45, 0.0, 0.5)

# —— 公用/共享素材展廊 ——

func _build_shared_gallery(root: Node3D) -> void:
    var region := _best_gallery_region()
    if region.is_empty():
        return
    var rect: Rect2 = region["rect"]
    var pool := _shared_pool()
    if pool.is_empty():
        return
    _shuffle(pool)
    var chosen: Array = []
    var used_categories: Dictionary = {}
    for asset in pool:
        var category := str(asset.get("category", ""))
        if used_categories.has(category) and chosen.size() < 8:
            continue
        chosen.append(asset)
        used_categories[category] = true
        if chosen.size() >= 10:
            break
    if chosen.is_empty():
        return
    var z_start := maxf(rect.position.y + 5.0, 15.0)
    var z_end := minf(rect.position.y + rect.size.y - 5.0, 31.0)
    if z_end <= z_start:
        z_start = rect.position.y + 4.0
        z_end = rect.position.y + rect.size.y - 4.0
    var count := chosen.size()
    for index in count:
        var t := 0.5 if count <= 1 else float(index) / float(count - 1)
        var z := lerpf(z_start, z_end, t)
        for side in [-1.0, 1.0]:
            if chosen.is_empty():
                break
            var asset: Dictionary = chosen.pop_front()
            var x: float = rect.position.x + rect.size.x * 0.5 + float(side) * 9.5
            if not rect.grow(-1.0).has_point(Vector2(x, z)):
                continue
            if not _position_free(x, z, 1.35):
                continue
            var y := _terrain_height_at(x, z)
            Geo.box(root, Vector3(1.85, 0.22, 1.85), Vector3(x, y + 0.11, z), _stone_color(), "SharedPlinth", false)
            Geo.torus(root, 0.72, 0.82, Vector3(x, y + 0.25, z), Palette.gold_light(), "SharedRing", 18)
            var asset_id := str(asset.get("id", ""))
            var node := _spawn_asset(asset_id, root, Vector3(x, y + 0.22, z), _face_center_yaw(Vector3(x, y, z)), 0.88, false)
            if node != null:
                _spawned_ids[asset_id] = true
                _reserve(Vector3(x, y, z), 1.25, "shared")
    if _font != null:
        Geo.label(root, "公用素材展廊", Vector3(rect.position.x + rect.size.x * 0.5, 2.1, z_start - 1.4), Palette.ink(), _font, 28, 0.007, 0.0, true)

func _best_gallery_region() -> Dictionary:
    var best: Dictionary = {}
    var best_score := -1.0
    for region in _regions:
        var id := str(region["id"])
        var score := float(region["area"])
        if id.contains("plaza") or id.contains("hub"):
            score *= 1.8
        if score > best_score:
            best_score = score
            best = region
    return best

func _shared_pool() -> Array:
    var result: Array = []
    for asset in _catalog:
        var category := str(asset.get("category", ""))
        var asset_id := str(asset.get("id", ""))
        if category == "character" or asset_id.begins_with("arch."):
            continue
        if asset_id.begins_with("road-") or asset_id.begins_with("sur-") or asset_id.begins_with("pir-"):
            continue
        if _is_nature_ground(asset):
            continue
        var ext: Dictionary = asset.get("extensions", {})
        var grammars: Array = ext.get("worldGrammar", [])
        var biomes: Array = ext.get("compatibleBiome", [])
        var tags: Array = asset.get("tags", [])
        var is_shared := grammars.size() >= 7 or biomes.size() >= 3
        for tag in tags:
            var tag_text := str(tag).to_lower()
            if tag_text.contains("通用") or tag_text.contains("common") or tag_text.contains("shared") or tag_text.contains("generic"):
                is_shared = true
                break
        if is_shared:
            result.append(asset)
    return result

# —— 类别成组陈设 ——

func _build_category_clusters(root: Node3D) -> void:
    var configs := [
        {"category": "equipment", "label": "实验设备", "size": 4, "spacing": 2.2, "mat": _accent_color().darkened(0.16)},
        {"category": "furniture", "label": "研习家具", "size": 4, "spacing": 2.0, "mat": _wood_color()},
        {"category": "decoration", "label": "场景陈设", "size": 3, "spacing": 1.8, "mat": _gold_color()},
        {"category": "interactive", "label": "交互装置", "size": 4, "spacing": 2.1, "mat": _accent_color()},
        {"category": "environment", "label": "结构构件", "size": 4, "spacing": 2.2, "mat": _stone_color()},
    ]
    var cursor := 0
    for config in configs:
        var category := str(config["category"])
        var pool := _category_pool(category)
        if pool.is_empty():
            continue
        _shuffle(pool)
        var cluster_size := int(config["size"])
        var cluster_count := int(ceil(float(pool.size()) / float(cluster_size)))
        for cluster_index in cluster_count:
            var items: Array = []
            for offset in cluster_size:
                var item_index := cluster_index * cluster_size + offset
                if item_index >= pool.size():
                    break
                items.append(pool[item_index])
            if items.is_empty():
                continue
            var placed := 0
            for attempt in _regions.size():
                var region: Dictionary = _regions[(cursor + attempt) % _regions.size()]
                placed = _try_cluster(root, region, items, config)
                if placed >= 2:
                    cursor = (cursor + attempt + 1) % _regions.size()
                    break
            if placed < 2:
                _scatter_items(root, items)
            _cluster_total += 1

func _try_cluster(root: Node3D, region: Dictionary, items: Array, config: Dictionary) -> int:
    var rect: Rect2 = region["rect"]
    var spacing := float(config["spacing"])
    var count := items.size()
    var candidate_edges := [0, 1, 2, 3]
    _shuffle(candidate_edges)
    var best_positions: Array = []
    var best_anchor := Vector3.ZERO
    var best_dir := Vector2.ZERO
    for edge in candidate_edges:
        for t_value in [0.28, 0.5, 0.72]:
            var anchor := Vector2.ZERO
            var direction := Vector2.ZERO
            if edge == 0:
                anchor = Vector2(lerpf(rect.position.x + 2.4, rect.end.x - 2.4, t_value), rect.position.y + 2.4)
                direction = Vector2(1, 0)
            elif edge == 1:
                anchor = Vector2(lerpf(rect.position.x + 2.4, rect.end.x - 2.4, t_value), rect.end.y - 2.4)
                direction = Vector2(1, 0)
            elif edge == 2:
                anchor = Vector2(rect.position.x + 2.4, lerpf(rect.position.y + 2.4, rect.end.y - 2.4, t_value))
                direction = Vector2(0, 1)
            else:
                anchor = Vector2(rect.end.x - 2.4, lerpf(rect.position.y + 2.4, rect.end.y - 2.4, t_value))
                direction = Vector2(0, 1)
            var start := anchor - direction * (spacing * float(count - 1) * 0.5)
            var positions: Array = []
            for index in count:
                var p := start + direction * (spacing * float(index))
                if not rect.grow(-0.8).has_point(p):
                    continue
                var asset_id := str(items[index].get("id", ""))
                var radius := _asset_radius(asset_id) * 0.85
                if _position_free(p.x, p.y, radius):
                    positions.append(Vector3(p.x, _terrain_height_at(p.x, p.y), p.y))
            if positions.size() > best_positions.size():
                best_positions = positions
                best_anchor = Vector3(anchor.x, 0.0, anchor.y)
                best_dir = direction
    if best_positions.size() < 2:
        return 0
    var placed := 0
    for index in best_positions.size():
        var pos: Vector3 = best_positions[index]
        var item: Dictionary = items[index] if index < items.size() else items[items.size() - 1]
        var asset_id := str(item.get("id", ""))
        var yaw := _face_center_yaw(pos)
        var node := _spawn_asset(asset_id, root, pos + Vector3(0, 0.015, 0), yaw, 1.0, false)
        if node != null:
            _spawned_ids[asset_id] = true
            _reserve(pos, _asset_radius(asset_id) * 0.9, "cluster")
            placed += 1
    if placed >= 2:
        var first: Vector3 = best_positions[0]
        var last: Vector3 = best_positions[placed - 1]
        var center_pos := (first + last) * 0.5
        var length := maxf(first.distance_to(last) + 1.4, 2.4)
        var rotation_y := 0.0 if absf(best_dir.x) > absf(best_dir.y) else PI * 0.5
        Geo.box(root, Vector3(length, 0.055, 2.65), center_pos + Vector3(0, 0.012, 0), config["mat"], "ClusterMat", false, rotation_y)
        var label_key := str(config["category"])
        if _font != null and not _labeled_categories.has(label_key):
            _labeled_categories[label_key] = true
            Geo.label(root, str(config["label"]), center_pos + Vector3(0, 0.42, 0), Palette.ink(), _font, 22, 0.006, 0.0, true)
    return placed

func _scatter_items(root: Node3D, items: Array) -> void:
    for item in items:
        var asset_id := str(item.get("id", ""))
        var pos := _find_free_position(_asset_radius(asset_id) * 1.1)
        if pos == Vector3.INF:
            continue
        var node := _spawn_asset(asset_id, root, pos, _face_center_yaw(pos), 1.0, false)
        if node != null:
            _spawned_ids[asset_id] = true
            _reserve(pos, _asset_radius(asset_id), "scatter")

func _category_pool(category: String) -> Array:
    var result: Array = []
    var values: Array = _catalog_by_category.get(category, [])
    for value in values:
        if typeof(value) != TYPE_DICTIONARY:
            continue
        var asset: Dictionary = value
        var asset_id := str(asset.get("id", ""))
        if asset_id == "":
            continue
        if category == "environment" and asset_id.begins_with("arch."):
            continue
        if category == "environment" and str(asset.get("slot", "")) in ["Doors", "Walls", "Floor Tiles", "Corner Walls", "Platforms", "Stairs", "Arches", "Railings", "Windows"]:
            continue
        if category == "nature" and _is_nature_ground(asset):
            continue
        if not ResourceLoader.exists(WorldAdapter.get_asset_path(asset_id)):
            continue
        result.append(asset)
    return result

# —— 自然景观 ——

func _build_nature(root: Node3D) -> void:
    var pool := _category_pool("nature")
    if pool.is_empty():
        return
    _shuffle(pool)
    for asset in pool:
        var asset_id := str(asset.get("id", ""))
        var radius := _asset_radius(asset_id)
        var pos := _find_free_position(maxf(radius, 0.55))
        if pos == Vector3.INF:
            continue
        var node := _spawn_asset(asset_id, root, pos, _rng.randf_range(0.0, 360.0), _nature_scale(asset_id), false)
        if node != null:
            _spawned_ids[asset_id] = true
            _reserve(pos, radius, "nature")
    for group_name in ["nat-grass-tuft", "nat-grass-small", "nat-flower-red", "nat-flower-yellow", "nat-flower-purple", "nat-bush-small"]:
        for group_index in 8:
            var base := _find_free_position(1.4)
            if base == Vector3.INF:
                continue
            for offset in 3:
                var p := base + Vector3(_rng.randf_range(-1.3, 1.3), 0.0, _rng.randf_range(-1.3, 1.3))
                if not _position_free(p.x, p.z, 0.35):
                    continue
                var node := _spawn_asset(group_name, root, p, _rng.randf_range(0.0, 360.0), _rng.randf_range(0.8, 1.15), false)
                if node != null:
                    _spawned_ids[group_name] = true
                    _reserve(p, 0.35, "nature_group")
    _build_region_tree_clusters(root)
    for building_value in WorldAdapter.get_buildings():
        if typeof(building_value) != TYPE_DICTIONARY:
            continue
        var rect := WorldAdapter.bounds_rect(building_value.get("footprint", {}))
        if rect.size.x <= 0.0:
            continue
        for side in 4:
            var p := _point_near_rect(rect, side, 1.6)
            if p == Vector3.INF:
                continue
            var asset_id: String = ["nat-bush", "nat-rock-small", "nat-flower-yellow", "nat-grass-tuft"][side % 4]
            var node := _spawn_asset(asset_id, root, p, _rng.randf_range(0.0, 360.0), 1.0, false)
            if node != null:
                _spawned_ids[asset_id] = true
                _reserve(p, 0.6, "building_edge")

func _build_region_tree_clusters(root: Node3D) -> void:
    var tree_ids := ["nat-tree-oak", "nat-tree-broad", "nat-tree-pine", "nat-tree-pine-round", "nat-tree-small"]
    for region in _regions:
        var rect: Rect2 = region["rect"]
        for cluster_index in 2:
            var anchor := Vector2(
                _rng.randf_range(rect.position.x + 4.0, rect.end.x - 4.0),
                _rng.randf_range(rect.position.y + 4.0, rect.end.y - 4.0)
            )
            for tree_index in 4:
                var p := anchor + Vector2(_rng.randf_range(-5.0, 5.0), _rng.randf_range(-5.0, 5.0))
                if not rect.grow(-1.5).has_point(p):
                    continue
                if not _position_free(p.x, p.y, 1.15):
                    continue
                var tree_id: String = tree_ids[_rng.randi_range(0, tree_ids.size() - 1)]
                var node := _spawn_asset(tree_id, root, Vector3(p.x, _terrain_height_at(p.x, p.y), p.y), _rng.randf_range(0.0, 360.0), _rng.randf_range(0.9, 1.25), false)
                if node != null:
                    _spawned_ids[tree_id] = true
                    _reserve(Vector3(p.x, 0, p.y), 1.1, "region_tree")
                if tree_index % 2 == 0:
                    var bush_id := "nat-bush-small" if tree_index % 4 == 0 else "nat-bush"
                    var bush_p := p + Vector2(_rng.randf_range(-1.8, 1.8), _rng.randf_range(-1.8, 1.8))
                    if _position_free(bush_p.x, bush_p.y, 0.55):
                        var bush := _spawn_asset(bush_id, root, Vector3(bush_p.x, _terrain_height_at(bush_p.x, bush_p.y), bush_p.y), _rng.randf_range(0.0, 360.0), 1.0, false)
                        if bush != null:
                            _spawned_ids[bush_id] = true
                            _reserve(Vector3(bush_p.x, 0, bush_p.y), 0.5, "region_bush")

func _build_perimeter_tree_line(root: Node3D) -> void:
    if _bounds.size.x <= 0.0:
        return
    var tree_ids := ["nat-tree-oak", "nat-tree-broad", "nat-tree-pine", "nat-tree-pine-round", "nat-tree-small"]
    var edge_ids := ["nat-bush-large", "nat-bush", "nat-rock-a", "nat-rock-b", "nat-stone-tall"]
    var center := Vector2(_world_center.x, _world_center.z)
    var rx := _bounds.size.x * 0.5 + 6.0
    var rz := _bounds.size.y * 0.5 + 6.0
    for index in 44:
        var angle := (float(index) / 44.0) * TAU + _rng.randf_range(-0.04, 0.04)
        var radius_scale := _rng.randf_range(1.0, 1.35)
        var x := center.x + cos(angle) * rx * radius_scale
        var z := center.y + sin(angle) * rz * radius_scale
        var tree_id: String = tree_ids[index % tree_ids.size()]
        var pos := Vector3(x, -0.42, z)
        var node := _spawn_asset(tree_id, root, pos, _rng.randf_range(0.0, 360.0), _rng.randf_range(1.05, 1.5), false)
        if node != null:
            _spawned_ids[tree_id] = true
        if index % 3 == 0:
            var edge_id: String = edge_ids[index % edge_ids.size()]
            var edge_pos := pos + Vector3(_rng.randf_range(-2.0, 2.0), 0.0, _rng.randf_range(-2.0, 2.0))
            var edge_node := _spawn_asset(edge_id, root, edge_pos, _rng.randf_range(0.0, 360.0), _rng.randf_range(0.9, 1.3), false)
            if edge_node != null:
                _spawned_ids[edge_id] = true

func _build_outer_nature(root: Node3D) -> void:
    if _bounds.size.x <= 0.0:
        return
    var center := Vector2(_world_center.x, _world_center.z)
    var rx := _bounds.size.x * 0.5
    var rz := _bounds.size.y * 0.5
    var tree_ids := ["nat-tree-small", "nat-tree-oak", "nat-tree-broad", "nat-tree-pine"]
    var low_ids := ["nat-bush", "nat-bush-large", "nat-rock-small", "nat-rock-a", "nat-flower-yellow", "nat-grass-tuft"]
    for index in 96:
        var angle := (float(index) / 96.0) * TAU + _rng.randf_range(-0.05, 0.05)
        var inset := _rng.randf_range(2.0, 20.0)
        var x := center.x + cos(angle) * (rx + inset)
        var z := center.y + sin(angle) * (rz + inset)
        var asset_id: String
        if index % 3 == 0:
            asset_id = tree_ids[index % tree_ids.size()]
        else:
            asset_id = low_ids[index % low_ids.size()]
        var y := -0.11 if inset < 21.0 else -0.42
        var node := _spawn_asset(asset_id, root, Vector3(x, y, z), _rng.randf_range(0.0, 360.0), _rng.randf_range(0.85, 1.35), false)
        if node != null:
            _spawned_ids[asset_id] = true
    # 出生点南侧是相机最容易看到的“空前景”，补一条更密的林带。
    var south_edge_z := _bounds.end.y + 3.0
    for index in 34:
        var south_x := lerpf(_bounds.position.x - 6.0, _bounds.end.x + 6.0, float(index) / 33.0) + _rng.randf_range(-1.2, 1.2)
        var south_z := south_edge_z + _rng.randf_range(0.0, 17.0)
        var tree_id: String = tree_ids[index % tree_ids.size()]
        var tree := _spawn_asset(tree_id, root, Vector3(south_x, -0.11, south_z), _rng.randf_range(0.0, 360.0), _rng.randf_range(0.9, 1.3), false)
        if tree != null:
            _spawned_ids[tree_id] = true
        if index % 2 == 0:
            var bush_id: String = low_ids[index % low_ids.size()]
            var bush := _spawn_asset(bush_id, root, Vector3(south_x + _rng.randf_range(-2.0, 2.0), -0.11, south_z + _rng.randf_range(-2.0, 2.0)), _rng.randf_range(0.0, 360.0), 1.0, false)
            if bush != null:
                _spawned_ids[bush_id] = true
    # 南侧草甸：补足相机前景，避免出生点下方是一整块空草地。
    for index in 48:
        var meadow_x := _rng.randf_range(_bounds.position.x - 8.0, _bounds.end.x + 8.0)
        var meadow_z := _rng.randf_range(_bounds.end.y + 2.0, _bounds.end.y + 20.0)
        var meadow_id: String = ["nat-flower-red", "nat-flower-yellow", "nat-flower-purple", "nat-grass-tuft", "nat-grass-small"][index % 5]
        var meadow := _spawn_asset(meadow_id, root, Vector3(meadow_x, -0.11, meadow_z), _rng.randf_range(0.0, 360.0), _rng.randf_range(0.85, 1.25), false)
        if meadow != null:
            _spawned_ids[meadow_id] = true

func _build_horizon(root: Node3D) -> void:
    var center := Vector2(_world_center.x, _world_center.z)
    for ring in 2:
        var count := 9 + ring * 5
        var base_radius := 96.0 + float(ring) * 34.0
        for index in count:
            var angle := (float(index) / float(count)) * TAU + float(ring) * 0.23
            var radius := base_radius + _rng.randf_range(-10.0, 16.0)
            var pos := Vector3(center.x + cos(angle) * radius, -5.2 + float(ring) * 1.2, center.y + sin(angle) * radius)
            var hill := MeshInstance3D.new()
            hill.name = "HorizonHill"
            var mesh := SphereMesh.new()
            mesh.radius = 1.0
            mesh.height = 2.0
            mesh.radial_segments = 16
            mesh.rings = 8
            hill.mesh = mesh
            hill.position = pos
            hill.scale = Vector3(_rng.randf_range(12.0, 23.0), _rng.randf_range(3.2, 6.0), _rng.randf_range(10.0, 19.0))
            hill.material_override = Palette.material(Palette.hill_far() if ring == 0 else Palette.hill_near())
            root.add_child(hill)

# —— 路径家具 / 灯具 ——

func _build_path_furniture(root: Node3D) -> void:
    var lamp_spacing := 12.0
    for segment in _path_segments:
        var a: Vector2 = segment["a"]
        var b: Vector2 = segment["b"]
        var length := a.distance_to(b)
        if length < 3.0:
            continue
        var direction := (b - a).normalized()
        var normal := Vector2(-direction.y, direction.x)
        var steps := int(length / lamp_spacing)
        for step in steps + 1:
            var t := clampf(float(step) / maxf(float(steps), 1.0), 0.08, 0.92)
            var p := a.lerp(b, t) + normal * (3.9 if step % 2 == 0 else -3.9)
            if _position_free(p.x, p.y, 0.45):
                _spawn_lamp(root, p)
    for segment in _path_segments:
        if str(segment["kind"]) != "main":
            continue
        var a: Vector2 = segment["a"]
        var b: Vector2 = segment["b"]
        var mid := a.lerp(b, 0.5)
        for side in [-1.0, 1.0]:
            var p := mid + Vector2(side * 5.2, 0.0)
            if _position_free(p.x, p.y, 0.8):
                var node := _spawn_asset("furn-bench", root, Vector3(p.x, _terrain_height_at(p.x, p.y), p.y), _face_center_yaw(Vector3(p.x, 0, p.y)), 1.0, false)
                if node != null:
                    _spawned_ids["furn-bench"] = true
                    _reserve(Vector3(p.x, 0, p.y), 0.8, "bench")

func _spawn_lamp(root: Node3D, p: Vector2) -> void:
    var y := _terrain_height_at(p.x, p.y)
    var base := Vector3(p.x, y, p.y)
    Geo.cylinder(root, 0.09, 0.13, 2.6, base + Vector3(0, 1.3, 0), Palette.ink().lightened(0.18), "PathLampPole", 8, false)
    Geo.box_emissive(root, Vector3(0.38, 0.38, 0.38), base + Vector3(0, 2.65, 0), Color(1.0, 0.90, 0.66), Color(1.0, 0.72, 0.32), "PathLampGlow")
    Geo.box(root, Vector3(0.5, 0.08, 0.5), base + Vector3(0, 2.87, 0), Palette.gold(), "PathLampCap", false)
    _reserve(base, 0.45, "lamp")

# —— 传送门 ——

func _spawn_portals(root: Node3D) -> void:
    var scene_ids := _outdoor_scene_ids()
    for portal_value in WorldAdapter.get_portals():
        if typeof(portal_value) != TYPE_DICTIONARY:
            continue
        var portal: Dictionary = portal_value
        var ext: Dictionary = portal.get("extensions", {})
        if bool(ext.get("locked", false)):
            continue
        var from_scene := str(portal.get("from", {}).get("scene", ""))
        if not scene_ids.has(from_scene):
            continue
        var node := PortalInteractable.new()
        node.name = "Portal_" + str(portal.get("portalId", "")).replace(".", "_")
        node.setup(portal, false)
        node.position = WorldAdapter.vec3(portal.get("from", {}).get("position", [0, 0, 0]))
        root.add_child(node)

# —— 通用工具 ——

func _spawn_asset(asset_id: String, parent: Node3D, pos: Vector3, yaw: float = 0.0, scale_factor: float = 1.0, collide: bool = false) -> Node3D:
    if asset_id == "" or asset_id == "<null>":
        return null
    var node := _assets.spawn(asset_id, parent, pos, yaw, scale_factor, collide)
    if node == null:
        var size := WorldAdapter.get_asset_size(asset_id)
        if size.x <= 0.0 or size.y <= 0.0 or size.z <= 0.0:
            size = Vector3(1.0, 1.0, 1.0)
        node = Geo.box(parent, size, pos + Vector3(0, size.y * 0.5, 0), Palette.stone(), "Fallback_" + asset_id.replace(".", "-"), collide)
        push_warning("[GenericWorld] 未知 assetId 回退几何: %s" % asset_id)
    _placed_total += 1
    return node

func _find_free_position(radius: float) -> Vector3:
    if _regions.is_empty():
        return Vector3.INF
    for attempt in 80:
        var region: Dictionary = _regions[_rng.randi_range(0, _regions.size() - 1)]
        var rect: Rect2 = region["rect"]
        if rect.size.x <= 4.0 or rect.size.y <= 4.0:
            continue
        var x := _rng.randf_range(rect.position.x + 2.0, rect.end.x - 2.0)
        var z := _rng.randf_range(rect.position.y + 2.0, rect.end.y - 2.0)
        if _position_free(x, z, radius):
            return Vector3(x, _terrain_height_at(x, z) + 0.015, z)
    return Vector3.INF

func _position_free(x: float, z: float, radius: float) -> bool:
    if _bounds.size.x > 0.0 and not _bounds.grow(0.5).has_point(Vector2(x, z)):
        return false
    for blocked in _blocked_rects:
        var rect: Rect2 = blocked["rect"]
        if rect.grow(radius).has_point(Vector2(x, z)):
            return false
    for segment in _path_segments:
        var a: Vector2 = segment["a"]
        var b: Vector2 = segment["b"]
        var distance := _distance_to_segment(Vector2(x, z), a, b)
        if distance < float(segment["width"]) * 0.5 + radius + 0.55:
            return false
    for occupied in _occupied:
        var ox := float(occupied["x"])
        var oz := float(occupied["z"])
        var oradius := float(occupied["r"])
        if Vector2(x - ox, z - oz).length() < radius + oradius:
            return false
    return true

func _reserve(pos: Vector3, radius: float, tag: String = "") -> void:
    _occupied.append({"x": pos.x, "z": pos.z, "r": radius, "tag": tag})

func _distance_to_segment(p: Vector2, a: Vector2, b: Vector2) -> float:
    var ab := b - a
    var length_squared := ab.length_squared()
    if length_squared <= 0.0001:
        return p.distance_to(a)
    var t := clampf((p - a).dot(ab) / length_squared, 0.0, 1.0)
    return p.distance_to(a + ab * t)

func _terrain_height_at(x: float, z: float) -> float:
    var height := 0.0
    for layer_value in _terrain_layers:
        if typeof(layer_value) != TYPE_DICTIONARY:
            continue
        var layer: Dictionary = layer_value
        var rect := WorldAdapter.bounds_rect(layer.get("bounds", {}))
        if rect.size.x > 0.0 and rect.has_point(Vector2(x, z)):
            height = maxf(height, float(layer.get("y", 0.0)))
    return height

func _asset_radius(asset_id: String) -> float:
    var size := WorldAdapter.get_asset_size(asset_id)
    return clampf(maxf(size.x, size.z) * 0.44, 0.32, 3.2)

func _nature_scale(asset_id: String) -> float:
    if asset_id.contains("tree") or asset_id.contains("cliff"):
        return _rng.randf_range(0.9, 1.18)
    if asset_id.contains("rock"):
        return _rng.randf_range(0.85, 1.15)
    return _rng.randf_range(0.9, 1.2)

func _point_near_rect(rect: Rect2, side: int, offset: float) -> Vector3:
    var x := 0.0
    var z := 0.0
    if side == 0:
        x = _rng.randf_range(rect.position.x, rect.end.x)
        z = rect.position.y - offset
    elif side == 1:
        x = rect.end.x + offset
        z = _rng.randf_range(rect.position.y, rect.end.y)
    elif side == 2:
        x = _rng.randf_range(rect.position.x, rect.end.x)
        z = rect.end.y + offset
    else:
        x = rect.position.x - offset
        z = _rng.randf_range(rect.position.y, rect.end.y)
    if _position_free(x, z, 0.6):
        return Vector3(x, _terrain_height_at(x, z) + 0.015, z)
    return Vector3.INF

func _face_center_yaw(pos: Vector3) -> float:
    var target := _world_center
    if _regions.size() > 0:
        var region: Dictionary = _nearest_region(pos)
        if not region.is_empty():
            target = region["center"]
    return rad_to_deg(atan2(target.x - pos.x, target.z - pos.z))

func _nearest_region(pos: Vector3) -> Dictionary:
    var best: Dictionary = {}
    var best_distance := INF
    for region in _regions:
        var center: Vector3 = region["center"]
        var distance := Vector2(pos.x - center.x, pos.z - center.z).length()
        if distance < best_distance:
            best_distance = distance
            best = region
    return best

func _catalog_has(asset_id: String) -> bool:
    for asset in _catalog:
        if str(asset.get("id", "")) == asset_id:
            return true
    return false

func _is_nature_ground(asset: Dictionary) -> bool:
    if str(asset.get("category", "")) != "nature":
        return false
    var subcategory := str(asset.get("subcategory", ""))
    if _is_lab_world:
        return NATURE_SKIP_LAB.has(subcategory)
    return NATURE_SKIP_ANY.has(subcategory)

func _shuffle(array: Array) -> void:
    for i in range(array.size() - 1, 0, -1):
        var j := _rng.randi_range(0, i)
        var tmp: Variant = array[i]
        array[i] = array[j]
        array[j] = tmp

func _ground_color() -> Color:
    if not _layout_tiles().is_empty():
        var terrain: Dictionary = WorldAdapter.spec.get("terrain", {}).get("base", {})
        return _hex_color(str(terrain.get("color", "")), Palette.lawn())
    return Palette.lawn().darkened(0.02)

func _path_color() -> Color:
    return _hex_color(str(_palette.get("path", "")), Palette.stone())

func _region_color() -> Color:
    return _hex_color(str(_palette.get("regionDefault", "")), Palette.ivory())

func _structure_color() -> Color:
    return _hex_color(str(_palette.get("structure", "")), Palette.ivory())

func _accent_color() -> Color:
    return _hex_color(str(_palette.get("accent", "")), Palette.teal())

func _roof_color() -> Color:
    return _hex_color(str(_palette.get("gold", "")), Palette.roof_teal()).darkened(0.12)

func _stone_color() -> Color:
    return Palette.stone()

func _wood_color() -> Color:
    return Palette.wood()

func _gold_color() -> Color:
    return Palette.gold()

func _hex_color(value: String, fallback: Color) -> Color:
    if value.begins_with("#"):
        return Color(value)
    return fallback
