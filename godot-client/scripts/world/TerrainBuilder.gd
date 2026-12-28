class_name TerrainBuilder
extends Node3D
## TerrainBuilder — 只读取 WorldSpec 的 region/path 数据，生成连续地面、区域台面、道路与边界。

var _font: Font

func build(root: Node3D, region_ids: Array, path_ids: Array) -> void:
	_font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
	_build_ground(root)
	_build_water(root)
	for index in region_ids.size():
		var region := WorldAdapter.get_region(str(region_ids[index]))
		if region.is_empty():
			continue
		_build_region(root, region, index)
	for path_id in path_ids:
		var path := WorldAdapter.get_world_path(str(path_id))
		if path.is_empty():
			continue
		_build_path(root, path)
	_build_boundaries(root)
	_build_region_labels(root, region_ids)

func _build_ground(root: Node3D) -> void:
	var bounds := WorldAdapter.get_bounds()
	var rect := WorldAdapter.bounds_rect(bounds)
	var center_x := rect.position.x + rect.size.x * 0.5
	var center_z := rect.position.y + rect.size.y * 0.5
	Geo.plane(root, Vector2(rect.size.x, rect.size.y), Vector3(center_x, -0.08, center_z), Palette.lawn(), "Ground", true)
	# 草坪上的两条深浅色带，给大片地面一个尺度参照。
	for z_offset in [-16.0, 16.0]:
		Geo.box(root, Vector3(rect.size.x - 8.0, 0.015, 2.2), Vector3(center_x, -0.065, center_z + z_offset), Palette.lawn_dark(), "LawnBand", false)
	# 外圈土色台基，让 112×112 的世界边界在等距视角里更明确。
	Geo.box(root, Vector3(rect.size.x + 2.0, 0.18, rect.size.y + 2.0), Vector3(center_x, -0.20, center_z), Palette.stone_dark(), "GroundRim", false)

func _build_water(root: Node3D) -> void:
	var bounds := WorldAdapter.get_bounds()
	var rect := WorldAdapter.bounds_rect(bounds)
	var water_z := rect.position.y + rect.size.y + 10.0
	var water := Geo.plane(root, Vector2(rect.size.x + 20.0, 24.0), Vector3(rect.position.x + rect.size.x * 0.5, -0.22, water_z), Palette.water(), "SouthWater", false)
	var water_material := ShaderMaterial.new()
	water_material.shader = load("res://shaders/water.gdshader")
	water.material_override = water_material
	# 渡口岸线：抬高的石质边缘，保留主路缺口。
	Geo.box(root, Vector3(28.0, 0.55, 0.8), Vector3(0, 0.27, 42.6), Palette.stone(), "DockQuay", true)
	for x in [-10.0, -5.0, 0.0, 5.0, 10.0]:
		Geo.box(root, Vector3(0.35, 1.0, 0.35), Vector3(x, 0.5, 42.2), Palette.stone_dark(), "QuayPost", true)
	# 岸线泡沫与浅水带，避免水陆边界只是一条硬线。
	Geo.box(root, Vector3(30.0, 0.035, 0.18), Vector3(0, -0.17, 43.8), Palette.ivory_light(), "ShoreFoam", false)
	Geo.box(root, Vector3(30.0, 0.02, 1.4), Vector3(0, -0.19, 44.6), Palette.water_light(), "ShallowWater", false)

func _build_region(root: Node3D, region: Dictionary, index: int) -> void:
	var bounds: Dictionary = region.get("bounds", {})
	var rect := WorldAdapter.bounds_rect(bounds)
	var center := Vector3(rect.position.x + rect.size.x * 0.5, 0.025 + index * 0.003, rect.position.y + rect.size.y * 0.5)
	var map_color := _hex_color(str(region.get("mapColor", "#EADCC4")), Palette.ivory())
	var region_id := str(region.get("regionId", ""))
	if region_id == "region.arrival-dock":
		map_color = map_color.lerp(Palette.lawn(), 0.46)
	elif region_id == "region.pivot-gallery":
		map_color = map_color.lerp(Palette.lawn(), 0.14)
	else:
		map_color = map_color.lerp(Palette.stone(), 0.10)
	var size := Vector3(rect.size.x, 0.08, rect.size.y)
	Geo.box(root, size + Vector3(0.8, 0.04, 0.8), Vector3(center.x, 0.005, center.z), Palette.stone_dark(), "RegionRim_" + str(region.get("regionId", "")), false)
	Geo.box(root, size, center, map_color, "Region_" + str(region.get("regionId", "")), false)

func _build_path(root: Node3D, path: Dictionary) -> void:
	var points: Array = path.get("points", [])
	if points.size() < 2:
		return
	var width := float(path.get("width", 5.0))
	var kind := str(path.get("kind", "secondary"))
	var color := Palette.ivory() if kind == "main" else Palette.stone()
	if kind == "garden":
		color = Palette.grass()
	if kind == "bridge":
		color = Palette.teal_light()
	for index in points.size() - 1:
		var a := WorldAdapter.vec2_xz(points[index])
		var b := WorldAdapter.vec2_xz(points[index + 1])
		Geo.path_segment(root, a, b, width + 0.55, Palette.stone_dark(), 0.030, "PathRim_%s_%d" % [path.get("pathId", ""), index])
		Geo.path_segment(root, a, b, width, color, 0.045, "Path_%s_%d" % [path.get("pathId", ""), index])
		if kind == "main":
			Geo.path_segment(root, a, b, 0.16, Palette.gold_light(), 0.055, "PathLine_%s_%d" % [path.get("pathId", ""), index])

func _build_boundaries(root: Node3D) -> void:
	var bounds := WorldAdapter.get_bounds()
	var rect := WorldAdapter.bounds_rect(bounds)
	var west := rect.position.x
	var east := rect.position.x + rect.size.x
	var north := rect.position.y
	var south := rect.position.y + rect.size.y
	var wall_color := Palette.stone_dark()
	Geo.box(root, Vector3(0.8, 1.4, rect.size.y), Vector3(west, 0.7, north + rect.size.y * 0.5), wall_color, "WestBoundary", true)
	Geo.box(root, Vector3(0.8, 1.4, rect.size.y), Vector3(east, 0.7, north + rect.size.y * 0.5), wall_color, "EastBoundary", true)
	Geo.box(root, Vector3(rect.size.x, 1.4, 0.8), Vector3(west + rect.size.x * 0.5, 0.7, north), wall_color, "NorthBoundary", true)
	Geo.box(root, Vector3(rect.size.x, 0.7, 0.8), Vector3(west + rect.size.x * 0.5, 0.35, south), wall_color, "SouthBoundary", true)

func _build_region_labels(root: Node3D, region_ids: Array) -> void:
	if _font == null:
		return
	for region_id in region_ids:
		var region := WorldAdapter.get_region(str(region_id))
		if region.is_empty():
			continue
		var label_value: Variant = region.get("mapLabel", null)
		if typeof(label_value) != TYPE_ARRAY or label_value.size() < 2:
			continue
		var label_pos := Vector3(float(label_value[0]), 0.75, float(label_value[1]))
		Geo.label(root, str(region.get("name", "")), label_pos, Palette.ink(), _font, 34, 0.008, 0.0, true)

func _hex_color(hex: String, fallback: Color) -> Color:
	if hex.begins_with("#"):
		return Color(hex)
	return fallback
