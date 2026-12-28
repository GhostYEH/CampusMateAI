class_name Minimap
extends Control
## 等距小地图：直接读 WorldSpec 的 region/path/building/NPC 数据。
## 不是截图缩略图，而是可核对的世界空间关系。

var player: Node3D
var mode := "outdoor"
var _font: Font
var _pulse := 0.0

func _ready() -> void:
	_font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
	if _font == null:
		_font = ThemeDB.fallback_font
	mouse_filter = Control.MOUSE_FILTER_IGNORE

func set_player(value: Node3D) -> void:
	player = value

func set_mode(value: String) -> void:
	mode = value
	queue_redraw()

func _process(delta: float) -> void:
	_pulse += delta
	if player == null or not is_instance_valid(player):
		player = get_tree().get_first_node_in_group("player") as Node3D
	queue_redraw()

func _draw() -> void:
	var map_rect := Rect2(7, 7, size.x - 14, size.y - 14)
	draw_rect(Rect2(Vector2.ZERO, size), Color(0.969, 0.949, 0.906, 0.98), true)
	draw_rect(map_rect, Color(0.902, 0.867, 0.800, 1.0), true)
	if mode == "interior":
		_draw_interior(map_rect)
	else:
		_draw_outdoor(map_rect)
	_draw_player(map_rect)
	_draw_border(map_rect)

func _draw_outdoor(map_rect: Rect2) -> void:
	var bounds := WorldAdapter.get_bounds()
	var region_rect := WorldAdapter.bounds_rect(bounds)
	if region_rect.size.x <= 0.0:
		return
	for region_value in WorldAdapter.get_regions():
		if typeof(region_value) != TYPE_DICTIONARY:
			continue
		var region: Dictionary = region_value
		var rect := WorldAdapter.bounds_rect(region.get("bounds", {}))
		if rect.size.x <= 0.0:
			continue
		var screen_rect := _map_rect(rect, region_rect, map_rect)
		var color := _hex_color(str(region.get("mapColor", "#EADCC4")), Palette.ivory())
		draw_rect(screen_rect, Color(color.r, color.g, color.b, 0.50), true)
		draw_rect(screen_rect, Color(0.55, 0.50, 0.42, 0.30), false, 1.0)
	for path_value in WorldAdapter.get_paths():
		if typeof(path_value) != TYPE_DICTIONARY:
			continue
		var path: Dictionary = path_value
		var points: Array = path.get("points", [])
		if points.size() < 2:
			continue
		var color := Palette.gold() if str(path.get("kind", "")) == "main" else Palette.stone_dark()
		var width := 2.0 if str(path.get("kind", "")) == "main" else 1.0
		for index in points.size() - 1:
			var a := _map_point(WorldAdapter.vec2_xz(points[index]), region_rect, map_rect)
			var b := _map_point(WorldAdapter.vec2_xz(points[index + 1]), region_rect, map_rect)
			draw_line(a, b, color, width, true)
	for building_value in WorldAdapter.get_buildings():
		if typeof(building_value) != TYPE_DICTIONARY:
			continue
		var building: Dictionary = building_value
		var rect := WorldAdapter.bounds_rect(building.get("footprint", {}))
		if rect.size.x <= 0.0:
			continue
		var screen_rect := _map_rect(rect, region_rect, map_rect)
		draw_rect(screen_rect, Color(0.776, 0.498, 0.176, 0.74), true)
		draw_rect(screen_rect, Palette.ink(), false, 1.0)
	for npc_value in WorldAdapter.get_npcs():
		if typeof(npc_value) != TYPE_DICTIONARY:
			continue
		var npc: Dictionary = npc_value
		if str(npc.get("location", {}).get("scene", "")).begins_with("interior."):
			continue
		var pos := WorldAdapter.vec3(npc.get("location", {}).get("position", [0, 0, 0]))
		var screen_pos := _map_point(Vector2(pos.x, pos.z), region_rect, map_rect)
		var color := Palette.teal() if str(npc.get("role", "")) != "quest-giver" else Palette.gold()
		draw_circle(screen_pos, 3.4, color)
		draw_circle(screen_pos, 1.2, Palette.ivory_light())
	if _font != null:
		var caption := "秩域 · 南岸" if WorldAdapter.is_legacy() else "园区地图"
		draw_string(_font, map_rect.position + Vector2(4, 13), caption, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Palette.ink())
		draw_string(_font, map_rect.position + Vector2(map_rect.size.x - 18, 13), "N", HORIZONTAL_ALIGNMENT_LEFT, -1, 10, Palette.teal())

func _draw_interior(map_rect: Rect2) -> void:
	var interior := WorldAdapter.get_interior(GameState.current_interior_id)
	var bounds: Dictionary = interior.get("bounds", {})
	var interior_rect := WorldAdapter.bounds_rect(bounds)
	if interior_rect.size.x <= 0.0:
		return
	var room_rect := _map_rect(interior_rect, interior_rect, map_rect)
	draw_rect(room_rect, Color(0.980, 0.953, 0.890, 1.0), true)
	draw_rect(room_rect, Palette.teal_dark(), false, 2.0)
	if not WorldAdapter.is_legacy():
		_draw_course_room(map_rect, interior_rect, interior)
		return
	# 入口与出口
	var exit_pos := _map_point(Vector2(11, 0), interior_rect, map_rect)
	draw_circle(exit_pos, 4.0, Palette.gold())
	if _font != null:
		draw_string(_font, exit_pos + Vector2(-20, 14), "出口", HORIZONTAL_ALIGNMENT_LEFT, -1, 10, Palette.ink())
		draw_string(_font, map_rect.position + Vector2(4, 13), "主元展厅 · 室内", HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Palette.ink())
	# 教学站
	var stations := [
		{"pos": Vector2(0, 4), "label": "卡桌", "color": Palette.gold()},
		{"pos": Vector2(-4, -2), "label": "整备台", "color": Palette.teal()},
		{"pos": Vector2(-9, 5), "label": "主元墙", "color": Palette.teal_light()},
		{"pos": Vector2(-2, -4), "label": "澄", "color": Palette.gold_light()}
	]
	for station in stations:
		var pos := _map_point(station["pos"], interior_rect, map_rect)
		draw_circle(pos, 3.2, station["color"])
		if _font != null:
			draw_string(_font, pos + Vector2(5, 3), station["label"], HORIZONTAL_ALIGNMENT_LEFT, -1, 9, Palette.ink())
	# 房间名称
	if _font != null:
		draw_string(_font, map_rect.position + Vector2(4, map_rect.size.y - 5), "24 × 18 m", HORIZONTAL_ALIGNMENT_LEFT, -1, 10, Palette.stone_dark())

func _draw_course_room(map_rect: Rect2, interior_rect: Rect2, interior: Dictionary) -> void:
	var exit_portal := WorldAdapter.get_portal(str(interior.get("exitPortal", "")))
	var exit := WorldAdapter.vec3(exit_portal.get("from", {}).get("position", []))
	var exit_point := _map_point(Vector2(exit.x, exit.z), interior_rect, map_rect)
	if not exit_portal.is_empty():
		draw_circle(exit_point, 4.0, Palette.gold())
		if _font != null:
			draw_string(_font, exit_point + Vector2(6, 3), "出口", HORIZONTAL_ALIGNMENT_LEFT, -1, 10, Palette.ink())
	var id := str(interior.get("interiorId", ""))
	for item: Dictionary in WorldAdapter.get_interactables_in_scenes([id]):
		var position := WorldAdapter.vec3(item.get("location", {}).get("position", []))
		var point := _map_point(Vector2(position.x, position.z), interior_rect, map_rect)
		draw_circle(point, 3.4, Palette.teal())
		if _font != null:
			draw_string(_font, point + Vector2(5, 0), str(item.get("name", "")), HORIZONTAL_ALIGNMENT_LEFT, 78, 10, Palette.ink())
	if _font != null:
		draw_string(_font, map_rect.position + Vector2(4, 13), str(interior.get("name", "室内")), HORIZONTAL_ALIGNMENT_LEFT, 165, 11, Palette.ink())

func _draw_player(map_rect: Rect2) -> void:
	if player == null or not is_instance_valid(player):
		return
	var bounds: Dictionary
	if mode == "interior":
		bounds = WorldAdapter.get_interior(GameState.current_interior_id).get("bounds", {})
	else:
		bounds = WorldAdapter.get_bounds()
	var world_rect := WorldAdapter.bounds_rect(bounds)
	var pos := _map_point(Vector2(player.global_position.x, player.global_position.z), world_rect, map_rect)
	var pulse_radius := 5.0 + sin(_pulse * 4.0) * 1.5
	draw_circle(pos, pulse_radius, Color(0.157, 0.510, 0.471, 0.22))
	draw_circle(pos, 3.6, Palette.teal_dark())
	draw_circle(pos, 1.6, Palette.ivory_light())

func _draw_border(map_rect: Rect2) -> void:
	draw_rect(Rect2(map_rect.position - Vector2(1, 1), map_rect.size + Vector2(2, 2)), Palette.gold(), false, 1.0)

func _map_rect(rect: Rect2, world_rect: Rect2, map_rect: Rect2) -> Rect2:
	var top_left := _map_point(rect.position, world_rect, map_rect)
	var bottom_right := _map_point(rect.position + rect.size, world_rect, map_rect)
	return Rect2(top_left, bottom_right - top_left)

func _map_point(point: Vector2, world_rect: Rect2, map_rect: Rect2) -> Vector2:
	var x := 0.0
	var y := 0.0
	if world_rect.size.x != 0.0:
		x = (point.x - world_rect.position.x) / world_rect.size.x
	if world_rect.size.y != 0.0:
		y = (point.y - world_rect.position.y) / world_rect.size.y
	return map_rect.position + Vector2(x * map_rect.size.x, y * map_rect.size.y)

func _hex_color(hex: String, fallback: Color) -> Color:
	if hex.begins_with("#"):
		return Color(hex)
	return fallback
