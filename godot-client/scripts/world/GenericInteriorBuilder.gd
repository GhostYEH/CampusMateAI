class_name GenericInteriorBuilder
extends Node3D
## GenericInteriorBuilder — generic 模式通用室内，按 interiorId 动态装配。
## 布局来自 interiors[].layoutObjects（kind/position/assetId/label）；未知 assetId 回退几何 + warning。
## legacy 的 PivotGallery 仍由 InteriorBuilder 专属路径装配，不在本类覆盖范围。

var _assets: AssetLoader
var _font: Font

func build(root: Node3D, interior_id: String) -> void:
    _font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
    _assets = AssetLoader.new()
    _assets.name = "GenericInteriorAssetLoader"
    add_child(_assets)
    var interior := WorldAdapter.get_interior(interior_id)
    if interior.is_empty():
        push_error("[GenericInterior] missing interior: " + interior_id)
        return
    _build_shell(root, interior)
    _build_layout_objects(root, interior)
    _spawn_npcs(root, interior_id)
    _spawn_interactables(root, interior_id)
    _spawn_exit_portal(root, interior)

func _build_shell(root: Node3D, interior: Dictionary) -> void:
    var rect := WorldAdapter.bounds_rect(interior.get("bounds", {}))
    if rect.size.x <= 0.0 or rect.size.y <= 0.0:
        return
    var cx := rect.position.x + rect.size.x * 0.5
    var cz := rect.position.y + rect.size.y * 0.5
    var wall_h := 3.6
    var art: Dictionary = interior.get("extensions", {})
    var floor_color := Color.from_string(str(art.get("floorColor", "")), Palette.ivory())
    var wall_color := Color.from_string(str(art.get("wallColor", "")), Palette.stone())
    Geo.plane(root, Vector2(rect.size.x, rect.size.y), Vector3(cx, 0.02, cz), floor_color, "InteriorFloor", true)
    Geo.box(root, Vector3(rect.size.x + 0.4, 0.18, rect.size.y + 0.4), Vector3(cx, -0.08, cz), Palette.stone_dark(), "InteriorPlinth", false)
    # 北墙 / 西墙完整；东 / 南低矮切面，保证等距相机可见室内。
    Geo.box(root, Vector3(rect.size.x, wall_h, 0.35), Vector3(cx, wall_h * 0.5 + 0.1, rect.position.y), wall_color, "InteriorNorthWall", true)
    Geo.box(root, Vector3(0.35, wall_h, rect.size.y), Vector3(rect.position.x, wall_h * 0.5 + 0.1, cz), wall_color, "InteriorWestWall", true)
    Geo.box(root, Vector3(rect.size.x, 0.62, 0.30), Vector3(cx, 0.31, rect.position.y + rect.size.y), wall_color, "InteriorSouthCutaway", true)
    Geo.box(root, Vector3(0.30, 0.62, rect.size.y), Vector3(rect.position.x + rect.size.x, 0.31, cz), wall_color, "InteriorEastCutaway", true)
    # 边界碰撞，防止玩家走出低矮切面。
    Geo.add_box_collision(root, Vector3(rect.size.x + 2.0, 3.0, 0.4), Vector3(cx, 1.5, rect.position.y + rect.size.y + 0.4), 0.0, "InteriorSouthBoundary")
    Geo.add_box_collision(root, Vector3(0.4, 3.0, rect.size.y + 2.0), Vector3(rect.position.x + rect.size.x + 0.4, 1.5, cz), 0.0, "InteriorEastBoundary")
    if _font != null:
        Geo.label(root, str(interior.get("name", "室内")), Vector3(cx, wall_h + 0.4, cz), Palette.ink(), _font, 36, 0.009, 0.0, true)

func _build_layout_objects(root: Node3D, interior: Dictionary) -> void:
    for object_value in interior.get("layoutObjects", []):
        if typeof(object_value) != TYPE_DICTIONARY:
            continue
        var object: Dictionary = object_value
        var position_value: Variant = object.get("position", [0, 0])
        var pos := Vector3.ZERO
        if typeof(position_value) == TYPE_ARRAY and position_value.size() >= 3:
            pos = WorldAdapter.vec3(position_value)
        elif typeof(position_value) == TYPE_ARRAY and position_value.size() == 2:
            pos = Vector3(float(position_value[0]), 0.0, float(position_value[1]))
        var asset_id := str(object.get("assetId", ""))
        var label := str(object.get("label", ""))
        var node: Node3D = null
        if asset_id != "":
            node = _assets.spawn(asset_id, root, pos, 0.0, 1.0, false)
            if node == null:
                push_warning("[GenericInterior] 未知 assetId 回退几何: %s" % asset_id)
                node = Geo.box(root, Vector3(1.0, 1.0, 1.0), pos, Palette.stone(), "Fallback_" + asset_id.replace(".", "-"), false)
        if _font != null and label != "":
            Geo.label(root, label, pos + Vector3(0, 1.6, 0), Palette.ivory_light(), _font, 28, 0.008, 0.0, true)

func _spawn_npcs(root: Node3D, interior_id: String) -> void:
    var manager := NPCManager.new()
    manager.name = "GenericInteriorNPCManager"
    add_child(manager)
    manager.spawn_for_scenes(root, [interior_id])

func _spawn_interactables(root: Node3D, interior_id: String) -> void:
    for item_value in WorldAdapter.get_interactables_in_scenes([interior_id]):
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

func _spawn_exit_portal(root: Node3D, interior: Dictionary) -> void:
    var exit_portal_id := str(interior.get("exitPortal", ""))
    if exit_portal_id == "":
        return
    var portal := WorldAdapter.get_portal(exit_portal_id)
    if portal.is_empty():
        return
    var node := PortalInteractable.new()
    node.name = "PortalExit_" + exit_portal_id.replace(".", "_")
    node.setup(portal, true)
    node.position = WorldAdapter.vec3(portal.get("from", {}).get("position", [0, 0, 0]))
    root.add_child(node)
