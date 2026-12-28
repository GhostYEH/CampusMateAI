extends Node3D
class_name WorldShellBuilder
## WorldShellBuilder — 固定世界层装配入口。
## 只消费 WorldAdapter.spec.extensions.shell（由 integration/tools/build-world-shell-v2.mjs 编译），
## 负责环境、岛屿、路径、桥梁、36 设施、NPC、传送门、植被与远景。
## 课程层不得修改本层几何；课程内容只通过 anchorId / interactableId / contentSlot 绑定。

const HIGHLANDS := preload("res://scripts/world_shell/Highlands.gd")
const GARDEN := preload("res://scripts/world_shell/GardenCampus.gd")
const ISLE_WALKS := preload("res://scripts/world_shell/IsleWalks.gd")
const NATURE := preload("res://scripts/world_shell/NatureWilds.gd")
const CLOCK := preload("res://scripts/world_shell/WorldClock.gd")
const TERRAIN_SCRIPT := "res://scripts/world_shell/IslandTerrain.gd"
const DECOR_SCRIPT := "res://scripts/world_shell/IslandDecor.gd"
const BRIDGE_SCRIPT := "res://scripts/world_shell/BridgeBuilder.gd"
const FACILITY_FACTORY_SCRIPT := "res://scripts/world_shell/FacilityFactory.gd"
const FACILITY_INTERACTABLE_SCRIPT := "res://scripts/world_shell/FacilityInteractable.gd"
const LORE_POINT_SCRIPT := "res://scripts/world_shell/ShellLorePoint.gd"
const DRESSING_SCRIPT := "res://scripts/world_shell/WorldDressing.gd"
const SURFACE := preload("res://scripts/world_shell/ShellSurfaceStyle.gd")

var shell: Dictionary = {}
var _assets: AssetLoader
var _font: Font
var _island_roots: Dictionary = {}
var _facility_nodes: Dictionary = {}
var _blockers: Array = []
var _path_segments: Array = []
var _street_paths: Array = []
var _facility_branch_count := 0
var _lantern_count := 0
var _lore_count := 0
var _perf_elapsed := 0.0
var _perf_printed := false
var qa_enabled := false
var clock: CLOCK

func _process(delta: float) -> void:
	if _perf_printed:
		return
	_perf_elapsed += delta
	if _perf_elapsed < (2.0 if qa_enabled else 15.0):
		return
	_perf_printed = not qa_enabled
	_perf_elapsed = 0.
	if qa_enabled and clock != null:
		print("[RiverTime] hour=%.5f light=%s" % [clock.hour, str(clock.sun.global_basis.z)])
	print("[WorldShellPerf] fps=%d draw_calls=%d primitives=%d nodes=%d island=%s" % [
		Engine.get_frames_per_second(),
		int(Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME)),
		int(Performance.get_monitor(Performance.RENDER_TOTAL_PRIMITIVES_IN_FRAME)),
		int(Performance.get_monitor(Performance.OBJECT_NODE_COUNT)),
		GameState.current_scene_id,
	])

static func has_custom_terrain(id: String) -> bool:
	return GARDEN.GARDENS.has(id) or HIGHLANDS.BIOMES.has(id) or id == "island.nature"

func build_outdoor(root: Node3D) -> void:
	if OS.has_feature("web"):
		qa_enabled = bool(JavaScriptBridge.eval("new URLSearchParams(location.search).get('qa') === '1'"))
	shell = WorldAdapter.spec.get("extensions", {}).get("shell", {})
	if shell.is_empty():
		push_error("[WorldShell] bundle 缺少 extensions.shell，拒绝回退旧地图")
		return
	_font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
	if _font == null:
		_font = ThemeDB.fallback_font
	_assets = AssetLoader.new()
	_assets.name = "ShellAssetLoader"
	add_child(_assets)

	GARDEN.reserve_views(shell)
	_setup_environment()
	_build_islands(root)
	# The garden districts have continuous paths baked into the terrain.
	# 自然岛的林间步道由 NatureWilds 烘焙，不再铺 11m 宽的柏油主路。
	_street_paths = shell.get("paths", []).filter(func(p): return not has_custom_terrain(p.islandId))
	_collect_path_segments()
	# 先保留原路段供路灯定位。三座小岛的路面和门前铺装一起生成。
	var walks := _street_paths.filter(func(p): return p.pathId in ISLE_WALKS.ROUTES)
	_street_paths = _street_paths.filter(func(p): return p.pathId not in ISLE_WALKS.ROUTES)
	_draw_paths(root)
	for path in walks:
		ISLE_WALKS.new().build(root, path, _island(path.islandId), _blockers, _path_segments)
	_build_hub_roundabout(root)
	_build_bridges(root)
	_build_facilities(root)
	_build_npcs(root)
	_build_portals(root)
	_build_exploration_points(root)
	_build_dressing(root)
	_build_decor(root)
	_build_sky(root)
	var life := preload("res://scripts/world_shell/RiverLife.gd").new()
	life.name = "RiverLife"
	root.add_child(life)
	_limit_details(root)
	preload("res://scripts/world_shell/Meadow.gd").new().build(root,shell,_island_roots)
	_print_summary()

func _setup_environment() -> void:
	# 云层使用方向采样，环境光独立于天空。
	var environment := Environment.new()
	environment.background_mode = Environment.BG_SKY
	environment.sky = Sky.new()
	var sky_material := ShaderMaterial.new()
	sky_material.shader = preload("res://shaders/garden_sky.gdshader")
	environment.sky.sky_material = sky_material
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.reflected_light_source = Environment.REFLECTION_SOURCE_DISABLED
	environment.tonemap_mode = Environment.TONE_MAPPER_ACES
	environment.tonemap_exposure = 0.68
	environment.fog_enabled = true
	environment.fog_light_energy = 0.92
	environment.fog_sky_affect = 0.0
	environment.fog_aerial_perspective = 0.4
	environment.glow_enabled = false
	environment.ssao_enabled = false
	environment.ssil_enabled = false
	var world_environment := WorldEnvironment.new()
	world_environment.name = "ShellEnvironment"
	world_environment.environment = environment
	add_child(world_environment)

	var sun := DirectionalLight3D.new()
	sun.name = "ShellSun"
	sun.shadow_enabled = true
	set_shadow_range(sun, false)
	# Reduce grazing-angle self-shadow stripes on the pale gate and columns.
	sun.shadow_normal_bias = 1.85
	sun.shadow_bias = 0.16
	sun.shadow_blur = 1.0
	add_child(sun)

	var fill := DirectionalLight3D.new()
	fill.name = "ShellFill"
	fill.shadow_enabled = false
	add_child(fill)
	clock = CLOCK.new()
	clock.name = "WorldClock"
	add_child(clock)
	clock.setup(environment, sun, fill)

static func set_shadow_range(sun: DirectionalLight3D, economy: bool) -> void:
	# The walking camera is ~14 m behind the player. Keep the path and nearby
	# canopy in the first cascade, or a single close map on low-power devices.
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL if economy else DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
	sun.directional_shadow_max_distance = CLOCK.ECONOMY_SHADOW_DISTANCE if economy else CLOCK.SHADOW_DISTANCE
	sun.directional_shadow_split_1 = 0.32
	sun.directional_shadow_blend_splits = not economy

func _build_islands(root: Node3D) -> void:
	var script: GDScript = load(TERRAIN_SCRIPT)
	if script == null:
		push_error("[WorldShell] 缺少地形模块 %s" % TERRAIN_SCRIPT)
		return
	for island_value in shell.get("islands", []):
		if typeof(island_value) != TYPE_DICTIONARY:
			continue
		var island: Dictionary = island_value
		var result: Variant = script.call("build_island", root, island, shell)
		if result is Dictionary and (result as Dictionary).has("root"):
			_island_roots[str(island.get("islandId", ""))] = result
		else:
			push_error("[WorldShell] 岛屿装配失败: %s" % str(island.get("islandId", "")))

func _collect_path_segments() -> void:
	_path_segments.clear()
	for path_value in _street_paths:
		if typeof(path_value) != TYPE_DICTIONARY:
			continue
		var path: Dictionary = path_value
		var island := _island(str(path.get("islandId", "")))
		var top_y := float(island.get("topY", 0.0))
		var points: Array = path.get("points", [])
		var width := float(path.get("width", 3.0))
		for index in points.size() - 1:
			var a := _vec2(points[index])
			var b := _vec2(points[index + 1])
			_path_segments.append({
				"a": a, "b": b, "width": width,
				"kind": str(path.get("kind", "secondary")),
				"islandId": str(path.get("islandId", "")),
				"y": top_y,
			})
	# 设施入口 → 最近主干路径的支路，保证“道路与入口相连”。
	for facility_value in shell.get("facilities", []):
		if typeof(facility_value) != TYPE_DICTIONARY:
			continue
		var facility: Dictionary = facility_value
		if has_custom_terrain(facility.islandId):
			continue
		var approach := _vec2(facility.get("approach", facility.get("mapPosition", [0, 0])))
		var island_id := str(facility.get("islandId", ""))
		var best := {}
		var best_distance := 9999.0
		for segment_value in _path_segments:
			var segment: Dictionary = segment_value
			if str(segment.get("islandId", "")) != island_id:
				continue
			var d := _distance_point_segment(approach, segment["a"], segment["b"])
			if d < best_distance:
				best_distance = d
				best = segment
		if best.is_empty():
			continue
		var target := _closest_on_segment(approach, best["a"], best["b"])
		if approach.distance_to(target) <= 1.4:
			continue
		var mid := (approach + target) * 0.5
		var perpendicular := Vector2(-(target.y - approach.y), target.x - approach.x)
		if perpendicular.length() > 0.01:
			perpendicular = perpendicular.normalized() * 1.2
		var branch_a := approach
		var branch_b := mid + perpendicular
		var branch_c := target
		var y := float(best.get("y", 0.0))
		for pair in [[branch_a, branch_b], [branch_b, branch_c]]:
			_path_segments.append({
				"a": pair[0], "b": pair[1], "width": 5.6,
				"kind": "branch", "islandId": island_id, "y": y,
			})
		_facility_branch_count += 1

func _draw_paths(root: Node3D) -> void:
	# 第一遍：人行道。按整条折线铺连续带，转角不再用两只盒子硬拼。
	for path_value in _street_paths:
		if typeof(path_value) != TYPE_DICTIONARY:
			continue
		var path: Dictionary = path_value
		var kind := str(path.get("kind", "secondary"))
		if kind != "main" and kind != "secondary":
			continue
		var points := _path_points(path)
		if points.size() < 2:
			continue
		var island := _island(str(path.get("islandId", "")))
		var top_y := float(island.get("topY", 0.0))
		var width := float(path.get("width", 3.0))
		var walk := 2.0 if kind == "main" else 1.2
		var border := _path_color(path).darkened(.13)
		var sidewalk := Geo.path_ribbon(root, points, width + walk, border, top_y + 0.004, "ShellSidewalk")
		if sidewalk != null:
			sidewalk.material_override = SURFACE.paving_material(border)
			sidewalk.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	# 第二遍：设施入口支路。先铺，主路会盖住它与路面的接缝。
	for segment_value in _path_segments:
		var segment: Dictionary = segment_value
		if str(segment.get("kind", "")) != "branch":
			continue
		if segment.islandId in ISLE_WALKS.ROUTES.values():
			continue
		var branch_color := _path_color_for_island(str(segment.get("islandId", "")), "branch")
		var branch := Geo.path_segment(root, segment["a"], segment["b"], float(segment.get("width", 5.0)), branch_color, float(segment.get("y", 0.0)) + 0.020, "ShellBranch")
		if branch != null:
			branch.material_override = SURFACE.paving_material(branch_color)
			branch.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			_sink_road(branch)
	# 第三遍：路面本体 + 标线。
	for path_value in _street_paths:
		if typeof(path_value) != TYPE_DICTIONARY:
			continue
		var path: Dictionary = path_value
		var kind := str(path.get("kind", "secondary"))
		if kind != "main" and kind != "secondary":
			continue
		var points := _path_points(path)
		if points.size() < 2:
			continue
		var island := _island(str(path.get("islandId", "")))
		var top_y := float(island.get("topY", 0.0))
		var width := float(path.get("width", 3.0))
		var path_color := _path_color(path)
		var rim_color := _path_rim_color(path)
		var rim := Geo.path_ribbon(root, points, width + 0.5, rim_color, top_y + 0.008, "ShellPathRim")
		if rim != null:
			rim.material_override = SURFACE.paving_material(rim_color)
			rim.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		var paving := Geo.path_ribbon(root, points, width, path_color, top_y + 0.024, "ShellPath")
		if paving != null:
			paving.material_override = _path_material(path, path_color)
			paving.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		if _path_is_asphalt(path):
			var straight := true
			for index in range(1, points.size() - 1):
				var incoming := points[index] - points[index - 1]
				var outgoing := points[index + 1] - points[index]
				if incoming.length() > 0.01 and outgoing.length() > 0.01:
					if rad_to_deg(acos(clampf(incoming.normalized().dot(outgoing.normalized()), -1.0, 1.0))) > 6.0:
						straight = false
			for index in points.size() - 1:
				_draw_lane_markings(root, points[index], points[index + 1], width, top_y + 0.042, str(path.get("pathId", "")), straight)
	# 端头封口：开放路径的起点/终点用圆盘，避免直角切口。
	for path_value in _street_paths:
		if typeof(path_value) != TYPE_DICTIONARY:
			continue
		var path: Dictionary = path_value
		var kind := str(path.get("kind", "secondary"))
		if kind != "main" and kind != "secondary":
			continue
		var points := _path_points(path)
		if points.size() < 2 or _path_is_closed(points):
			continue
		var island := _island(str(path.get("islandId", "")))
		var top_y := float(island.get("topY", 0.0))
		var width := float(path.get("width", 3.0))
		var walk := 2.0 if kind == "main" else 1.2
		var path_color := _path_color(path)
		for point in [points[0], points[points.size() - 1]]:
			var cap := Geo.cylinder(root, width * 0.5, width * 0.5, 0.05, Vector3(point.x, top_y + 0.045, point.y), path_color, "ShellPathCap", 20, false)
			if cap != null:
				cap.material_override = _path_material(path, path_color)
				cap.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			var border := path_color.darkened(.13)
			var walk_cap := Geo.cylinder(root, (width + walk) * 0.5, (width + walk) * 0.5, 0.04, Vector3(point.x, top_y + 0.010, point.y), border, "ShellWalkCap", 20, false)
			if walk_cap != null:
				walk_cap.material_override = SURFACE.paving_material(border)
				walk_cap.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	# 路口盖缝：只在转角/交汇处放同材质圆盘，把白线、黄线和路面接缝压住。
	_draw_junctions(root)
	# 环岛内部不放路灯，避免灯柱站在环岛中央。
	var hub_center := Vector2.ZERO
	var has_hub := false
	for island_value in shell.get("islands", []):
		if typeof(island_value) == TYPE_DICTIONARY and str(island_value.get("kind", "")) == "hub":
			var center_array: Array = island_value.get("center", [0, 0, 0])
			hub_center = Vector2(float(center_array[0]), float(center_array[2]))
			has_hub = true
			break
	# 路灯：主干道双侧每 ~20m，次干道单侧每 ~30m，避开桥头与环岛。
	for segment_value in _path_segments:
		var segment: Dictionary = segment_value
		var kind := str(segment.get("kind", ""))
		if kind != "main" and kind != "secondary":
			continue
		var a: Vector2 = segment["a"]
		var b: Vector2 = segment["b"]
		var length := a.distance_to(b)
		if length < 6.0:
			continue
		var width := float(segment.get("width", 3.0))
		var spacing := 20.0 if kind == "main" else 30.0
		var count := int(floor(length / spacing))
		var dir := (b - a).normalized()
		var cross := Vector2(-dir.y, dir.x)
		for index in count:
			var t := (float(index) + 0.5) / float(maxi(count, 1))
			var point := a.lerp(b, t)
			if has_hub and point.distance_to(hub_center) < 18.0:
				continue
			var side_list := [-1.0, 1.0] if kind == "main" else [-1.0]
			for side in side_list:
				var offset := cross * float(side) * (width * 0.5 + (2.0 if kind == "main" else 1.2) + 0.45)
				_build_lantern(root, Vector3(point.x + offset.x, float(segment.get("y", 0.0)), point.y + offset.y))
				_lantern_count += 1
	# 设施门前铺装：从建筑立面铺到路缘，不再以 approach 为中心铺 7.2m 方垫。
	_draw_facility_aprons(root)


func _path_points(path: Dictionary) -> PackedVector2Array:
	var points := PackedVector2Array()
	for point_value in path.get("points", []):
		points.append(_vec2(point_value))
	return points


func _path_is_closed(points: PackedVector2Array) -> bool:
	return points.size() > 2 and points[0].distance_to(points[points.size() - 1]) < 0.01


func _path_is_asphalt(path: Dictionary) -> bool:
	# Footpaths on the satellite islands keep their original width and route.
	return path.get("kind") == "main" and path.get("surface") == "asphalt"


func _path_color_for_island(island_id: String, kind: String) -> Color:
	var island := _island(island_id)
	var palette: Dictionary = island.get("palette", {})
	var color := _color(palette.get("path", "#C9B58E"), Color("#C9B58E"))
	if kind == "branch":
		return color.lerp(Color("#C7B28B"), 0.35)
	return color


func _path_color(path: Dictionary) -> Color:
	if _path_is_asphalt(path):
		return Color("#40454A")
	return _path_color_for_island(str(path.get("islandId", "")), str(path.get("kind", "secondary")))


func _path_rim_color(path: Dictionary) -> Color:
	if _path_is_asphalt(path):
		return Color("#8E8A80")
	return _path_color(path).darkened(0.30)


func _path_material(path: Dictionary, color: Color) -> Material:
	if _path_is_asphalt(path):
		return SURFACE.asphalt_material()
	return SURFACE.paving_material(color)


func _near_other_path(point: Vector2, path_id: String, threshold: float) -> bool:
	for path_value in _street_paths:
		if typeof(path_value) != TYPE_DICTIONARY:
			continue
		var path: Dictionary = path_value
		if str(path.get("pathId", "")) == path_id:
			continue
		var points := _path_points(path)
		for index in points.size() - 1:
			if _distance_point_segment(point, points[index], points[index + 1]) < threshold:
				return true
	return false


func _draw_junctions(root: Node3D) -> void:
	var seen := {}
	for path_value in _street_paths:
		if typeof(path_value) != TYPE_DICTIONARY:
			continue
		var path: Dictionary = path_value
		var kind := str(path.get("kind", "secondary"))
		if kind != "main" and kind != "secondary":
			continue
		var points := _path_points(path)
		if points.size() < 2:
			continue
		var closed := _path_is_closed(points)
		var island := _island(str(path.get("islandId", "")))
		var top_y := float(island.get("topY", 0.0))
		for index in points.size():
			var point := points[index]
			var prev_index := (index - 1 + points.size()) % points.size() if closed else maxi(index - 1, 0)
			var next_index := (index + 1) % points.size() if closed else mini(index + 1, points.size() - 1)
			var incoming := point - points[prev_index]
			var outgoing := points[next_index] - point
			var turn := 0.0
			if incoming.length() > 0.01 and outgoing.length() > 0.01:
				turn = rad_to_deg(acos(clampf(incoming.normalized().dot(outgoing.normalized()), -1.0, 1.0)))
			var shared := _near_other_path(point, str(path.get("pathId", "")), 2.2)
			if turn < 28.0:
				continue
			var key := "%d_%d" % [int(round(point.x * 2.0)), int(round(point.y * 2.0))]
			if seen.has(key):
				continue
			seen[key] = true
			var min_width := float(path.get("width", 3.0))
			var asphalt := _path_is_asphalt(path)
			for other_value in _street_paths:
				if typeof(other_value) != TYPE_DICTIONARY:
					continue
				var other: Dictionary = other_value
				if str(other.get("pathId", "")) == str(path.get("pathId", "")):
					continue
				if str(other.get("islandId", "")) != str(path.get("islandId", "")):
					continue
				if _near_other_path(point, str(other.get("pathId", "")), 2.6):
					min_width = minf(min_width, float(other.get("width", 3.0)))
					asphalt = asphalt or _path_is_asphalt(other)
			var radius := min_width * 0.5 + 0.9
			if turn >= 28.0:
				radius = float(path.get("width", 3.0)) * 0.5 + 0.9
			var color := Color("#40454A") if asphalt else _path_color(path)
			var disc := Geo.cylinder(root, radius, radius, 0.05, Vector3(point.x, top_y + 0.060, point.y), color, "ShellJunction", 24, false)
			if disc != null:
				disc.material_override = SURFACE.asphalt_material() if asphalt else SURFACE.paving_material(color)
				disc.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			if radius > 5.0:
				var inlay_color := Color("#4E5254") if asphalt else color.darkened(0.10)
				var inlay := Geo.cylinder(root, radius * 0.42, radius * 0.42, 0.02, Vector3(point.x, top_y + 0.066, point.y), inlay_color, "ShellJunctionInlay", 28, false)
				if inlay != null:
					inlay.material_override = SURFACE.paving_material(inlay_color)
					inlay.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF


func _draw_facility_aprons(root: Node3D) -> void:
	var open_kinds := ["plaza", "world-gate", "quest-board", "world-map", "knowledge-tree", "amphitheater", "airship"]
	for facility_value in shell.get("facilities", []):
		if typeof(facility_value) != TYPE_DICTIONARY:
			continue
		var facility: Dictionary = facility_value
		var kind := str(facility.get("visual", {}).get("kind", ""))
		if open_kinds.has(kind) or has_custom_terrain(facility.islandId):
			continue
		var pos := _vec2(facility.get("position", facility.get("mapPosition", [0, 0])))
		var approach := _vec2(facility.get("approach", [0, 0]))
		var direction := approach - pos
		if direction.length() < 0.1:
			continue
		direction = direction.normalized()
		var radius := maxf(3.2, float(facility.get("visual", {}).get("blockRadius", 5.0)) * 0.82)
		var curb_distance := pos.distance_to(approach)
		if curb_distance < radius + 0.9:
			continue
		var facade_distance := minf(radius, curb_distance - 1.2)
		var apron_length := clampf(curb_distance - facade_distance, 0.8, 3.8)
		var apron_width := clampf(radius * 0.95, 3.0, 6.4)
		var center := pos + direction * (facade_distance + apron_length * 0.5)
		var yaw := atan2(direction.x, direction.y)
		var island := _island(str(facility.get("islandId", "")))
		var y := float(island.get("topY", 0.0)) + 0.02
		var accent := _color(facility.get("visual", {}).get("accent", "#C67F2D"), Palette.gold())
		var apron := Geo.box(root, Vector3(apron_width, 0.07, apron_length), Vector3(center.x, y, center.y), Palette.stone_dark(), "FacilityApron_%s" % str(facility.get("facilityId", "")), false, yaw)
		if apron != null:
			apron.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			apron.material_override = SURFACE.paving_material(Palette.stone_dark())
		var trim_center := pos + direction * (facade_distance + apron_length - 0.18)
		Geo.box(root, Vector3(minf(apron_width, 5.6), 0.10, 0.22), Vector3(trim_center.x, y + 0.03, trim_center.y), accent, "FacilityApronTrim", false, yaw)


func _sink_road(mi: MeshInstance3D, source_height: float = 0.06, target_height: float = 1.4) -> void:
	# 路面是 6cm 薄盒子，地形有起伏时会悬空露边；往下拉成 1.4m 的裙边埋进地形。
	if mi == null:
		return
	var factor := target_height / source_height
	mi.scale.y = factor
	mi.position.y -= source_height * (factor - 1.0) * 0.5
func _draw_lane_markings(root: Node3D, a: Vector2, b: Vector2, width: float, y: float, path_id: String, draw_center: bool) -> void:
	var length := a.distance_to(b)
	if length < 8.0:
		return
	var dir := (b - a).normalized()
	# 标线在路口前 2.2m 停止，给转角圆盘留出干净的接缝。
	var pad := maxf(2.6, width * 0.5 + 1.8)
	var start_pad := pad
	var end_pad := pad
	if draw_center:
		var offset := start_pad
		while offset + 4.6 < length - end_pad:
			var dash_mid := a + dir * (offset + 2.3)
			if not _near_junction(dash_mid, width, path_id):
				Geo.path_segment(root, a + dir * offset, a + dir * (offset + 4.6), 0.18, Color("#E3C768"), y, "ShellLaneDash")
			offset += 9.0
	var cross := Vector2(-dir.y, dir.x)
	var edge_pad := pad + 3.0
	var line_a := a + dir * edge_pad
	var line_b := b - dir * edge_pad
	for side in [-1.0, 1.0]:
		var edge_offset := cross * float(side) * (width * 0.5 - 0.42)
		Geo.path_segment(root, line_a + edge_offset, line_b + edge_offset, 0.16, Color("#DCD8CC"), y, "ShellLaneEdge")

func _near_junction(p: Vector2, width: float, path_id: String) -> bool:
	var reach := width * 0.5 + 1.2
	for path_value in _street_paths:
		if typeof(path_value) != TYPE_DICTIONARY:
			continue
		var path: Dictionary = path_value
		var points := _path_points(path)
		if points.size() < 2:
			continue
		var closed := _path_is_closed(points)
		for index in points.size():
			if p.distance_to(points[index]) > reach:
				continue
			var prev_index := (index - 1 + points.size()) % points.size() if closed else maxi(index - 1, 0)
			var next_index := (index + 1) % points.size() if closed else mini(index + 1, points.size() - 1)
			var incoming := points[index] - points[prev_index]
			var outgoing := points[next_index] - points[index]
			var turn := 0.0
			if incoming.length() > 0.01 and outgoing.length() > 0.01:
				turn = rad_to_deg(acos(clampf(incoming.normalized().dot(outgoing.normalized()), -1.0, 1.0)))
			if turn >= 28.0 or _near_other_path(points[index], str(path.get("pathId", "")), 2.2):
				return true
	for other_value in _street_paths:
		if typeof(other_value) != TYPE_DICTIONARY:
			continue
		var other: Dictionary = other_value
		if str(other.get("pathId", "")) == path_id:
			continue
		var other_points := _path_points(other)
		for index in other_points.size() - 1:
			if _distance_point_segment(p, other_points[index], other_points[index + 1]) < float(other.get("width", 3.0)) * 0.5 + 0.6:
				return true
	return false


func _build_lantern(root: Node3D, pos: Vector3) -> void:
	preload("res://scripts/world_shell/RiverLanterns.gd").mount(root, pos + Vector3.UP * 2.65, 1.6)
	Geo.cylinder(root, 0.09, 0.13, 2.6, pos + Vector3(0, 1.3, 0), Palette.wood_dark(), "ShellLanternPost", 6, false)
	if _font != null:
		Geo.box_emissive(root, Vector3(0.34, 0.42, 0.34), pos + Vector3(0, 2.65, 0), Palette.gold_light(), Palette.gold_light() * 0.9, "ShellLanternGlow")
	Geo.box(root, Vector3(0.46, 0.10, 0.46), pos + Vector3(0, 2.9, 0), Palette.wood_dark(), "ShellLanternCap", false)
	Geo.box(root, Vector3(0.28, 0.08, 0.28), pos + Vector3(0, 2.42, 0), Palette.wood_dark(), "ShellLanternBase", false)

## 中央枢纽环岛：柏油环路 + 白色边线，并在主路与环岛交汇处放斑马线和红绿灯。
func _build_hub_roundabout(root: Node3D) -> void:
	var hub: Dictionary = {}
	for island_value in shell.get("islands", []):
		if typeof(island_value) == TYPE_DICTIONARY and str(island_value.get("kind", "")) == "hub":
			hub = island_value
			break
	if hub.is_empty() or GARDEN.GARDENS.has(hub.islandId):
		return
	var center_array: Array = hub.get("center", [0, 0, 0])
	var center := Vector2(float(center_array[0]), float(center_array[2]))
	var top_y := float(hub.get("topY", 0.0))
	_annulus(root, center, 10.6, 14.4, top_y + 0.045, SURFACE.asphalt_material(), "HubRingRoad")
	_annulus(root, center, 10.46, 10.62, top_y + 0.054, Palette.material(Palette.ivory_light()), "HubRingEdgeInner")
	_annulus(root, center, 14.38, 14.54, top_y + 0.054, Palette.material(Palette.ivory_light()), "HubRingEdgeOuter")
	# 主路与环岛外侧的交点 = 真正的路口，斑马线与红绿灯只放这里。
	var hub_id := str(hub.get("islandId", ""))
	var radius := 16.8
	for segment_value in _path_segments:
		var segment: Dictionary = segment_value
		if str(segment.get("kind", "")) != "main" or str(segment.get("islandId", "")) != hub_id:
			continue
		var a: Vector2 = segment["a"]
		var b: Vector2 = segment["b"]
		var width := float(segment.get("width", 5.0))
		var d := b - a
		if d.length() < 0.1:
			continue
		var f := a - center
		var qa := d.dot(d)
		var qb := 2.0 * f.dot(d)
		var qc := f.dot(f) - radius * radius
		var disc := qb * qb - 4.0 * qa * qc
		if disc < 0.0:
			continue
		var t := (-qb - sqrt(disc)) / (2.0 * qa)
		if t < 0.0 or t > 1.0:
			t = (-qb + sqrt(disc)) / (2.0 * qa)
		if t < 0.0 or t > 1.0:
			continue
		var point := a + d * t
		var dir := d.normalized()
		_draw_crosswalk(root, point, dir, width, top_y + 0.152)
		var cross := Vector2(-dir.y, dir.x)
		_build_traffic_light(root, point + cross * (width * 0.5 + 1.5), top_y, dir)

func _annulus(root: Node3D, center: Vector2, inner: float, outer: float, y: float, material: Material, node_name: String, segments: int = 96) -> void:
	var surface := SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	for index in segments:
		var a0 := TAU * float(index) / float(segments)
		var a1 := TAU * float(index + 1) / float(segments)
		var i0 := Vector3(center.x + cos(a0) * inner, y, center.y + sin(a0) * inner)
		var i1 := Vector3(center.x + cos(a1) * inner, y, center.y + sin(a1) * inner)
		var o0 := Vector3(center.x + cos(a0) * outer, y, center.y + sin(a0) * outer)
		var o1 := Vector3(center.x + cos(a1) * outer, y, center.y + sin(a1) * outer)
		for vertex in [i0, i1, o1, i0, o1, o0]:
			surface.set_normal(Vector3.UP)
			surface.add_vertex(vertex)
	var mesh := surface.commit()
	var instance := MeshInstance3D.new()
	instance.name = node_name
	instance.mesh = mesh
	instance.material_override = material
	instance.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(instance)

func _draw_crosswalk(root: Node3D, origin: Vector2, dir: Vector2, path_width: float, y: float) -> void:
	var yaw := atan2(dir.x, dir.y)
	var basis := Basis(Vector3.UP, yaw).scaled_local(Vector3(path_width * 0.9, 1.0, 0.46))
	var transforms: Array = []
	for index in 5:
		var point := origin + dir * (float(index) * 0.96 - 1.92)
		transforms.append(Transform3D(basis, Vector3(point.x, y, point.y)))
	var box := BoxMesh.new()
	box.size = Vector3(1.0, 0.035, 1.0)
	var multi := MultiMesh.new()
	multi.transform_format = MultiMesh.TRANSFORM_3D
	multi.mesh = box
	multi.instance_count = transforms.size()
	for index in transforms.size():
		multi.set_instance_transform(index, transforms[index])
	var node := MultiMeshInstance3D.new()
	node.name = "HubCrosswalk"
	node.multimesh = multi
	node.material_override = Palette.material(Palette.ivory_light())
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(node)

func _build_traffic_light(root: Node3D, pos: Vector2, top_y: float, dir: Vector2) -> void:
	var base := Vector3(pos.x, top_y, pos.y)
	var yaw := atan2(dir.x, dir.y)
	Geo.cylinder(root, 0.26, 0.32, 0.22, base + Vector3(0.0, 0.11, 0.0), Palette.stone_dark(), "HubTrafficBase", 10, false)
	Geo.cylinder(root, 0.085, 0.105, 3.05, base + Vector3(0.0, 1.62, 0.0), Palette.ink(), "HubTrafficPole", 8, false)
	var head := base + Vector3(0.0, 3.08, 0.0)
	Geo.box(root, Vector3(0.36, 0.96, 0.28), head, Palette.ink(), "HubTrafficHead", false, yaw)
	var colors := [Color("#C9402C"), Color("#DFA23A"), Color("#4BA76C")]
	var front := Vector3(dir.x, 0.0, dir.y) * 0.17
	for index in 3:
		var lamp := Geo.sphere(root, 0.105, head + front + Vector3(0.0, 0.30 - float(index) * 0.30, 0.0), colors[index], "HubTrafficLamp", false)
		if lamp != null:
			lamp.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			if index == 2:
				lamp.material_override = Palette.material(colors[index], colors[index])

func _build_bridges(root: Node3D) -> void:
	var script: GDScript = load(BRIDGE_SCRIPT)
	if script == null:
		push_error("[WorldShell] 缺少桥梁模块 %s" % BRIDGE_SCRIPT)
		return
	for bridge_value in shell.get("bridges", []):
		if typeof(bridge_value) == TYPE_DICTIONARY:
			script.call("build", root, bridge_value)

func _build_facilities(root: Node3D) -> void:
	var factory: GDScript = load(FACILITY_FACTORY_SCRIPT)
	var interactable_script: GDScript = load(FACILITY_INTERACTABLE_SCRIPT)
	if factory == null or interactable_script == null:
		push_error("[WorldShell] 缺少设施模块 factory=%s interactable=%s" % [str(factory != null), str(interactable_script != null)])
		return
	for facility_value in shell.get("facilities", []):
		if typeof(facility_value) != TYPE_DICTIONARY:
			continue
		var facility: Dictionary = facility_value
		var fid := str(facility.get("facilityId", ""))
		var node: Node3D = interactable_script.new()
		node.name = "Facility_" + fid.replace(".", "_")
		node.call("setup", facility)
		node.position = WorldAdapter.vec3(facility.get("position", [0, 0, 0]))
		node.rotation.y = deg_to_rad(float(facility.get("yawDeg", 0.0)))
		root.add_child(node)
		_facility_nodes[fid] = node
		var kind := str(facility.visual.kind)
		if GARDEN.LANDMARKS.has(kind):
			GARDEN.build_landmark(node, kind, node.get("course_exhibit"))
		else:
			factory.call("build_visual", node, facility, _assets)
		_blockers.append({
			"position": node.position,
			"radius": float(facility.get("visual", {}).get("blockRadius", 5.0)) + 1.0,
			"facilityId": fid,
		})
		if has_custom_terrain(facility.islandId) or GARDEN.LANDMARKS.has(kind):
			continue
		# 设施入口引导牌 + 与设施类别色一致的地面标记。
		var approach := _vec2(facility.get("approach", [0, 0]))
		var island := _island(str(facility.get("islandId", "")))
		var y := float(island.get("topY", 0.0))
		var accent := _color(facility.get("visual", {}).get("accent", "#C67F2D"), Palette.gold())
		Geo.torus(self, 0.55, 0.68, Vector3(approach.x, y + 0.10, approach.y), accent, "FacilityApproachRing", 18)

func _build_npcs(root: Node3D) -> void:
	for npc_value in WorldAdapter.get_npcs():
		if typeof(npc_value) != TYPE_DICTIONARY:
			continue
		var npc: Dictionary = npc_value
		var node := NPCInteractable.new()
		node.name = "NPC_" + str(npc.get("npcId", "unknown")).replace(".", "_")
		node.setup(npc)
		var location: Dictionary = npc.get("location", {})
		node.position = WorldAdapter.vec3(location.get("position", npc.get("position", [0, 0, 0])))
		root.add_child(node)
		_blockers.append({"position": node.position, "radius": 1.3, "npcId": str(npc.get("npcId", ""))})

func _build_portals(root: Node3D) -> void:
	for portal_value in shell.get("portals", []):
		if typeof(portal_value) != TYPE_DICTIONARY:
			continue
		var portal: Dictionary = portal_value
		var portal_id := str(portal.get("portalId", ""))
		# 火山洞口由设施 34（cave-mouth）承载交互；这里不再叠一个同点传送门。
		if portal_id == "portal.volcano.cave":
			continue
		var spec_portal := WorldAdapter.get_portal(portal_id)
		if spec_portal.is_empty():
			spec_portal = {
				"portalId": portal_id,
				"name": str(portal.get("name", "传送门")),
				"from": {"scene": str(portal.get("islandFrom", "")), "position": portal.get("from", [0, 0, 0])},
				"to": {"scene": str(portal.get("islandTo", "")), "position": portal.get("to", [0, 0, 0])},
				"interactionText": str(portal.get("interactionText", "传送")),
			}
		var node := PortalInteractable.new()
		node.name = "Portal_" + portal_id.replace(".", "_")
		node.setup(spec_portal)
		node.position = WorldAdapter.vec3(portal.get("from", [0, 0, 0]))
		root.add_child(node)
		_build_portal_visual(root, node.position, str(portal.get("kind", "portal")), str(portal.get("name", "传送门")))
		_blockers.append({"position": node.position, "radius": 2.4, "portalId": portal_id})

func _build_portal_visual(root: Node3D, pos: Vector3, kind: String, label: String) -> void:
	match kind:
		"lift":
			# Keep the landing clear for the camera. The controls stand beside the deck.
			Geo.cylinder(root, 2.24, 2.4, .14, pos + Vector3.UP*.01, Color("#465b66"), "LiftPlatform", 32, false)
			Geo.cylinder(root, 1.96, 1.96, .07, pos + Vector3.UP*.064, Color("#996340"), "Turntable", 32, false)
			Geo.torus(root, 2.02, 2.09, pos + Vector3.UP*.09, Color("#ebbc64"), "BrassInlay", 32).rotation.x = 0.0
			var stop := pos + Vector3(2.25, 0, -.25)
			Geo.cylinder(root, .16,.23,1.29,stop+Vector3.UP*.65,Color("#244858"),"SignalPost",12,false)
			Geo.box(root, Vector3(.55,.54,.35), stop + Vector3.UP*1.26, Color("#b24f37"), "CallBox", false)
			Geo.cylinder(root,.105,.105,.28,stop+Vector3.UP*1.68,Color("#ffce69"),"Bell",12,false)
		"hidden":
			Geo.cylinder(root, 2.0, 2.3, 0.4, pos + Vector3(0, 0.2, 0), Palette.stone_dark(), "HiddenBase", 10, true)
			Geo.torus(root, 1.2, 1.38, pos + Vector3(0, 2.4, 0), Color("#9A86E8"), "HiddenRing", 24)
			for index in 5:
				var angle := TAU * float(index) / 5.0
				var offset := Vector3(sin(angle), 0, cos(angle)) * 2.2
				Geo.cylinder(root, 0.12, 0.28, 1.6, pos + offset + Vector3(0, 0.9, 0), Color("#7C6BD6"), "CrystalShard", 5, false)
		_:
			Geo.cylinder(root, 1.6, 1.9, 0.25, pos + Vector3(0, 0.12, 0), Palette.stone(), "PortalBase", 10, false)

func _build_exploration_points(root: Node3D) -> void:
	var lore_script: GDScript = load(LORE_POINT_SCRIPT)
	var dressing: GDScript = load(DRESSING_SCRIPT)
	if lore_script == null or dressing == null:
		push_error("[WorldShell] 缺少探索点模块")
		return
	for point_value in shell.get("explorationPoints", []):
		if typeof(point_value) != TYPE_DICTIONARY:
			continue
		var point: Dictionary = point_value
		var node: Node3D = lore_script.new()
		node.name = "Lore_" + str(point.get("pointId", "unknown")).replace(".", "_")
		node.call("setup_shell", point)
		node.position = WorldAdapter.vec3(point.get("position", [0, 0, 0]))
		root.add_child(node)
		dressing.call("build_exploration_prop", root, point)
		_blockers.append({"position": node.position, "radius": 1.6, "kind": "exploration"})
		_lore_count += 1

func _build_dressing(root: Node3D) -> void:
	var script: GDScript = load(DRESSING_SCRIPT)
	if script == null:
		return
	for island_value in shell.get("islands", []):
		if typeof(island_value) == TYPE_DICTIONARY and not has_custom_terrain(island_value.islandId):
			script.call("dress_island", root, island_value, _blockers, _path_segments, shell, _assets)

func _build_decor(root: Node3D) -> void:
	var script: GDScript = load(DECOR_SCRIPT)
	if script == null:
		push_error("[WorldShell] 缺少植被模块 %s" % DECOR_SCRIPT)
		return
	for island_value in shell.get("islands", []):
		if typeof(island_value) != TYPE_DICTIONARY:
			continue
		if not has_custom_terrain(island_value.islandId):
			script.call("dress_island", root, island_value, _blockers, _path_segments, shell, _assets)
	# 自然岛：两林层、溪岸、草坡与花丛由专用模块播种，避免自动排房填满林间空地。
	for island_value in shell.get("islands", []):
		if typeof(island_value) == TYPE_DICTIONARY and str(island_value.get("islandId", "")) == "island.nature":
			NATURE.dress(root, island_value, _blockers, _assets, shell)

func _build_sky(root: Node3D) -> void:
	var script: GDScript = load(DECOR_SCRIPT)
	if script == null:
		return
	script.call("build_sky", root, shell)

# Keep the overview readable and avoid submitting thousands of tiny props at a distance.
func _limit_details(root: Node3D) -> void:
	for item in root.find_children("*", "GeometryInstance3D", true, false):
		var geometry := item as GeometryInstance3D
		if geometry.visibility_range_end > 0.0 or geometry.visibility_range_begin > 100.0 or geometry is GPUParticles3D:
			continue
		if geometry is Label3D:
			geometry.visibility_range_end = 36.0
			continue
		if str(geometry.name).begins_with("NatureTrees"):
			# 自然岛林冠靠整片树影读轮廓，俯视验收时也要可见。
			geometry.visibility_range_end = 0.0
			continue
		if not (geometry is MeshInstance3D or geometry is MultiMeshInstance3D):
			continue
		var size := (geometry.global_transform.basis * geometry.get_aabb().size).length()
		if size < 1.75:
			geometry.visibility_range_end = 41.0
		elif size < 5.2:
			geometry.visibility_range_end = 69.0
		elif geometry is MultiMeshInstance3D:
			geometry.visibility_range_end = 120.0 + size*.5

func _print_summary() -> void:
	var facility_count := 0
	for value in shell.get("facilities", []):
		if typeof(value) == TYPE_DICTIONARY:
			facility_count += 1
	print("[WorldShell] built shell=%s islands=%d facilities=%d npc=%d ambient=%d lore=%d portals=%d paths=%d branches=%d lanterns=%d blocks=%d" % [
		str(shell.get("shellId", "")),
		shell.get("islands", []).size(),
		facility_count,
		22,
		shell.get("ambientNpcs", []).size(),
		_lore_count,
		shell.get("portals", []).size(),
		shell.get("paths", []).size(),
		_facility_branch_count,
		_lantern_count,
		_blockers.size(),
	])

# —— 小工具 ——

func _island(island_id: String) -> Dictionary:
	for island_value in shell.get("islands", []):
		if typeof(island_value) == TYPE_DICTIONARY and str(island_value.get("islandId", "")) == island_id:
			return island_value
	return {}

func _facility(facility_id: String) -> Dictionary:
	for facility_value in shell.get("facilities", []):
		if typeof(facility_value) == TYPE_DICTIONARY and str(facility_value.get("facilityId", "")) == facility_id:
			return facility_value
	return {}

func _vec2(value: Variant) -> Vector2:
	if typeof(value) == TYPE_ARRAY and value.size() >= 2:
		return Vector2(float(value[0]), float(value[1]))
	return Vector2.ZERO

func _distance_point_segment(point: Vector2, a: Vector2, b: Vector2) -> float:
	return point.distance_to(_closest_on_segment(point, a, b))

func _closest_on_segment(point: Vector2, a: Vector2, b: Vector2) -> Vector2:
	var ab := b - a
	var length_sq := ab.length_squared()
	if length_sq <= 0.0001:
		return a
	var t := clampf((point - a).dot(ab) / length_sq, 0.0, 1.0)
	return a + ab * t

func _color(value: Variant, fallback: Color) -> Color:
	var text := str(value)
	if text.begins_with("#"):
		return Color(text)
	return fallback
