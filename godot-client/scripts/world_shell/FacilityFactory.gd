class_name ShellFacilityFactory
extends RefCounted
## FacilityFactory — 在已定位、已旋转的 facility_root 下搭建真实设施场景。
## 36 种 visual.kind 全部有实现；优先真实 GLB，缺失部分用低多边形程序化补建。
## 所有材质走 Palette 缓存；重复小道具用 MultiMesh，单设施 draw call 控制在 30 以内。

const SIDES: Array[float] = [-1.0, 1.0]
const BUILDING_STYLE := preload("res://scripts/world_shell/ShellBuildingStyle.gd")
const SURFACE := preload("res://scripts/world_shell/ShellSurfaceStyle.gd")

static var _font: Font = null
static var _glass_cache: Dictionary = {}
static var _water_material: ShaderMaterial = null
static var _water_loaded := false

static func build_visual(facility_root: Node3D, facility: Dictionary, assets: Node) -> Node3D:
	var root := Node3D.new()
	root.name = "FacilityVisual"
	facility_root.add_child(root)

	var visual: Dictionary = facility.get("visual", {})
	var kind := str(visual.get("kind", ""))
	var accent := _accent_color(visual, facility)
	var entrance := _entrance_dir(facility)
	var radius := maxf(3.2, float(visual.get("blockRadius", 5.0)) * 0.82)

	var open_kinds := ["plaza", "knowledge-tree", "airship", "world-gate", "quest-board", "world-map", "amphitheater", "nature-deck"]
	if not open_kinds.has(kind):
		var approach_distance := _approach_distance(facility)
		var courtyard_radius := clampf(minf(radius, 5.2), 2.8, 5.2)
		if approach_distance > 0.1:
			courtyard_radius = minf(courtyard_radius, maxf(2.2, approach_distance - 1.6))
		_courtyard(root, courtyard_radius, accent, entrance, approach_distance)

	match kind:
		"world-gate": _build_world_gate(root, entrance, accent)
		"plaza": _build_plaza(root, entrance, accent)
		"amphitheater": _build_amphitheater(root, entrance, accent)
		"quest-board": _build_quest_board(root, entrance, accent)
		"world-map": _build_world_map(root, entrance, accent)
		"gallery": _build_gallery(root, entrance, accent)
		"camp": _build_camp(root, entrance, accent, facility)
		"lab": _build_lab(root, entrance, accent, assets, visual, facility)
		"library": _build_library(root, entrance, accent, assets, visual, facility)
		"physics-bench": _build_physics(root, entrance, accent, assets)
		"chemistry-bench": _build_chemistry(root, entrance, accent, assets)
		"biology-bench": _build_biology(root, entrance, accent, assets)
		"workshop": _build_workshop(root, entrance, accent, assets, visual, facility)
		"assembly": _build_assembly(root, entrance, accent)
		"robot-track": _build_robot_track(root, entrance, accent)
		"hydrology": _build_hydrology(root, entrance, accent)
		"greenhouse": _build_greenhouse(root, entrance, accent, facility)
		"nature-deck": _build_nature_deck(root, entrance, accent, assets)
		"resource-node": _build_resource_node(root, entrance, accent, facility)
		"observatory": _build_observatory(root, entrance, accent)
		"weather-station": _build_weather_station(root, entrance, accent)
		"model-sandbox": _build_model_sandbox(root, entrance, accent)
		"ruins": _build_ruins(root, entrance, accent)
		"museum": _build_museum(root, entrance, accent, assets, visual, facility)
		"archive": _build_archive(root, entrance, accent, assets, visual, facility)
		"lookout": _build_lookout(root, entrance, accent)
		"shop": _build_shop(root, entrance, accent, facility)
		"harbor": _build_harbor(root, entrance, accent, facility)
		"warehouse": _build_warehouse(root, entrance, accent, facility)
		"maker-space": _build_maker_space(root, entrance, accent)
		"mine": _build_mine(root, entrance, accent)
		"volcano-station": _build_volcano_station(root, entrance, accent)
		"crystal-mine": _build_crystal_mine(root, entrance, accent)
		"cave-mouth": _build_cave_mouth(root, entrance, accent, facility)
		"knowledge-tree": _build_knowledge_tree(root, entrance, accent)
		"airship": _build_airship(root, entrance, accent, facility)
		_: _build_default(root, entrance, accent)
	# 程序化设施的平涂色块统一补细节；GLB 建筑已在 _asset 内单独处理。
	BUILDING_STYLE.style_procedural(root, str(facility.get("categoryId", "world")))
	return root

# ——————————————————————————————————————————————
# 通用构件
# ——————————————————————————————————————————————

static func _accent_color(visual: Dictionary, facility: Dictionary) -> Color:
	var raw := str(visual.get("accent", ""))
	if raw == "":
		raw = str(facility.get("accent", ""))
	return Color.from_string(raw, Palette.gold())

## approach 是世界坐标；facility_root 已按 yawDeg 旋转，所以要把入口方向转回局部。
static func _entrance_dir(facility: Dictionary) -> Vector2:
	var px := 0.0
	var pz := 0.0
	var pos_value: Variant = facility.get("position", [0, 0, 0])
	if typeof(pos_value) == TYPE_ARRAY and (pos_value as Array).size() >= 3:
		px = float(pos_value[0])
		pz = float(pos_value[2])
	var ax := px
	var az := pz + 6.0
	var approach_value: Variant = facility.get("approach", [])
	if typeof(approach_value) == TYPE_ARRAY and (approach_value as Array).size() >= 2:
		ax = float(approach_value[0])
		az = float(approach_value[1])
	var d := Vector2(ax - px, az - pz)
	if d.length() < 0.01:
		d = Vector2(0.0, 1.0)
	d = d.normalized().rotated(deg_to_rad(float(facility.get("yawDeg", 0.0))))
	if d.length() < 0.01:
		d = Vector2(0.0, 1.0)
	return d.normalized()

static func _yaw_of(entrance: Vector2) -> float:
	return atan2(entrance.x, entrance.y)

static func _xform(pos: Vector3, yaw: float = 0.0, scale_v: Vector3 = Vector3.ONE, tilt: Vector3 = Vector3.ZERO) -> Transform3D:
	var basis := Basis(Vector3.UP, yaw)
	if tilt != Vector3.ZERO:
		basis = Basis(Vector3.RIGHT, tilt.x) * Basis(Vector3.FORWARD, tilt.z) * basis
	return Transform3D(basis * Basis.from_scale(scale_v), pos)

static func _courtyard(root: Node3D, radius: float, accent: Color, entrance: Vector2, approach_distance: float = 99.0) -> void:
	var court := Geo.cylinder(root, radius, radius, 0.12, Vector3(0.0, 0.06, 0.0), Palette.stone_dark(), "Courtyard", 32, false)
	if court != null:
		court.material_override = SURFACE.paving_material(Palette.stone_dark())
	_ring(root, radius * 0.88, 0.09, Vector3(0.0, 0.125, 0.0), accent, Color(0, 0, 0, 0), "CourtyardAccent")
	_ring(root, radius * 1.01, 0.10, Vector3(0.0, 0.115, 0.0), Palette.stone_dark().darkened(0.22), Color(0, 0, 0, 0), "CourtyardRim")
	# 台阶不能越过入口点，更不能伸到路面上。
	var step_start := minf(radius * 0.94, approach_distance - 2.4)
	step_start = maxf(step_start, radius * 0.45)
	var step_count := 3
	while step_count > 1 and step_start + 0.72 * float(step_count - 1) + 0.5 > approach_distance:
		step_count -= 1
	if step_start + 0.4 <= approach_distance:
		_entrance_steps(root, entrance, step_start, minf(radius * 1.05, 4.6), Palette.ivory_light(), step_count)


static func _approach_distance(facility: Dictionary) -> float:
	var stored := float(facility.get("approachDistance", -1.0))
	if stored > 0.1:
		return stored
	var pos_value: Variant = facility.get("position", [0, 0, 0])
	var approach_value: Variant = facility.get("approach", [])
	if typeof(pos_value) != TYPE_ARRAY or typeof(approach_value) != TYPE_ARRAY:
		return -1.0
	var position: Array = pos_value
	var approach: Array = approach_value
	if position.size() < 3 or approach.size() < 2:
		return -1.0
	return Vector2(float(approach[0]) - float(position[0]), float(approach[1]) - float(position[2])).length()

static func _entrance_steps(root: Node3D, entrance: Vector2, start_dist: float, width: float, color: Color, count: int) -> void:
	var yaw := _yaw_of(entrance)
	var transforms: Array = []
	for i in count:
		var d := start_dist + float(i) * 0.72
		var pos := Vector3(entrance.x * d, 0.075 - float(i) * 0.015, entrance.y * d)
		transforms.append(_xform(pos, yaw))
	_multimesh_boxes(root, Vector3(width, 0.10, 0.80), transforms, color, "EntranceSteps")

static func _ring(root: Node3D, radius: float, thickness: float, pos: Vector3, color: Color, emission: Color = Color(0, 0, 0, 0), node_name: String = "Ring") -> MeshInstance3D:
	var mesh := TorusMesh.new()
	mesh.inner_radius = maxf(0.02, radius - thickness)
	mesh.outer_radius = radius + thickness
	mesh.rings = 28
	mesh.ring_segments = 6
	var mi := MeshInstance3D.new()
	mi.name = node_name
	mi.mesh = mesh
	mi.position = pos
	mi.material_override = Palette.material(color, emission)
	root.add_child(mi)
	return mi

static func _vertical_ring(root: Node3D, radius: float, thickness: float, pos: Vector3, color: Color, yaw: float = 0.0, node_name: String = "VerticalRing") -> MeshInstance3D:
	var mi := _ring(root, radius, thickness, pos, color, Color(0, 0, 0, 0), node_name)
	mi.rotation = Vector3(deg_to_rad(90.0), yaw, 0.0)
	return mi

static func _box(root: Node3D, size: Vector3, pos: Vector3, color: Color, node_name: String, collide: bool = false, yaw: float = 0.0) -> MeshInstance3D:
	var mi := Geo.box(root, size, pos, color, node_name, collide, yaw)
	if mi != null and maxf(size.x, maxf(size.y, size.z)) < 4.0:
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return mi

static func _box_rot(root: Node3D, size: Vector3, pos: Vector3, rotation_euler: Vector3, color: Color, node_name: String, collide: bool = false) -> MeshInstance3D:
	var mi := Geo.box_rot(root, size, pos, rotation_euler, color, node_name, collide)
	if mi != null and maxf(size.x, maxf(size.y, size.z)) < 4.0:
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return mi

static func _box_emissive(root: Node3D, size: Vector3, pos: Vector3, color: Color, emission: Color, node_name: String, yaw: float = 0.0) -> MeshInstance3D:
	var mi := Geo.box_emissive(root, size, pos, color, emission, node_name, yaw)
	if mi != null:
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return mi

static func _cyl(root: Node3D, top_radius: float, bottom_radius: float, height: float, pos: Vector3, color: Color, node_name: String, segments: int = 8, collide: bool = false) -> MeshInstance3D:
	var mi := Geo.cylinder(root, top_radius, bottom_radius, height, pos, color, node_name, segments, collide)
	if mi != null and height < 4.0 and maxf(top_radius, bottom_radius) < 1.5:
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return mi

static func _sphere(root: Node3D, radius: float, pos: Vector3, color: Color, node_name: String, collide: bool = false) -> MeshInstance3D:
	var mi := Geo.sphere(root, radius, pos, color, node_name, collide)
	if mi != null and radius < 1.2:
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return mi

static func _box_between(root: Node3D, a: Vector3, b: Vector3, thickness: float, color: Color, node_name: String, collide: bool = false) -> MeshInstance3D:
	var delta := b - a
	var length := delta.length()
	if length < 0.01:
		return null
	var mi := MeshInstance3D.new()
	mi.name = node_name
	var mesh := BoxMesh.new()
	mesh.size = Vector3(thickness, thickness, length)
	mi.mesh = mesh
	mi.transform = Transform3D(Basis.looking_at(delta.normalized(), Vector3.UP), (a + b) * 0.5)
	mi.material_override = Palette.material(color)
	if thickness < 0.5:
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(mi)
	if collide:
		Geo.add_box_collision(root, Vector3(thickness, thickness, length), (a + b) * 0.5, 0.0, node_name + "_Collision")
	return mi

static func _multimesh(root: Node3D, mesh: Mesh, transforms: Array, color: Color, node_name: String, emission: Color = Color(0, 0, 0, 0)) -> MultiMeshInstance3D:
	if transforms.is_empty():
		return null
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = mesh
	mm.instance_count = transforms.size()
	for i in transforms.size():
		mm.set_instance_transform(i, transforms[i])
	var mmi := MultiMeshInstance3D.new()
	mmi.name = node_name
	mmi.multimesh = mm
	mmi.material_override = Palette.material(color, emission)
	root.add_child(mmi)
	return mmi

static func _multimesh_boxes(root: Node3D, size: Vector3, transforms: Array, color: Color, node_name: String) -> MultiMeshInstance3D:
	var mesh := BoxMesh.new()
	mesh.size = size
	return _multimesh(root, mesh, transforms, color, node_name)

static func _glass_material(color: Color, alpha: float = 0.28) -> StandardMaterial3D:
	var key := "%s|%.2f" % [color.to_html(true), alpha]
	if _glass_cache.has(key):
		return _glass_cache[key]
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(color.r, color.g, color.b, alpha)
	mat.roughness = 0.16
	mat.metallic = 0.06
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	# 玻璃需要边缘菲涅尔和一点内部透光，否则在平面色块场景里会“消失”。
	mat.rim_enabled = true
	mat.rim = 0.35
	mat.rim_tint = 0.7
	mat.emission_enabled = true
	mat.emission = Color(color.r, color.g, color.b) * 0.5
	mat.emission_energy_multiplier = 0.25
	_glass_cache[key] = mat
	return mat

static func _get_font() -> Font:
	if _font == null:
		_font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
		if _font == null:
			_font = ThemeDB.fallback_font
	return _font

static func _label(root: Node3D, text: String, pos: Vector3, color: Color, font_size: int = 44, pixel_size: float = 0.01, yaw: float = 0.0, billboard: bool = false) -> Label3D:
	return Geo.label(root, text, pos, color, _get_font(), font_size, pixel_size, yaw, billboard)

static func _display_text(facility: Dictionary) -> String:
	var short_name := str(facility.get("shortName", ""))
	if short_name != "":
		return short_name
	return str(facility.get("name", "设施"))

static func _front_sign(root: Node3D, entrance: Vector2, dist: float, text: String, accent: Color) -> void:
	var yaw := _yaw_of(entrance)
	var pos := Vector3(entrance.x * dist, 0.0, entrance.y * dist) + Vector3(entrance.y,0,-entrance.x)*3.64
	_box(root, Vector3(0.16, 1.85, 0.16), pos + Vector3(0, 0.98, 0), Palette.wood_dark(), "SignPost", false, yaw)
	_box(root, Vector3(4.1, 0.95, 0.14), pos + Vector3(0, 2.25, 0), Palette.ivory_light(), "SignBoard", false, yaw)
	_box(root, Vector3(4.25, 0.10, 0.18), pos + Vector3(0, 2.76, 0), accent, "SignTrim", false, yaw)
	_label(root, text, pos + Vector3(entrance.x * 0.11, 2.28, entrance.y * 0.11), Palette.ink(), 34, 0.010, yaw, false)

static func _arch(root: Node3D, center: Vector3, width: float, height: float, depth: float, thickness: float, color: Color, collide: bool = true) -> void:
	for side in SIDES:
		var pos := center + Vector3(side * width * 0.5, height * 0.5, 0.0)
		_box(root, Vector3(thickness, height, depth), pos, color, "ArchPillar", collide)
	_box(root, Vector3(width + thickness, thickness * 1.15, depth * 0.9), center + Vector3(0, height + thickness * 0.55, 0), color, "ArchLintel", false)

static func _crystal_cluster(root: Node3D, center: Vector3, count: int, height: float, color: Color, node_name: String = "Crystals") -> void:
	var mesh := CylinderMesh.new()
	mesh.top_radius = 0.10
	mesh.bottom_radius = 0.34
	mesh.height = 1.0
	mesh.radial_segments = 5
	var transforms: Array = []
	for i in count:
		var angle := float(i) * 2.399
		var radius := 0.25 + float(i % 3) * 0.35
		var h := height * (0.55 + float((i * 7) % 10) * 0.05)
		var s := Vector3(0.8 + float(i % 2) * 0.35, h, 0.8 + float(i % 3) * 0.25)
		var pos := center + Vector3(cos(angle) * radius, h * 0.5, sin(angle) * radius)
		transforms.append(_xform(pos, angle, s, Vector3(0.10 * sin(angle), 0.0, 0.08 * cos(angle))))
	_multimesh(root, mesh, transforms, color, node_name)

static func _fence(root: Node3D, center: Vector3, length: float, height: float, want_collision: bool = false) -> void:
	var post_count := maxi(3, int(length / 1.6))
	var posts: Array = []
	var rails: Array = []
	for i in post_count + 1:
		var x := -length * 0.5 + float(i) * (length / float(post_count))
		posts.append(_xform(center + Vector3(x, height * 0.5, 0.0)))
		if i < post_count:
			rails.append(_xform(center + Vector3(x + length / float(post_count) * 0.5, height * 0.62, 0.0)))
	_multimesh_boxes(root, Vector3(0.12, height, 0.12), posts, Palette.wood_dark(), "FencePosts")
	_multimesh_boxes(root, Vector3(length / float(post_count), 0.10, 0.08), rails, Palette.wood(), "FenceRails")
	if want_collision:
		Geo.add_box_collision(root, Vector3(length, height, 0.18), center + Vector3(0, height * 0.5, 0), 0.0, "FenceCollision")

static func _asset(root: Node3D, assets: Node, asset_id: String, pos: Vector3, yaw: float, scale_factor: float, collide: bool, facility: Dictionary = {}) -> Node3D:
	if assets == null:
		return null
	var loader: Variant = assets
	if not loader.has_method("spawn"):
		return null
	# 固定世界使用 manifest 的 runtime.scale 修正道具尺寸（不影响其他世界默认路径）。
	var node: Node3D = loader.call("spawn", asset_id, root, pos, yaw, scale_factor, collide, true)
	# 建筑 GLB 的平涂材质在运行时增强：主题色调 + 颗粒法线 + 边缘光 + 石质基座。
	if node != null and asset_id.begins_with("arch.") and not facility.is_empty():
		var category := str(facility.get("categoryId", "world"))
		var accent := _accent_color(facility.get("visual", {}), facility)
		BUILDING_STYLE.style_glb(node, category, accent)
		node.set_meta("shell_building_styled", true)
		BUILDING_STYLE.dress_plinth(root, WorldAdapter.get_asset_size(asset_id) * node.scale.x, category)
	return node

# ——————————————————————————————————————————————
# 01 世界之门
# ——————————————————————————————————————————————

static func _build_world_gate(root: Node3D, e: Vector2, accent: Color) -> void:
	var yaw := _yaw_of(e)
	var right := Vector3(-e.y, 0.0, e.x)
	var center := Vector3(-e.x * 1.2, 0.0, -e.y * 1.2)
	for side in SIDES:
		var pillar := center + right * (side * 3.4)
		_box(root, Vector3(1.7, 8.2, 1.7), pillar + Vector3(0, 4.1, 0), Palette.stone(), "GatePillar", true, yaw)
		_box(root, Vector3(2.1, 0.45, 2.1), pillar + Vector3(0, 0.22, 0), Palette.stone_dark(), "GatePillarBase", false, yaw)
		_box(root, Vector3(2.0, 0.35, 2.0), pillar + Vector3(0, 8.35, 0), accent, "GateCap", false, yaw)
		_box(root, Vector3(0.55, 0.55, 0.55), pillar + Vector3(0, 5.7, 0), Palette.gold_light(), "GateOrb", false, yaw)
		_box(root, Vector3(0.26, 3.4, 0.26), pillar + Vector3(-side * 0.95, 4.5, 0), Palette.gold(), "GateTrim", false, yaw)
	_box(root, Vector3(8.4, 1.15, 1.9), center + Vector3(0, 8.95, 0), Palette.stone_dark(), "GateLintel", false, yaw)
	_box(root, Vector3(6.5, 0.55, 1.4), center + Vector3(0, 9.75, 0), accent, "GateCrown", false, yaw)
	_box(root, Vector3(2.4, 0.45, 1.1), center + Vector3(0, 10.3, 0), Palette.gold(), "GateKeystone", false, yaw)

	var portal := MeshInstance3D.new()
	portal.name = "GatePortalGlow"
	var quad := QuadMesh.new()
	quad.size = Vector2(5.6, 6.6)
	portal.mesh = quad
	portal.position = center + Vector3(0, 4.2, 0)
	portal.rotation.y = yaw
	var portal_mat := StandardMaterial3D.new()
	portal_mat.albedo_color = Color(0.32, 0.78, 0.72, 0.35)
	portal_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	portal_mat.emission_enabled = true
	portal_mat.emission = Color(0.22, 0.62, 0.58)
	portal_mat.emission_energy_multiplier = 0.85
	portal_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	portal.material_override = portal_mat
	root.add_child(portal)
	_vertical_ring(root, 3.0, 0.12, center + Vector3(0, 4.2, 0), Palette.gold_light(), yaw, "GatePortalRing")

	for side in SIDES:
		var obelisk := center + right * (side * 6.2) - Vector3(e.x * 1.4, 0, e.y * 1.4)
		_box(root, Vector3(0.9, 5.8, 0.9), obelisk + Vector3(0, 2.9, 0), Palette.stone_dark(), "GateObelisk", true, yaw)
		_box(root, Vector3(1.2, 0.35, 1.2), obelisk + Vector3(0, 0.18, 0), Palette.stone(), "GateObeliskBase", false, yaw)
		_box(root, Vector3(0.28, 1.6, 0.28), obelisk + Vector3(0, 4.4, 0), accent, "GateObeliskRune", false, yaw)
		_box_emissive(root, Vector3(0.35, 0.35, 0.35), obelisk + Vector3(0, 5.95, 0), Palette.gold_light(), accent, "GateObeliskLight")

	for i in 3:
		_box(root, Vector3(4.6 - float(i) * 0.6, 0.12, 0.9), center + Vector3(e.x * (3.4 + float(i) * 0.55), 0.08, e.y * (3.4 + float(i) * 0.55)), Palette.stone(), "GateStep", false, yaw)
	_ring(root, 5.2, 0.10, center + Vector3(0, 0.12, 0), accent, accent, "GateRing")

# ——————————————————————————————————————————————
# 02 中央广场
# ——————————————————————————————————————————————

static func _fountain_water_material() -> ShaderMaterial:
	if _water_loaded:
		return _water_material
	_water_loaded = true
	var shader: Shader = load("res://shaders/shell_water.gdshader")
	if shader != null:
		_water_material = ShaderMaterial.new()
		_water_material.shader = shader
	return _water_material

static func _build_plaza(root: Node3D, _e: Vector2, accent: Color) -> void:
	var plaza := Geo.cylinder(root, 8.6, 8.6, 0.16, Vector3(0, 0.08, 0), Palette.stone_dark(), "PlazaPaving", 40, false)
	if plaza != null:
		plaza.material_override = SURFACE.paving_material(Palette.stone_dark())
	var inlay := Geo.cylinder(root, 6.6, 6.6, 0.06, Vector3(0, 0.17, 0), Palette.stone_dark(), "PlazaInlay", 40, false)
	if inlay != null:
		inlay.material_override = SURFACE.paving_material(Palette.stone_dark())
	_ring(root, 8.15, 0.12, Vector3(0, 0.16, 0), accent, Color(0, 0, 0, 0), "PlazaOuterRing")
	_ring(root, 5.7, 0.09, Vector3(0, 0.21, 0), Palette.gold(), Color(0, 0, 0, 0), "PlazaInnerRing")

	_cyl(root, 2.5, 2.75, 0.65, Vector3(0, 0.45, 0), Palette.stone_dark(), "FountainBasin", 24, true)
	var fountain_water := _cyl(root, 2.25, 2.25, 0.10, Vector3(0, 0.80, 0), Palette.water_light(), "FountainWater", 24, false)
	var water_mat := _fountain_water_material()
	if fountain_water != null and water_mat != null:
		fountain_water.material_override = water_mat
	_cyl(root, 0.55, 0.95, 4.6, Vector3(0, 3.0, 0), Palette.ivory(), "PlazaObelisk", 8, true)
	_box(root, Vector3(1.3, 0.30, 1.3), Vector3(0, 5.35, 0), accent, "ObeliskCap", false)
	_box_emissive(root, Vector3(0.9, 0.55, 0.9), Vector3(0, 4.55, 0), Palette.gold_light(), accent, "ObeliskGlow")
	_vertical_ring(root, 1.55, 0.10, Vector3(0, 2.3, 0), Palette.gold_light(), 0.0, "PlazaEmblem")

	var drop_mesh := SphereMesh.new()
	drop_mesh.radius = 0.18
	drop_mesh.height = 0.36
	drop_mesh.radial_segments = 8
	drop_mesh.rings = 4
	var drops: Array = []
	for i in 12:
		var angle := float(i) * TAU / 12.0
		var radius := 2.0 + float(i % 2) * 0.5
		drops.append(_xform(Vector3(cos(angle) * radius, 1.1 + float(i % 4) * 0.35, sin(angle) * radius)))
	_multimesh(root, drop_mesh, drops, Palette.water_light(), "FountainDrops")

	var seat_transforms: Array = []
	var back_transforms: Array = []
	var leg_transforms: Array = []
	for i in 4:
		var angle := float(i) * TAU / 4.0 + deg_to_rad(45.0)
		var out := Vector3(cos(angle), 0.0, sin(angle))
		var tangent := Vector3(-sin(angle), 0.0, cos(angle))
		var base := out * 5.35
		seat_transforms.append(_xform(base + Vector3(0, 0.55, 0), -angle))
		back_transforms.append(_xform(base + out * 0.32 + Vector3(0, 1.02, 0), -angle))
		for side in SIDES:
			leg_transforms.append(_xform(base + tangent * (side * 0.72) + Vector3(0, 0.28, 0), -angle))
	_multimesh_boxes(root, Vector3(1.9, 0.16, 0.62), seat_transforms, Palette.wood(), "PlazaSeats")
	_multimesh_boxes(root, Vector3(1.9, 0.55, 0.14), back_transforms, Palette.wood_dark(), "PlazaSeatBacks")
	_multimesh_boxes(root, Vector3(0.16, 0.55, 0.50), leg_transforms, Palette.wood_dark(), "PlazaSeatLegs")

	for i in 4:
		var angle := float(i) * TAU / 4.0
		var p := Vector3(cos(angle), 0, sin(angle)) * 7.4
		_box(root, Vector3(0.30, 3.2, 0.30), p + Vector3(0, 1.6, 0), Palette.stone_dark(), "PlazaLampPost", true)
		_box_emissive(root, Vector3(0.46, 0.46, 0.46), p + Vector3(0, 3.35, 0), Palette.gold_light(), accent, "PlazaLampGlow")

# ——————————————————————————————————————————————
# 03 半圆讲堂 / NPC 集合点
# ——————————————————————————————————————————————

static func _build_amphitheater(root: Node3D, e: Vector2, accent: Color) -> void:
	var yaw := _yaw_of(e)
	Geo.cylinder(root, 4.6, 5.0, 0.55, Vector3(-e.x * 0.8, 0.28, -e.y * 0.8), Palette.stone(), "AmphiStage", 24, true)
	_cyl(root, 2.6, 2.6, 0.18, Vector3(-e.x * 0.8, 0.64, -e.y * 0.8), accent, "AmphiStageAccent", 24, false)

	var seat_mesh := BoxMesh.new()
	seat_mesh.size = Vector3(2.8, 0.48, 1.25)
	var seats: Array = []
	for tier in 4:
		var radius := 6.2 + float(tier) * 1.35
		var height := 0.30 + float(tier) * 0.52
		for i in 9:
			var angle := deg_to_rad(-72.0 + float(i) * 18.0)
			var pos := Vector3(cos(angle) * radius, height, sin(angle) * radius) - Vector3(e.x * 0.8, 0, e.y * 0.8)
			seats.append(_xform(pos, -angle + PI * 0.5))
	_multimesh(root, seat_mesh, seats, Palette.stone_dark(), "AmphiSeats")

	for side in SIDES:
		var p := Vector3(-e.x * 0.8, 0, -e.y * 0.8) + Vector3(-e.y, 0, e.x) * (side * 5.6)
		_box(root, Vector3(0.55, 5.2, 0.55), p + Vector3(0, 2.6, 0), Palette.ivory(), "AmphiColumn", true)
		_box(root, Vector3(0.85, 0.30, 0.85), p + Vector3(0, 5.25, 0), accent, "AmphiColumnCap", false)
		_box(root, Vector3(0.10, 2.1, 1.15), p + Vector3(0, 4.0, 0), Palette.teal(), "AmphiBanner", false, yaw)

	_box(root, Vector3(1.15, 1.15, 0.70), Vector3(-e.x * 2.5, 0.75, -e.y * 2.5), Palette.wood(), "AmphiLectern", true, yaw)
	_box_rot(root, Vector3(1.30, 0.10, 0.86), Vector3(-e.x * 2.5, 1.35, -e.y * 2.5), Vector3(deg_to_rad(-18.0), yaw, 0.0), Palette.ivory_light(), "AmphiLecternTop", false)
	_box_emissive(root, Vector3(0.36, 0.22, 0.36), Vector3(-e.x * 2.5, 1.52, -e.y * 2.5), Palette.gold_light(), accent, "AmphiLecternLight")

# ——————————————————————————————————————————————
# 04 任务公告板
# ——————————————————————————————————————————————

static func _build_quest_board(root: Node3D, e: Vector2, accent: Color) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 0.6, 0, -e.y * 0.6)
	for side in SIDES:
		_box(root, Vector3(0.22, 3.1, 0.22), center + Vector3(-e.y, 0, e.x) * (side * 2.1) + Vector3(0, 1.55, 0), Palette.wood_dark(), "BoardPost", true, yaw)
	_box(root, Vector3(4.6, 2.3, 0.24), center + Vector3(0, 2.35, 0), Palette.wood(), "QuestBoard", true, yaw)
	_box(root, Vector3(4.9, 0.18, 0.34), center + Vector3(0, 3.55, 0), accent, "QuestBoardTop", false, yaw)
	_box(root, Vector3(4.9, 0.18, 0.34), center + Vector3(0, 1.18, 0), Palette.gold(), "QuestBoardBottom", false, yaw)
	_box_rot(root, Vector3(5.2, 0.16, 1.35), center + Vector3(0, 3.95, 0), Vector3(deg_to_rad(-10.0), yaw, 0.0), Palette.roof_teal(), "QuestBoardRoof", false)

	var paper_transforms: Array = []
	for row in 3:
		for col in 4:
			var offset := Vector3(-e.y, 0, e.x) * (-1.55 + float(col) * 1.03) + Vector3(0, 1.65 + float(row) * 0.65, 0) + Vector3(e.x, 0, e.y) * 0.14
			paper_transforms.append(_xform(center + offset, yaw, Vector3(1.0, 1.0, 1.0), Vector3(0.0, 0.0, 0.05 * float((row + col) % 3 - 1))))
	_multimesh_boxes(root, Vector3(0.68, 0.46, 0.03), paper_transforms, Palette.ivory_light(), "QuestNotes")
	_box_emissive(root, Vector3(1.5, 0.36, 0.06), center + Vector3(e.x * 0.15, 3.18, e.y * 0.15), Palette.gold_light(), accent, "QuestBoardBanner", yaw)

	_box(root, Vector3(2.5, 0.16, 0.55), center + Vector3(e.x * 2.2, 0.58, e.y * 2.2), Palette.wood(), "QuestBench", false, yaw)
	for side in SIDES:
		_box(root, Vector3(0.16, 0.5, 0.45), center + Vector3(e.x * 2.2, 0.28, e.y * 2.2) + Vector3(-e.y, 0, e.x) * (side * 0.95), Palette.wood_dark(), "QuestBenchLeg", false, yaw)
	_box_emissive(root, Vector3(0.28, 0.38, 0.28), center + Vector3(-e.y, 0, e.x) * 2.5 + Vector3(0, 2.2, 0), Palette.gold_light(), accent, "QuestLantern")

# ——————————————————————————————————————————————
# 05 世界地图与快速传送
# ——————————————————————————————————————————————

static func _build_world_map(root: Node3D, e: Vector2, accent: Color) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 0.5, 0, -e.y * 0.5)
	_cyl(root, 3.6, 3.9, 0.32, center + Vector3(0, 0.16, 0), Palette.stone_dark(), "MapBase", 24, true)
	_box(root, Vector3(5.9, 0.24, 4.0), center + Vector3(0, 1.38, 0), Palette.wood(), "MapTable", true, yaw)
	for sx in [-1.0, 1.0]:
		for sz in [-1.0, 1.0]:
			_box(root, Vector3(0.28, 1.35, 0.28), center + Vector3(-e.y, 0, e.x) * (sx * 2.55) + Vector3(e.x, 0, e.y) * (sz * 1.65) + Vector3(0, 0.68, 0), Palette.wood_dark(), "MapLeg", false, yaw)

	var parchment := MeshInstance3D.new()
	parchment.name = "MapParchment"
	var quad := QuadMesh.new()
	quad.size = Vector2(5.1, 3.35)
	parchment.mesh = quad
	parchment.position = center + Vector3(0, 1.53, 0)
	parchment.rotation = Vector3(deg_to_rad(-90.0), 0.0, yaw)
	parchment.material_override = Palette.material(Palette.ivory_light())
	root.add_child(parchment)
	_ring(root, 1.5, 0.06, center + Vector3(0, 1.57, 0), accent, Color(0, 0, 0, 0), "MapCompassRing")

	var island_mesh := CylinderMesh.new()
	island_mesh.top_radius = 0.34
	island_mesh.bottom_radius = 0.42
	island_mesh.height = 0.16
	island_mesh.radial_segments = 6
	var island_transforms: Array = []
	var pin_transforms: Array = []
	var spots := [Vector2(-1.6, 0.5), Vector2(-0.6, -0.8), Vector2(0.5, 0.9), Vector2(1.5, -0.3), Vector2(0.2, 0.1)]
	for spot in spots:
		var p := center + Vector3(spot.x, 1.66, spot.y)
		island_transforms.append(_xform(p, float(spot.x) * 0.7))
		pin_transforms.append(_xform(p + Vector3(0, 0.28, 0), 0.0, Vector3(0.8, 1.0, 0.8)))
	_multimesh(root, island_mesh, island_transforms, Palette.lawn(), "MapIslands")
	_multimesh_boxes(root, Vector3(0.10, 0.42, 0.10), pin_transforms, accent, "MapPins")

	for side in SIDES:
		var p := center + Vector3(-e.y, 0, e.x) * (side * 3.9)
		_box(root, Vector3(0.30, 4.4, 0.30), p + Vector3(0, 2.2, 0), Palette.stone_dark(), "MapPost", true, yaw)
		_box(root, Vector3(0.62, 1.3, 0.12), p + Vector3(0, 3.4, 0), accent, "MapBanner", false, yaw)
		_box_emissive(root, Vector3(0.34, 0.34, 0.34), p + Vector3(0, 4.55, 0), Palette.gold_light(), accent, "MapBeacon")
	_cyl(root, 0.55, 0.85, 2.2, center + Vector3(e.x * 2.2, 1.1, e.y * 2.2), Palette.gold(), "MapSundial", 12, false)

# ——————————————————————————————————————————————
# 06 成就展览廊
# ——————————————————————————————————————————————

static func _build_gallery(root: Node3D, e: Vector2, accent: Color) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 1.4, 0, -e.y * 1.4)
	_box(root, Vector3(9.0, 0.25, 6.2), center + Vector3(0, 0.125, 0), Palette.stone(), "GalleryFloor", false, yaw)
	_box(root, Vector3(9.4, 0.35, 6.6), center + Vector3(0, 0.06, 0), Palette.stone_dark(), "GalleryPlinth", false, yaw)
	_box(root, Vector3(9.0, 4.6, 0.30), center + Vector3(-e.x * 2.6, 2.5, -e.y * 2.6), Palette.ivory(), "GalleryBackWall", true, yaw)
	for side in SIDES:
		_box(root, Vector3(0.30, 4.6, 5.2), center + Vector3(-e.x * 2.6, 2.5, -e.y * 2.6) + Vector3(-e.y, 0, e.x) * (side * 4.35), Palette.ivory(), "GallerySideWall", true, yaw)
		_box_emissive(root, Vector3(0.12, 2.0, 2.6), center + Vector3(-e.x * 2.6, 2.8, -e.y * 2.6) + Vector3(-e.y, 0, e.x) * (side * 4.18), Palette.teal_light(), Palette.teal(), "GalleryWindow", yaw)
	_box(root, Vector3(9.8, 0.35, 7.0), center + Vector3(0, 4.85, 0), Palette.roof_teal(), "GalleryRoof", false, yaw)
	_box(root, Vector3(10.0, 0.14, 7.2), center + Vector3(0, 5.06, 0), accent, "GalleryRoofTrim", false, yaw)
	for side in SIDES:
		_box(root, Vector3(0.55, 4.4, 0.55), center + Vector3(e.x * 2.6, 2.2, e.y * 2.6) + Vector3(-e.y, 0, e.x) * (side * 2.9), Palette.ivory_light(), "GalleryColumn", true, yaw)
		_box(root, Vector3(0.86, 0.30, 0.86), center + Vector3(e.x * 2.6, 0.22, e.y * 2.6) + Vector3(-e.y, 0, e.x) * (side * 2.9), Palette.stone_dark(), "GalleryColumnBase", false, yaw)
		_box(root, Vector3(0.80, 0.26, 0.80), center + Vector3(e.x * 2.6, 4.45, e.y * 2.6) + Vector3(-e.y, 0, e.x) * (side * 2.9), Palette.gold(), "GalleryColumnCap", false, yaw)
	# 露明椽条：从展廊开敞面能看到屋架结构，避免一整块青色屋顶。
	for i in 7:
		var t := float(i) / 6.0 - 0.5
		_box(root, Vector3(9.2, 0.14, 0.14), center + Vector3(0, 4.66, 0) + Vector3(e.x, 0, e.y) * (t * 6.2), Palette.wood_dark(), "GalleryRafter", false, yaw)

	var case_frames: Array = []
	var case_glass: Array = []
	var artifacts: Array = []
	for i in 3:
		var offset := Vector3(-e.y, 0, e.x) * (float(i - 1) * 2.4) + Vector3(-e.x * 0.3, 0, -e.y * 0.3)
		case_frames.append(_xform(center + offset + Vector3(0, 0.45, 0), yaw))
		case_glass.append(_xform(center + offset + Vector3(0, 1.35, 0), yaw))
		artifacts.append(_xform(center + offset + Vector3(0, 1.15, 0), yaw, Vector3(1.0, 1.4, 1.0)))
	_multimesh_boxes(root, Vector3(1.15, 0.90, 1.15), case_frames, Palette.wood_dark(), "GalleryCaseBases")
	var glass_mesh := BoxMesh.new()
	glass_mesh.size = Vector3(1.15, 1.55, 1.15)
	var glass_mmi := _multimesh(root, glass_mesh, case_glass, Color(0.65, 0.85, 0.82, 1.0), "GalleryCaseGlass")
	if glass_mmi != null:
		glass_mmi.material_override = _glass_material(Color(0.62, 0.82, 0.80), 0.24)
	var trophy_mesh := CylinderMesh.new()
	trophy_mesh.top_radius = 0.16
	trophy_mesh.bottom_radius = 0.26
	trophy_mesh.height = 0.62
	trophy_mesh.radial_segments = 8
	_multimesh(root, trophy_mesh, artifacts, Palette.gold_light(), "GalleryTrophies")

	var medal_mesh := CylinderMesh.new()
	medal_mesh.top_radius = 0.34
	medal_mesh.bottom_radius = 0.34
	medal_mesh.height = 0.10
	medal_mesh.radial_segments = 16
	var medals: Array = []
	for i in 5:
		var p := center + Vector3(-e.x * 2.42, 2.2 + float(i % 3) * 0.85, -e.y * 2.42) + Vector3(-e.y, 0, e.x) * (-2.2 + float(i) * 1.1)
		medals.append(_xform(p, yaw, Vector3.ONE, Vector3(deg_to_rad(90.0), 0.0, 0.0)))
	_multimesh(root, medal_mesh, medals, accent, "GalleryMedals")

# ——————————————————————————————————————————————
# 07 休息营地 / 存档点
# ——————————————————————————————————————————————

static func _build_camp(root: Node3D, e: Vector2, accent: Color, facility: Dictionary) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 1.0, 0, -e.y * 1.0)
	var tent_center := center + Vector3(-e.y, 0, e.x) * 2.4
	_box_rot(root, Vector3(3.4, 0.16, 3.8), tent_center + Vector3(0, 1.55, 0), Vector3(0.0, yaw, deg_to_rad(38.0)), Palette.ivory(), "TentLeft", true)
	_box_rot(root, Vector3(3.4, 0.16, 3.8), tent_center + Vector3(0, 1.55, 0), Vector3(0.0, yaw, deg_to_rad(-38.0)), Palette.ivory_light(), "TentRight", true)
	_box(root, Vector3(3.0, 0.16, 3.0), tent_center + Vector3(0, 0.10, 0), Palette.wood_dark(), "TentFloor", false, yaw)
	_box(root, Vector3(0.10, 0.10, 3.75), tent_center + Vector3(0, 3.0, 0), accent, "TentRidge", false, yaw)
	_box_emissive(root, Vector3(0.18, 0.18, 0.18), tent_center + Vector3(e.x * 1.8, 3.0, e.y * 1.8), Palette.gold_light(), accent, "TentFlag")

	var fire := center + Vector3(e.x * 1.2, 0, e.y * 1.2)
	_ring(root, 1.1, 0.14, fire + Vector3(0, 0.10, 0), Palette.stone_dark(), Color(0, 0, 0, 0), "CampFireRing")
	var log_mesh := CylinderMesh.new()
	log_mesh.top_radius = 0.10
	log_mesh.bottom_radius = 0.13
	log_mesh.height = 1.1
	log_mesh.radial_segments = 6
	var logs: Array = []
	for i in 4:
		logs.append(_xform(fire + Vector3(0, 0.22, 0), float(i) * PI / 4.0, Vector3.ONE, Vector3(deg_to_rad(90.0), 0.0, 0.0)))
	_multimesh(root, log_mesh, logs, Palette.wood_dark(), "CampLogs")
	_cyl(root, 0.02, 0.52, 1.5, fire + Vector3(0, 1.05, 0), Palette.gold_light(), "CampFlame", 6, false)
	_box_emissive(root, Vector3(0.55, 0.55, 0.55), fire + Vector3(0, 0.45, 0), Palette.gold_light(), Color(0.95, 0.48, 0.18), "CampEmber")

	var bed_mesh := BoxMesh.new()
	bed_mesh.size = Vector3(1.1, 0.22, 2.4)
	var beds: Array = []
	for side in SIDES:
		beds.append(_xform(center + Vector3(e.x, 0, e.y) * 1.0 + Vector3(-e.y, 0, e.x) * (side * 2.6) + Vector3(0, 0.16, 0), yaw))
	_multimesh(root, bed_mesh, beds, Palette.teal(), "CampBedrolls")
	_box(root, Vector3(1.0, 0.85, 1.6), center + Vector3(-e.x * 2.2, 0.43, -e.y * 2.2), Palette.wood(), "CampChest", true, yaw)
	_box(root, Vector3(1.04, 0.12, 1.64), center + Vector3(-e.x * 2.2, 0.92, -e.y * 2.2), accent, "CampChestTrim", false, yaw)
	_box(root, Vector3(0.16, 2.5, 0.16), center + Vector3(e.x * 3.6, 1.25, e.y * 3.6), Palette.wood_dark(), "CampSignPost", false, yaw)
	_box(root, Vector3(1.8, 0.65, 0.12), center + Vector3(e.x * 3.6, 2.25, e.y * 3.6), Palette.ivory(), "CampSign", false, yaw)
	_label(root, _display_text(facility), center + Vector3(e.x * 3.6, 2.28, e.y * 3.6) + Vector3(e.x * 0.09, 0, e.y * 0.09), Palette.ink(), 34, 0.010, yaw, false)

# ——————————————————————————————————————————————
# 08 综合实验室（真实 GLB）
# ——————————————————————————————————————————————

static func _build_lab(root: Node3D, e: Vector2, accent: Color, assets: Node, visual: Dictionary, facility: Dictionary) -> void:
	var scale_factor := float(visual.get("scale", 1.0))
	_asset(root, assets, "arch.laboratory-01", Vector3.ZERO, 0.0, scale_factor, true, facility)
	_front_sign(root, e, 6.9, _display_text(facility), accent)
	for side in SIDES:
		_asset(root, assets, "eq.lab-equipment-01", Vector3(-e.y, 0, e.x) * (side * 3.0) + Vector3(e.x * 5.6, 0.0, e.y * 5.6), _yaw_of(-e), 1.0, false)
		_asset(root, assets, "deco.plant-01", Vector3(-e.y, 0, e.x) * (side * 4.5) + Vector3(e.x * 4.2, 0.0, e.y * 4.2), 0.0, 1.2, false)
	_asset(root, assets, "eq.display-screen-01", Vector3(e.x * 6.2, 1.8, e.y * 6.2), _yaw_of(-e), 1.0, false)
	var crate_transforms: Array = []
	for i in 3:
		crate_transforms.append(_xform(Vector3(-e.y, 0, e.x) * (-2.8 + float(i) * 1.5) + Vector3(-e.x * 5.8, 0.35, -e.y * 5.8), 0.2 * float(i)))
	_multimesh_boxes(root, Vector3(0.9, 0.7, 0.9), crate_transforms, Palette.wood(), "LabCrates")
	_box_emissive(root, Vector3(0.45, 0.45, 0.45), Vector3(-e.x * 6.4, 4.2, -e.y * 6.4), Palette.gold_light(), accent, "LabFlaskGlow")

# ——————————————————————————————————————————————
# 09 知识情报馆（真实 GLB）
# ——————————————————————————————————————————————

static func _build_library(root: Node3D, e: Vector2, accent: Color, assets: Node, visual: Dictionary, facility: Dictionary) -> void:
	var scale_factor := float(visual.get("scale", 1.0))
	_asset(root, assets, "arch.library-01", Vector3.ZERO, 0.0, scale_factor, true, facility)
	_front_sign(root, e, 8.6, _display_text(facility), accent)
	for side in SIDES:
		_asset(root, assets, "furn.bookshelf-01", Vector3(-e.y, 0, e.x) * (side * 3.2) + Vector3(e.x * 6.0, 0.0, e.y * 6.0), _yaw_of(-e), 1.0, false)
		_asset(root, assets, "deco.plant-01", Vector3(-e.y, 0, e.x) * (side * 4.8) + Vector3(e.x * 4.6, 0.0, e.y * 4.6), 0.0, 1.2, false)
	_asset(root, assets, "furn.desk-01", Vector3(e.x * 7.4, 0.0, e.y * 7.4), _yaw_of(-e), 1.0, false)
	var books: Array = []
	for i in 6:
		books.append(_xform(Vector3(-e.y, 0, e.x) * (-2.4 + float(i) * 0.95) + Vector3(e.x * 7.4, 1.0, e.y * 7.4), 0.0, Vector3(0.7, 1.0, 0.7)))
	_multimesh_boxes(root, Vector3(0.36, 0.14, 0.24), books, accent, "LibraryBooks")
	_box_emissive(root, Vector3(0.42, 0.52, 0.42), Vector3(-e.x * 7.8, 3.2, -e.y * 7.8), Palette.gold_light(), accent, "LibraryLamp")

# ——————————————————————————————————————————————
# 10 物理实验台
# ——————————————————————————————————————————————

static func _build_physics(root: Node3D, e: Vector2, accent: Color, assets: Node) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 0.8, 0, -e.y * 0.8)
	_box(root, Vector3(3.8, 0.18, 1.7), center + Vector3(0, 1.05, 0), Palette.stone(), "PhysicsBenchTop", true, yaw)
	for sx in [-1.0, 1.0]:
		for sz in [-1.0, 1.0]:
			_box(root, Vector3(0.18, 1.0, 0.18), center + Vector3(-e.y, 0, e.x) * (sx * 1.6) + Vector3(e.x, 0, e.y) * (sz * 0.65) + Vector3(0, 0.5, 0), Palette.wood_dark(), "PhysicsBenchLeg", false, yaw)
	for side in SIDES:
		var p := center + Vector3(-e.y, 0, e.x) * (side * 1.55) + Vector3(-e.x * 0.4, 0, -e.y * 0.4)
		_box(root, Vector3(0.14, 2.5, 0.14), p + Vector3(0, 1.25, 0), Palette.stone_dark(), "PendulumPost", true, yaw)
	_box(root, Vector3(3.3, 0.14, 0.14), center + Vector3(-e.x * 0.4, 2.5, -e.y * 0.4), Palette.gold(), "PendulumBeam", false, yaw)
	_box(root, Vector3(0.05, 1.15, 0.05), center + Vector3(-e.x * 0.4, 1.93, -e.y * 0.4), Palette.ink(), "PendulumWire", false, yaw)
	_sphere(root, 0.26, center + Vector3(-e.x * 0.4, 1.34, -e.y * 0.4), accent, "PendulumBob")

	_box_rot(root, Vector3(2.8, 0.14, 0.65), center + Vector3(e.x * 2.6, 0.55, e.y * 2.6), Vector3(deg_to_rad(-14.0), yaw, 0.0), Palette.wood(), "PhysicsRamp", false)
	_sphere(root, 0.20, center + Vector3(e.x * 3.6, 0.86, e.y * 3.6), Palette.gold_light(), "PhysicsBall")
	_vertical_ring(root, 0.8, 0.09, center + Vector3(e.x * 1.5, 1.4, e.y * 1.5), accent, yaw, "PhysicsCoil")
	_box(root, Vector3(0.45, 1.3, 0.45), center + Vector3(e.x * 1.5, 0.66, e.y * 1.5), Palette.stone_dark(), "PhysicsCoilStand", true, yaw)
	_box(root, Vector3(2.2, 1.5, 0.65), center + Vector3(-e.x * 2.6, 0.75, -e.y * 2.6), Palette.ivory(), "PhysicsCabinet", true, yaw)
	var weights: Array = []
	for i in 4:
		weights.append(_xform(center + Vector3(-e.x * 2.6, 1.62, -e.y * 2.6) + Vector3(-e.y, 0, e.x) * (-0.7 + float(i) * 0.5), 0.0, Vector3(1.0, 0.6 + float(i) * 0.35, 1.0)))
	var weight_mesh := CylinderMesh.new()
	weight_mesh.top_radius = 0.20
	weight_mesh.bottom_radius = 0.20
	weight_mesh.height = 0.28
	weight_mesh.radial_segments = 10
	_multimesh(root, weight_mesh, weights, Palette.stone_dark(), "PhysicsWeights")
	_box_emissive(root, Vector3(1.6, 0.45, 0.05), center + Vector3(-e.x * 2.58, 1.9, -e.y * 2.58), Palette.teal_light(), accent, "PhysicsReadout", yaw)
	_asset(root, assets, "eq.lab-equipment-02", center + Vector3(-e.y, 0, e.x) * 3.1 + Vector3(e.x * 1.1, 0, e.y * 1.1), _yaw_of(-e), 1.3, false)

# ——————————————————————————————————————————————
# 11 化学实验台
# ——————————————————————————————————————————————

static func _build_chemistry(root: Node3D, e: Vector2, accent: Color, assets: Node) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 0.8, 0, -e.y * 0.8)
	_box(root, Vector3(4.2, 0.20, 1.8), center + Vector3(0, 1.05, 0), Palette.stone(), "ChemBenchTop", true, yaw)
	for sx in [-1.0, 1.0]:
		for sz in [-1.0, 1.0]:
			_box(root, Vector3(0.18, 1.0, 0.18), center + Vector3(-e.y, 0, e.x) * (sx * 1.8) + Vector3(e.x, 0, e.y) * (sz * 0.7) + Vector3(0, 0.5, 0), Palette.wood_dark(), "ChemBenchLeg", false, yaw)
	var hood := center + Vector3(-e.x * 1.8, 0, -e.y * 1.8)
	_box(root, Vector3(2.2, 2.8, 1.5), hood + Vector3(0, 1.4, 0), Palette.ivory(), "FumeHoodBody", true, yaw)
	_box(root, Vector3(2.4, 0.25, 1.7), hood + Vector3(0, 2.9, 0), Palette.teal(), "FumeHoodTop", false, yaw)
	_box_emissive(root, Vector3(1.9, 1.8, 0.06), hood + Vector3(e.x * 0.78, 1.45, e.y * 0.78), Palette.teal_light(), Palette.teal(), "FumeHoodGlass", yaw)
	_box(root, Vector3(1.9, 0.18, 0.45), hood + Vector3(e.x * 0.55, 2.15, e.y * 0.55), Palette.stone_dark(), "FumeHoodSash", false, yaw)

	var flask_mesh := CylinderMesh.new()
	flask_mesh.top_radius = 0.10
	flask_mesh.bottom_radius = 0.28
	flask_mesh.height = 0.55
	flask_mesh.radial_segments = 10
	var flasks: Array = []
	var liquids: Array = []
	for i in 4:
		var p := center + Vector3(-e.y, 0, e.x) * (-1.2 + float(i) * 0.8) + Vector3(0, 1.42, 0)
		flasks.append(_xform(p, 0.0))
		liquids.append(_xform(p + Vector3(0, -0.10, 0), 0.0, Vector3(0.8, 0.55, 0.8)))
	var flask_mmi := _multimesh(root, flask_mesh, flasks, Color(0.78, 0.90, 0.88, 1.0), "ChemFlasks")
	if flask_mmi != null:
		flask_mmi.material_override = _glass_material(Color(0.80, 0.92, 0.90), 0.34)
	_multimesh(root, flask_mesh, liquids, accent, "ChemLiquids")

	var tank_mesh := CylinderMesh.new()
	tank_mesh.top_radius = 0.24
	tank_mesh.bottom_radius = 0.24
	tank_mesh.height = 1.45
	tank_mesh.radial_segments = 10
	var tanks: Array = []
	for i in 3:
		tanks.append(_xform(center + Vector3(-e.y, 0, e.x) * (1.8 + float(i) * 0.55) + Vector3(0, 0.72, 0), 0.0))
	_multimesh(root, tank_mesh, tanks, Palette.teal_dark(), "ChemGasTanks")
	_box(root, Vector3(1.2, 0.35, 0.9), center + Vector3(e.x * 1.4, 0.18, e.y * 1.4), Palette.stone_dark(), "ChemSink", false, yaw)
	_box_emissive(root, Vector3(1.0, 0.42, 0.05), center + Vector3(0, 2.2, 0) + Vector3(-e.y, 0, e.x) * 2.6, Palette.teal_light(), accent, "ChemReadout", yaw)
	_asset(root, assets, "eq.lab-equipment-01", center + Vector3(-e.y, 0, e.x) * 3.2 + Vector3(e.x * 1.0, 0, e.y * 1.0), _yaw_of(-e), 1.0, false)

# ——————————————————————————————————————————————
# 12 生物观察台
# ——————————————————————————————————————————————

static func _build_biology(root: Node3D, e: Vector2, accent: Color, assets: Node) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 0.8, 0, -e.y * 0.8)
	_box(root, Vector3(3.6, 0.18, 1.8), center + Vector3(0, 1.0, 0), Palette.stone(), "BioBench", true, yaw)
	for sx in [-1.0, 1.0]:
		for sz in [-1.0, 1.0]:
			_box(root, Vector3(0.18, 0.95, 0.18), center + Vector3(-e.y, 0, e.x) * (sx * 1.5) + Vector3(e.x, 0, e.y) * (sz * 0.7) + Vector3(0, 0.48, 0), Palette.wood_dark(), "BioBenchLeg", false, yaw)
	var scope := center + Vector3(-e.x * 1.1, 0, -e.y * 1.1)
	_box(root, Vector3(0.75, 0.18, 0.55), scope + Vector3(0, 1.18, 0), Palette.ink(), "MicroscopeBase", false, yaw)
	_box_rot(root, Vector3(0.16, 1.0, 0.16), scope + Vector3(-e.x * 0.15, 1.68, -e.y * 0.15), Vector3(deg_to_rad(-18.0), yaw, 0.0), Palette.ink(), "MicroscopeArm", false)
	_cyl(root, 0.10, 0.13, 0.85, scope + Vector3(-e.x * 0.32, 2.1, -e.y * 0.32), Palette.gold_light(), "MicroscopeTube", 8, false)
	_box(root, Vector3(0.55, 0.08, 0.42), scope + Vector3(0, 1.5, 0), Palette.teal(), "MicroscopeStage", false, yaw)

	var terrarium := center + Vector3(e.x * 2.6, 0, e.y * 2.6)
	_box(root, Vector3(2.0, 0.35, 1.4), terrarium + Vector3(0, 0.18, 0), Palette.wood_dark(), "TerrariumBase", false, yaw)
	var glass := MeshInstance3D.new()
	glass.name = "TerrariumGlass"
	var glass_mesh := BoxMesh.new()
	glass_mesh.size = Vector3(2.0, 1.7, 1.4)
	glass.mesh = glass_mesh
	glass.position = terrarium + Vector3(0, 1.2, 0)
	glass.rotation.y = yaw
	glass.material_override = _glass_material(Color(0.62, 0.84, 0.78), 0.22)
	root.add_child(glass)
	var plants: Array = []
	for i in 5:
		plants.append(_xform(terrarium + Vector3(-e.y, 0, e.x) * (-0.65 + float(i) * 0.33) + Vector3(0, 0.5, 0), float(i) * 0.7, Vector3(0.7, 0.8 + float(i % 3) * 0.25, 0.7)))
	_multimesh(root, _cone_mesh(0.40, 1.2, 7), plants, Palette.lawn_dark(), "TerrariumPlants")

	var jar_mesh := CylinderMesh.new()
	jar_mesh.top_radius = 0.26
	jar_mesh.bottom_radius = 0.26
	jar_mesh.height = 0.65
	jar_mesh.radial_segments = 10
	var jars: Array = []
	for i in 4:
		jars.append(_xform(center + Vector3(-e.y, 0, e.x) * (-1.2 + float(i) * 0.75) + Vector3(-e.x * 2.2, 1.35, -e.y * 2.2), 0.0))
	var jar_mmi := _multimesh(root, jar_mesh, jars, Color(0.84, 0.92, 0.90, 1.0), "BioJars")
	if jar_mmi != null:
		jar_mmi.material_override = _glass_material(Color(0.84, 0.94, 0.92), 0.26)
	_box(root, Vector3(2.4, 1.9, 0.45), center + Vector3(-e.x * 2.2, 0.95, -e.y * 2.2), Palette.wood(), "BioSpecimenShelf", true, yaw)
	_ring(root, 1.4, 0.05, terrarium + Vector3(0, 0.10, 0), accent, Color(0, 0, 0, 0), "BioLeafRing")
	_asset(root, assets, "eq.lab-equipment-02", center + Vector3(-e.y, 0, e.x) * 3.3 + Vector3(-e.x * 0.6, 0, -e.y * 0.6), _yaw_of(-e), 1.25, false)

# ——————————————————————————————————————————————
# 13 工程工作台（真实 GLB）
# ——————————————————————————————————————————————

static func _build_workshop(root: Node3D, e: Vector2, accent: Color, assets: Node, visual: Dictionary, facility: Dictionary) -> void:
	var scale_factor := float(visual.get("scale", 1.0))
	_asset(root, assets, "arch.workshop-01", Vector3.ZERO, 0.0, scale_factor, true, facility)
	_front_sign(root, e, 7.1, _display_text(facility), accent)
	_asset(root, assets, "furn.workbench-01", Vector3(e.x * 5.6, 0.0, e.y * 5.6), _yaw_of(-e), 1.0, false)
	_asset(root, assets, "furn.storage-cart-01", Vector3(-e.y, 0, e.x) * 3.4 + Vector3(e.x * 4.4, 0.0, e.y * 4.4), 0.0, 1.0, false)
	_asset(root, assets, "deco.container-01", Vector3(-e.y, 0, e.x) * -3.6 + Vector3(-e.x * 5.0, 0.0, -e.y * 5.0), 0.0, 1.0, false)
	var tool_transforms: Array = []
	for i in 6:
		tool_transforms.append(_xform(Vector3(-e.y, 0, e.x) * (-1.8 + float(i) * 0.72) + Vector3(-e.x * 6.05, 1.5, -e.y * 6.05), 0.0, Vector3(0.5, 0.7 + float(i % 3) * 0.3, 0.5)))
	_multimesh_boxes(root, Vector3(0.20, 0.70, 0.12), tool_transforms, Palette.ink(), "WorkshopTools")
	_box_emissive(root, Vector3(1.4, 0.42, 0.06), Vector3(-e.x * 6.2, 2.5, -e.y * 6.2), Palette.gold_light(), accent, "WorkshopSignGlow", _yaw_of(e))

# ——————————————————————————————————————————————
# 14 机械组装台
# ——————————————————————————————————————————————

static func _build_assembly(root: Node3D, e: Vector2, accent: Color) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 1.2, 0, -e.y * 1.2)
	_cyl(root, 3.3, 3.6, 0.45, center + Vector3(0, 0.22, 0), Palette.stone_dark(), "AssemblyPlatform", 20, true)
	for side in SIDES:
		var p := center + Vector3(-e.y, 0, e.x) * (side * 2.9)
		_box(root, Vector3(0.45, 5.6, 0.45), p + Vector3(0, 2.8, 0), Palette.stone_dark(), "GantryPost", true, yaw)
		_box(root, Vector3(0.90, 0.22, 0.90), p + Vector3(0, 0.11, 0), Palette.gold(), "GantryFoot", false, yaw)
	_box(root, Vector3(6.2, 0.40, 0.50), center + Vector3(0, 5.75, 0), Palette.gold(), "GantryBeam", false, yaw)
	_box(root, Vector3(1.1, 0.85, 1.0), center + Vector3(0.5, 5.05, 0), Palette.stone_dark(), "GantryHoist", false, yaw)
	_box(root, Vector3(0.06, 1.6, 0.06), center + Vector3(0.5, 3.8, 0), Palette.ink(), "GantryCable", false, yaw)

	_box(root, Vector3(2.6, 1.3, 1.5), center + Vector3(0, 1.25, 0), Palette.teal_dark(), "EngineBlock", true, yaw)
	_cyl(root, 0.42, 0.42, 0.9, center + Vector3(-1.7, 1.35, 0.2), Palette.stone_dark(), "EngineCylinder", 10, false)
	_cyl(root, 0.42, 0.42, 0.9, center + Vector3(1.7, 1.35, 0.2), Palette.stone_dark(), "EngineCylinder", 10, false)
	var gear_mesh := TorusMesh.new()
	gear_mesh.inner_radius = 0.32
	gear_mesh.outer_radius = 0.58
	gear_mesh.rings = 14
	gear_mesh.ring_segments = 6
	var gears: Array = []
	for i in 3:
		gears.append(_xform(center + Vector3(-e.y, 0, e.x) * (-1.0 + float(i) * 1.1) + Vector3(0, 2.3, 0), 0.0, Vector3(1.0, 1.0, 1.0), Vector3(deg_to_rad(90.0), 0.0, 0.0)))
	_multimesh(root, gear_mesh, gears, accent, "AssemblyGears")
	_box(root, Vector3(1.7, 0.8, 0.7), center + Vector3(e.x * 2.9, 0.4, e.y * 2.9), Palette.wood(), "AssemblyCart", true, yaw)
	_box_emissive(root, Vector3(0.9, 0.35, 0.05), center + Vector3(-e.x * 3.2, 2.0, -e.y * 3.2), Palette.teal_light(), accent, "AssemblyScreen", yaw)

# ——————————————————————————————————————————————
# 15 机器人测试跑道
# ——————————————————————————————————————————————

static func _build_robot_track(root: Node3D, e: Vector2, accent: Color) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 0.8, 0, -e.y * 0.8)
	_box(root, Vector3(10.5, 0.12, 7.0), center + Vector3(0, 0.06, 0), Palette.stone_dark(), "RobotTrack", false, yaw)
	_box(root, Vector3(8.6, 0.06, 5.2), center + Vector3(0, 0.13, 0), Palette.ink(), "RobotTrackInner", false, yaw)
	_ring(root, 4.2, 0.08, center + Vector3(0, 0.16, 0), accent, accent, "RobotTrackLine")

	var post_transforms: Array = []
	var rail_x: Array = []
	var rail_z: Array = []
	var half_x := 5.1
	var half_z := 3.4
	for side in SIDES:
		for i in 8:
			var t := -1.0 + float(i) / 3.5
			post_transforms.append(_xform(center + Vector3(t * half_x, 0.48, side * half_z), yaw))
			rail_x.append(_xform(center + Vector3(t * half_x, 0.78, side * half_z), yaw))
		for i in 5:
			var t := -1.0 + float(i) / 2.0
			post_transforms.append(_xform(center + Vector3(side * half_x, 0.48, t * half_z), yaw))
			rail_z.append(_xform(center + Vector3(side * half_x, 0.78, t * half_z), yaw + PI * 0.5))
	_multimesh_boxes(root, Vector3(0.12, 0.95, 0.12), post_transforms, Palette.wood_dark(), "RobotFencePosts")
	_multimesh_boxes(root, Vector3(1.35, 0.10, 0.08), rail_x, accent, "RobotFenceRailsX")
	_multimesh_boxes(root, Vector3(1.35, 0.10, 0.08), rail_z, accent, "RobotFenceRailsZ")

	var gate := center + Vector3(e.x * 3.9, 0, e.y * 3.9)
	_arch(root, gate, 3.0, 3.0, 0.5, 0.32, Palette.teal(), false)
	_box_emissive(root, Vector3(0.30, 0.30, 0.30), gate + Vector3(-1.2, 3.45, 0), Palette.gold_light(), Color(0.85, 0.25, 0.15), "RobotStartRed")
	_box_emissive(root, Vector3(0.30, 0.30, 0.30), gate + Vector3(0.0, 3.45, 0), Palette.gold_light(), Color(0.95, 0.75, 0.20), "RobotStartYellow")
	_box_emissive(root, Vector3(0.30, 0.30, 0.30), gate + Vector3(1.2, 3.45, 0), Palette.gold_light(), Color(0.25, 0.75, 0.35), "RobotStartGreen")

	var belt := center + Vector3(-e.x * 3.4, 0, -e.y * 3.4)
	_box(root, Vector3(3.2, 0.45, 1.2), belt + Vector3(0, 0.55, 0), Palette.ink(), "RobotConveyor", true, yaw)
	var roller_mesh := CylinderMesh.new()
	roller_mesh.top_radius = 0.18
	roller_mesh.bottom_radius = 0.18
	roller_mesh.height = 1.15
	roller_mesh.radial_segments = 8
	var rollers: Array = []
	for i in 5:
		rollers.append(_xform(belt + Vector3(-1.2 + float(i) * 0.6, 0.62, 0), yaw, Vector3.ONE, Vector3(deg_to_rad(90.0), 0.0, 0.0)))
	_multimesh(root, roller_mesh, rollers, accent, "RobotConveyorRollers")

	var robot := center + Vector3(e.x * 1.3, 0, e.y * 1.3)
	_box(root, Vector3(1.05, 0.65, 0.85), robot + Vector3(0, 0.55, 0), accent, "RobotBody", true, yaw)
	_box(root, Vector3(0.62, 0.40, 0.52), robot + Vector3(0, 1.0, 0), Palette.ivory(), "RobotHead", false, yaw)
	_box_emissive(root, Vector3(0.34, 0.10, 0.04), robot + Vector3(e.x * 0.30, 1.03, e.y * 0.30), Palette.gold_light(), Color(0.30, 0.70, 0.95), "RobotEye", yaw)
	var wheel_mesh := CylinderMesh.new()
	wheel_mesh.top_radius = 0.22
	wheel_mesh.bottom_radius = 0.22
	wheel_mesh.height = 0.14
	wheel_mesh.radial_segments = 10
	var wheels: Array = []
	for side in SIDES:
		wheels.append(_xform(robot + Vector3(-e.y, 0, e.x) * (side * 0.55) + Vector3(0, 0.24, 0), yaw, Vector3.ONE, Vector3(deg_to_rad(90.0), 0.0, 0.0)))
	_multimesh(root, wheel_mesh, wheels, Palette.ink(), "RobotWheels")
	_box(root, Vector3(0.06, 0.6, 0.06), robot + Vector3(0, 1.45, 0), Palette.stone_dark(), "RobotAntenna", false, yaw)
	_sphere(root, 0.09, robot + Vector3(0, 1.8, 0), accent, "RobotAntennaTip")

# ——————————————————————————————————————————————
# 16 水文实验台
# ——————————————————————————————————————————————

static func _build_hydrology(root: Node3D, e: Vector2, accent: Color) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 1.0, 0, -e.y * 1.0)
	# 栈道拆成 7 块木板，保留缝隙，避免整块棕色平板。
	for i in 7:
		var px := -2.1 + float(i) * 0.7
		var plank_color: Color = Palette.wood() if i % 2 == 0 else Palette.wood_dark()
		_box(root, Vector3(0.66, 0.20, 3.4), center + Vector3(-e.y, 0, e.x) * px + Vector3(0, 0.10, 0), plank_color, "HydroDeckPlank", false, yaw)
	_cyl(root, 2.8, 3.1, 0.40, center + Vector3(0, -0.06, 0), Palette.stone_dark(), "HydroFoundation", 18, false)
	var posts: Array = []
	for sx in [-1.0, 1.0]:
		for sz in [-1.0, 1.0]:
			posts.append(_xform(center + Vector3(-e.y, 0, e.x) * (sx * 2.2) + Vector3(e.x, 0, e.y) * (sz * 1.45) + Vector3(0, -0.40, 0), yaw))
	_multimesh_boxes(root, Vector3(0.20, 1.0, 0.20), posts, Palette.wood_dark(), "HydroDeckPosts")
	_cyl(root, 1.8, 1.8, 0.10, center + Vector3(e.x * 4.2, -0.05, e.y * 4.2), Palette.water_light(), "HydroWater", 24, false)

	var rig := center + Vector3(-e.x * 1.6, 0, -e.y * 1.6)
	for side in SIDES:
		_box_between(root, rig + Vector3(-e.y, 0, e.x) * (side * 1.5) + Vector3(0, 0.15, 0), rig + Vector3(-e.y, 0, e.x) * (side * 0.35) + Vector3(0, 3.6, 0), 0.16, Palette.wood_dark(), "HydroRigLeg", true)
	_box(root, Vector3(3.3, 0.18, 0.18), rig + Vector3(0, 3.6, 0), Palette.wood(), "HydroRigBeam", false, yaw)
	_box(root, Vector3(0.06, 1.8, 0.06), rig + Vector3(0, 2.7, 0), Palette.ink(), "HydroWinchCable", false, yaw)
	_cyl(root, 0.28, 0.34, 0.55, rig + Vector3(0, 1.8, 0), accent, "HydroSampler", 10, false)
	_vertical_ring(root, 0.95, 0.10, rig + Vector3(-e.x * 2.6, 1.6, -e.y * 2.6), Palette.wood_dark(), yaw, "HydroWheel")
	_cyl(root, 0.12, 0.12, 1.6, rig + Vector3(-e.x * 2.6, 1.6, -e.y * 2.6), Palette.wood(), "HydroWheelAxle", 8, false)
	var spokes: Array = []
	for i in 6:
		spokes.append(_xform(rig + Vector3(-e.x * 2.6, 1.6, -e.y * 2.6), float(i) * PI / 3.0, Vector3.ONE, Vector3(0.0, 0.0, 0.0)))
	# 水车的辐条用水平横杆表达，不做旋转动画。
	_multimesh_boxes(root, Vector3(1.5, 0.06, 0.06), spokes, Palette.wood_dark(), "HydroWheelSpokes")

	var tank_mesh := CylinderMesh.new()
	tank_mesh.top_radius = 0.55
	tank_mesh.bottom_radius = 0.55
	tank_mesh.height = 1.6
	tank_mesh.radial_segments = 12
	var tanks: Array = []
	for i in 2:
		tanks.append(_xform(center + Vector3(-e.y, 0, e.x) * (-0.8 + float(i) * 1.6) + Vector3(-e.x * 2.8, 0.8, -e.y * 2.8), 0.0))
	_multimesh(root, tank_mesh, tanks, Palette.teal_dark(), "HydroTanks")
	var gauges: Array = []
	for i in 3:
		gauges.append(_xform(center + Vector3(-e.y, 0, e.x) * (-0.9 + float(i) * 0.75) + Vector3(e.x * 2.4, 0.65, e.y * 2.4), 0.0))
	var gauge_mesh := CylinderMesh.new()
	gauge_mesh.top_radius = 0.12
	gauge_mesh.bottom_radius = 0.16
	gauge_mesh.height = 0.85
	gauge_mesh.radial_segments = 8
	_multimesh(root, gauge_mesh, gauges, Color(0.82, 0.92, 0.90), "HydroGauges")
	_box_emissive(root, Vector3(1.4, 0.45, 0.05), center + Vector3(-e.x * 2.8, 2.0, -e.y * 2.8), Palette.teal_light(), accent, "HydroReadout", yaw)

# ——————————————————————————————————————————————
# 17 生态温室
# ——————————————————————————————————————————————

static func _build_greenhouse(root: Node3D, e: Vector2, accent: Color, facility: Dictionary) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 1.0, 0, -e.y * 1.0)
	_cyl(root, 5.0, 5.2, 0.55, center + Vector3(0, 0.28, 0), Palette.stone(), "GreenhouseBase", 24, true)
	var dome := MeshInstance3D.new()
	dome.name = "GreenhouseGlassDome"
	var sphere := SphereMesh.new()
	sphere.radius = 4.7
	sphere.height = 9.4
	sphere.radial_segments = 24
	sphere.rings = 12
	dome.mesh = sphere
	dome.position = center + Vector3(0, 1.7, 0)
	dome.scale = Vector3(1.0, 0.88, 1.0)
	dome.material_override = _glass_material(Color(0.62, 0.84, 0.79), 0.42)
	root.add_child(dome)

	var ring_mesh := TorusMesh.new()
	ring_mesh.inner_radius = 4.6
	ring_mesh.outer_radius = 4.78
	ring_mesh.rings = 32
	ring_mesh.ring_segments = 5
	var rings: Array = []
	for i in 7:
		var t := float(i) / 7.0
		var rr := 1.0 - t * 0.86
		rings.append(_xform(center + Vector3(0, 1.0 + t * 5.1, 0), 0.0, Vector3(rr, 1.0, rr)))
	_multimesh(root, ring_mesh, rings, Palette.teal_dark(), "GreenhouseRibs")

	var rib_mesh := BoxMesh.new()
	rib_mesh.size = Vector3(0.07, 0.07, 1.0)
	# 用竖直短杆沿穹顶轮廓排列，共享一个 MultiMesh。
	var radial_ribs: Array = []
	for i in 12:
		var angle := float(i) * TAU / 12.0
		for seg in 3:
			var t := float(seg)
			var rr := 4.2 - t * 1.1
			var hh := 1.2 + t * 1.7
			radial_ribs.append(_xform(center + Vector3(cos(angle) * rr, hh, sin(angle) * rr), angle, Vector3(1.0, 1.0, 1.0), Vector3(0.18, 0.0, 0.0)))
	_multimesh(root, rib_mesh, radial_ribs, Palette.teal_dark(), "GreenhouseVerticalRibs")

	for i in 3:
		var p := center + Vector3(-e.y, 0, e.x) * (float(i - 1) * 2.1) + Vector3(e.x * 1.2, 0, e.y * 1.2)
		_box(root, Vector3(1.65, 0.55, 2.3), p + Vector3(0, 0.62, 0), Palette.wood(), "GreenhouseBed", false, yaw)
		_box(root, Vector3(1.45, 0.16, 2.1), p + Vector3(0, 0.93, 0), Palette.lawn_dark(), "GreenhouseSoil", false, yaw)
	var plant_mesh := _cone_mesh(0.36, 1.1, 7)
	var plants: Array = []
	for i in 9:
		plants.append(_xform(center + Vector3(-e.y, 0, e.x) * (-2.2 + float(i % 3) * 2.1) + Vector3(e.x, 0, e.y) * (-0.7 + float(i / 3) * 0.7) + Vector3(0, 1.35, 0), float(i) * 0.6, Vector3(0.8, 0.8 + float(i % 3) * 0.2, 0.8)))
	_multimesh(root, plant_mesh, plants, Palette.lawn(), "GreenhousePlants")
	_arch(root, center + Vector3(e.x * 4.9, 0, e.y * 4.9), 2.6, 2.8, 0.5, 0.25, accent, false)
	_cyl(root, 0.16, 0.34, 1.2, center + Vector3(0, 6.4, 0), Palette.gold(), "GreenhouseFinial", 8, false)
	_sphere(root, 0.30, center + Vector3(0, 7.05, 0), accent, "GreenhouseFinialOrb")
	_label(root, _display_text(facility), center + Vector3(e.x * 5.0, 3.25, e.y * 5.0), Palette.ivory_light(), 38, 0.011, yaw, false)

# ——————————————————————————————————————————————
# 18 自然观察区
# ——————————————————————————————————————————————

static func _build_nature_deck(root: Node3D, e: Vector2, accent: Color, assets: Node) -> void:
	var yaw := _yaw_of(e)
	var forward := Vector3(e.x, 0, e.y)
	var side := Vector3(-e.y, 0, e.x)
	var center := Vector3(-e.x, 0, -e.y)
	var top := 3.8
	# 基座
	_box(root, Vector3(6.8, 0.18, 5.6), center + Vector3(0, 0.09, 0), Palette.wood_dark(), "NatureDeckBase", false, yaw)
	# 塔柱与交叉撑
	var posts: Array = []
	for sx in [-1.0, 1.0]:
		for sz in [-1.0, 1.0]:
			posts.append(_xform(center + side * (sx * 2.75) + forward * (sz * 2.05) + Vector3(0, top * 0.5, 0), yaw))
	posts.append(_xform(center + forward * 2.05 + Vector3(0, top * 0.5, 0), yaw))
	posts.append(_xform(center + forward * -2.05 + Vector3(0, top * 0.5, 0), yaw))
	_multimesh_boxes(root, Vector3(0.26, top, 0.26), posts, Palette.wood_dark(), "NatureTowerPosts")
	for sx in [-1.0, 1.0]:
		_box_between(root, center + side * (sx * 2.75) + forward * -2.05 + Vector3(0, 0.30, 0), center + side * (sx * 2.75) + forward * 2.05 + Vector3(0, top - 0.28, 0), 0.16, Palette.wood(), "NatureTowerBrace", false)
		_box_between(root, center + side * (sx * 2.75) + forward * 2.05 + Vector3(0, 0.30, 0), center + side * (sx * 2.75) + forward * -2.05 + Vector3(0, top - 0.28, 0), 0.16, Palette.wood(), "NatureTowerBrace", false)
	# 塔台与板缝
	_box(root, Vector3(6.2, 0.20, 4.6), center + Vector3(0, top, 0), Palette.wood(), "NatureDeck", false, yaw)
	for i in 5:
		var offset := -1.6 + float(i) * 0.8
		_box(root, Vector3(6.0, 0.03, 0.05), center + side * 0.0 + forward * offset + Vector3(0, top + 0.11, 0), Palette.wood_dark(), "NatureDeckSeam", false, yaw)
	# 三面栏杆（入口一侧留空给坡道）
	var rail_posts: Array = []
	var rail_sides := [
		[center + side * -3.0 + forward * -2.2, center + side * 3.0 + forward * -2.2],
		[center + side * -3.0 + forward * -2.2, center + side * -3.0 + forward * 1.6],
		[center + side * 3.0 + forward * -2.2, center + side * 3.0 + forward * 1.6],
	]
	for seg_value in rail_sides:
		var a: Vector3 = seg_value[0]
		var b: Vector3 = seg_value[1]
		for height in [0.60, 1.06]:
			_box_between(root, a + Vector3(0, top + float(height), 0), b + Vector3(0, top + float(height), 0), 0.08, Palette.wood(), "NatureRailing", false)
		var count := maxi(2, int(a.distance_to(b) / 1.3))
		for i in count + 1:
			var p := a.lerp(b, float(i) / float(count))
			rail_posts.append(_xform(p + Vector3(0, top + 0.56, 0), yaw))
	_multimesh_boxes(root, Vector3(0.09, 1.12, 0.09), rail_posts, Palette.wood_dark(), "NatureRailPosts")
	# 坡道：当地 +Z 朝入口，顶端接塔台
	var run := 5.0
	var ramp_len := sqrt(run * run + top * top)
	var pitch := atan2(top, run)
	var ramp_pivot := Node3D.new()
	ramp_pivot.name = "NatureRamp"
	ramp_pivot.position = center
	ramp_pivot.rotation.y = yaw
	root.add_child(ramp_pivot)
	var ramp_mesh := BoxMesh.new()
	ramp_mesh.size = Vector3(1.9, 0.16, ramp_len)
	var ramp := MeshInstance3D.new()
	ramp.name = "NatureRampSurface"
	ramp.mesh = ramp_mesh
	ramp.material_override = Palette.material(Palette.wood())
	ramp.transform = Transform3D(Basis(Vector3.RIGHT, pitch), Vector3(0, top * 0.5, 2.1 + run * 0.5))
	ramp.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	ramp_pivot.add_child(ramp)
	var ramp_body := StaticBody3D.new()
	ramp_body.name = "NatureRampCollision"
	ramp_body.transform = ramp.transform
	var ramp_shape := CollisionShape3D.new()
	var ramp_box := BoxShape3D.new()
	ramp_box.size = ramp_mesh.size
	ramp_shape.shape = ramp_box
	ramp_body.add_child(ramp_shape)
	ramp_pivot.add_child(ramp_body)
	# 坡道栏杆与踏条
	for sx in [-1.0, 1.0]:
		var top_point: Vector3 = center + side * (sx * 0.88) + forward * 2.1 + Vector3(0, top + 1.0, 0)
		var bottom_point: Vector3 = center + side * (sx * 0.88) + forward * (2.1 + run) + Vector3(0, 1.0, 0)
		_box_between(root, top_point, bottom_point, 0.08, Palette.wood(), "NatureRampRail", false)
		for i in 4:
			var t := 0.18 + float(i) * 0.24
			var p: Vector3 = top_point.lerp(bottom_point, t)
			Geo.box(root, Vector3(0.08, 0.95, 0.08), p + Vector3(0, -0.45, 0), Palette.wood_dark(), "NatureRampPost", false)
	for i in 9:
		var t := (float(i) + 0.5) / 9.0
		var p := center + forward * (2.1 + run * (1.0 - t)) + Vector3(0, top * t + 0.06, 0)
		_box(root, Vector3(1.86, 0.05, 0.10), p, Palette.wood_dark(), "NatureRampStep", false, yaw)
	# 望远镜
	var scope := center + forward * 0.7 + Vector3(0, top, 0)
	for i in 3:
		var angle := float(i) * TAU / 3.0
		_box_between(root, scope + Vector3(cos(angle) * 0.55, 1.35, sin(angle) * 0.55), scope + Vector3(cos(angle) * 0.32, 0.10, sin(angle) * 0.32), 0.10, Palette.wood_dark(), "NatureScopeTripod", false)
	_cyl(root, 0.18, 0.22, 1.2, scope + Vector3(0, 1.85, 0), Palette.gold(), "NatureScope", 10, false)
	_box_emissive(root, Vector3(0.16, 0.16, 0.10), scope + forward * 0.35 + Vector3(0, 2.15, 0), Palette.teal_light(), accent, "NatureScopeLens", yaw)
	# 鸟屋挂在后栏杆上
	var houses: Array = []
	for i in 3:
		houses.append(_xform(center + side * (-1.7 + float(i) * 1.7) + forward * -2.28 + Vector3(0, top + 1.35, 0), yaw))
	_multimesh_boxes(root, Vector3(0.52, 0.52, 0.42), houses, Palette.ivory(), "NatureBirdhouses")
	# 科普桌与标本
	var table := center + side * 1.9 + forward * 0.6
	_box(root, Vector3(2.0, 0.85, 0.8), table + Vector3(0, top + 0.52, 0), Palette.wood(), "NatureSpecimenTable", true, yaw)
	var samples: Array = []
	for i in 4:
		samples.append(_xform(table + side * (-0.5 + float(i) * 0.35) + Vector3(0, top + 1.02, 0), float(i) * 0.7))
	var sample_mesh := CylinderMesh.new()
	sample_mesh.top_radius = 0.13
	sample_mesh.bottom_radius = 0.13
	sample_mesh.height = 0.32
	sample_mesh.radial_segments = 8
	_multimesh(root, sample_mesh, samples, accent, "NatureSamples")
	# 塔后树冠与灌木，给观察台一个侧向轮廓
	var canopy := MeshInstance3D.new()
	canopy.name = "NatureCanopy"
	var sphere := SphereMesh.new()
	sphere.radius = 1.8
	sphere.height = 3.6
	sphere.radial_segments = 12
	sphere.rings = 6
	canopy.mesh = sphere
	canopy.position = center + side * -3.9 + forward * -3.6 + Vector3(0, 4.1, 0)
	canopy.scale = Vector3(1.4, 0.72, 1.25)
	canopy.material_override = Palette.material(Palette.lawn_dark())
	root.add_child(canopy)
	_cyl(root, 0.26, 0.42, 3.4, center + side * -3.9 + forward * -3.6 + Vector3(0, 1.7, 0), Palette.wood_dark(), "NatureTreeTrunk", 8, true)
	_asset(root, assets, "nat-bush", center + side * -3.4 + forward * 1.0, 0.0, 1.15, false)
	_asset(root, assets, "nat-bush", center + side * 3.5 + forward * -1.2, 0.6, 1.0, false)

# ——————————————————————————————————————————————
# 19 资源采集点
# ——————————————————————————————————————————————

static func _build_resource_node(root: Node3D, e: Vector2, accent: Color, facility: Dictionary) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 1.2, 0, -e.y * 1.2)
	var rock_mesh := BoxMesh.new()
	rock_mesh.size = Vector3(1.4, 1.0, 1.2)
	var rocks: Array = []
	for i in 6:
		var angle := float(i) * 2.1
		var p := center + Vector3(cos(angle), 0, sin(angle)) * (0.9 + float(i % 3) * 0.7) + Vector3(0, 0.35 + float(i % 2) * 0.25, 0)
		rocks.append(_xform(p, angle, Vector3(1.0 + float(i % 3) * 0.35, 0.7 + float(i % 2) * 0.4, 1.0 - float(i % 2) * 0.2), Vector3(0.12, angle, 0.10)))
	_multimesh(root, rock_mesh, rocks, Palette.stone_dark(), "ResourceRocks")
	_crystal_cluster(root, center + Vector3(e.x * 1.2, 0, e.y * 1.2), 7, 2.4, accent, "ResourceCrystals")

	var log_mesh := CylinderMesh.new()
	log_mesh.top_radius = 0.22
	log_mesh.bottom_radius = 0.24
	log_mesh.height = 2.6
	log_mesh.radial_segments = 8
	var logs: Array = []
	for i in 4:
		logs.append(_xform(center + Vector3(-e.y, 0, e.x) * (-1.0 + float(i % 2) * 0.55) + Vector3(e.x * 2.0, 0.24 + float(i / 2) * 0.42, e.y * 2.0), yaw, Vector3.ONE, Vector3(deg_to_rad(90.0), 0.0, 0.0)))
	_multimesh(root, log_mesh, logs, Palette.wood(), "ResourceLogs")
	_box(root, Vector3(0.08, 2.0, 0.08), center + Vector3(-e.y, 0, e.x) * 2.0 + Vector3(0, 1.0, 0), Palette.wood_dark(), "ResourcePickHandle", false, yaw)
	_box(root, Vector3(0.9, 0.16, 0.12), center + Vector3(-e.y, 0, e.x) * 2.0 + Vector3(0, 2.0, 0), Palette.stone_dark(), "ResourcePickHead", false, yaw)
	_box(root, Vector3(1.1, 0.75, 0.9), center + Vector3(-e.x * 2.6, 0.38, -e.y * 2.6), Palette.wood(), "ResourceCrate", true, yaw)
	_box(root, Vector3(0.20, 2.4, 0.20), center + Vector3(e.x * 3.4, 1.2, e.y * 3.4), Palette.wood_dark(), "ResourceSignPost", false, yaw)
	_box(root, Vector3(1.8, 0.7, 0.12), center + Vector3(e.x * 3.4, 2.1, e.y * 3.4), Palette.ivory(), "ResourceSign", false, yaw)
	_label(root, _display_text(facility), center + Vector3(e.x * 3.4, 2.12, e.y * 3.4) + Vector3(e.x * 0.09, 0, e.y * 0.09), Palette.ink(), 32, 0.010, yaw, false)

# ——————————————————————————————————————————————
# 20 天文观测台
# ——————————————————————————————————————————————

static func _build_observatory(root: Node3D, e: Vector2, accent: Color) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 1.0, 0, -e.y * 1.0)
	var tower := _cyl(root, 4.0, 4.5, 8.2, center + Vector3(0, 4.1, 0), Palette.ivory(), "ObservatoryTower", 20, true)
	if tower != null:
		tower.material_override = BUILDING_STYLE.plaster_material(Palette.ivory(), 0.84)
	var base := _cyl(root, 4.45, 4.75, 0.55, center + Vector3(0, 0.28, 0), Palette.stone_dark(), "ObservatoryBase", 24, false)
	if base != null:
		base.material_override = BUILDING_STYLE.plaster_material(Palette.stone_dark(), 0.92)
	# 三道石质腰线把高塔分成可读的楼层，避免一整根奶油色圆柱。
	for course in [[4.2, 4.52], [2.30, 4.44], [6.40, 4.20]]:
		var band := _cyl(root, float(course[1]), float(course[1]) + 0.03, 0.30, center + Vector3(0, float(course[0]), 0), Palette.stone_dark(), "ObservatoryBand", 24, false)
		if band != null:
			band.material_override = BUILDING_STYLE.plaster_material(Palette.stone_dark(), 0.90)
	# 上下两排窗：深色窗框 + 玻璃内芯，替代原来贴在墙上的发光条。
	for row in [[3.35, 4.46], [5.65, 4.31]]:
		for i in 8:
			var a := float(i) * TAU / 8.0
			var r := float(row[1])
			var p := center + Vector3(cos(a) * r, float(row[0]), sin(a) * r)
			var face_yaw := PI * 0.5 - a
			_box(root, Vector3(0.34, 1.15, 0.16), p, Palette.ink(), "ObservatoryWindowFrame", false, face_yaw)
			_box_emissive(root, Vector3(0.20, 0.90, 0.16), p + Vector3(cos(a) * 0.10, 0.0, sin(a) * 0.10), Palette.teal_light(), accent, "ObservatoryWindowGlass", face_yaw)
	_ring(root, 3.4, 0.10, center + Vector3(0, 8.25, 0), accent, Color(0, 0, 0, 0), "ObservatoryTrack")
	var dome_pivot := Node3D.new()
	dome_pivot.name = "RotatingDome"
	dome_pivot.position = center + Vector3(0, 8.25, 0)
	root.add_child(dome_pivot)
	var dome := MeshInstance3D.new()
	dome.name = "ObservatoryDome"
	var sphere := SphereMesh.new()
	sphere.radius = 4.0
	sphere.height = 8.0
	sphere.radial_segments = 20
	sphere.rings = 10
	dome.mesh = sphere
	dome.scale = Vector3(1.0, 0.62, 1.0)
	var dome_mat := StandardMaterial3D.new()
	dome_mat.albedo_color = Color(0.298, 0.576, 0.537)
	dome_mat.roughness = 0.36
	dome_mat.metallic = 0.05
	dome_mat.rim_enabled = true
	dome_mat.rim = 0.42
	dome_mat.rim_tint = 0.78
	dome.material_override = dome_mat
	dome_pivot.add_child(dome)
	# 穹顶加强筋与铜绿分带：让圆顶有结构而不是一颗光滑薄荷球。
	for rib in [[3.76, 0.86], [3.12, 1.55], [2.25, 2.05]]:
		_ring(dome_pivot, float(rib[0]), 0.042, Vector3(0, float(rib[1]), 0), Color(0.218, 0.435, 0.400), Color(0, 0, 0, 0), "ObservatoryDomeRib")
	_cyl(dome_pivot, 0.34, 0.42, 0.55, Vector3(0, 2.42, 0), Palette.stone_dark(), "ObservatoryCupola", 10, false)
	_sphere(dome_pivot, 0.26, Vector3(0, 2.78, 0), Palette.gold_light(), "ObservatoryFinial")
	_box_emissive(dome_pivot, Vector3(0.20, 0.18, 1.8), Vector3(0, 0.85, 0), Palette.ink(), Palette.teal_dark(), "ObservatorySlit", yaw)
	if root.get_tree() != null:
		var tween := root.create_tween()
		tween.set_loops()
		tween.tween_property(dome_pivot, "rotation:y", TAU, 120.0)
	_box(root, Vector3(0.55, 2.6, 0.55), center + Vector3(-e.x * 1.4, 2.1, -e.y * 1.4), Palette.teal_dark(), "ObservatoryDoorFrame", false, yaw)
	_box(root, Vector3(0.30, 2.0, 0.30), center + Vector3(-e.x * 1.52, 1.2, -e.y * 1.52), Palette.ink(), "ObservatoryDoor", false, yaw)
	_cyl(root, 0.34, 0.42, 3.2, center + Vector3(e.x * 2.5, 9.35, e.y * 2.5), Palette.stone_dark(), "ObservatoryTelescope", 12, false)
	_cyl(root, 0.48, 0.48, 0.22, center + Vector3(e.x * 3.9, 9.55, e.y * 3.9), accent, "ObservatoryLens", 12, false)
	_box_rot(root, Vector3(2.2, 0.16, 0.16), center + Vector3(e.x * 1.3, 8.6, e.y * 1.3), Vector3(0.0, yaw, deg_to_rad(-22.0)), Palette.gold(), "ObservatoryScopeMount", false)
	for i in 3:
		_box(root, Vector3(2.2 - float(i) * 0.4, 0.12, 0.7), center + Vector3(e.x * (4.0 + float(i) * 0.55), 0.06, e.y * (4.0 + float(i) * 0.55)), Palette.stone(), "ObservatoryStep", false, yaw)
	for i in 4:
		var angle := float(i) * TAU / 4.0 + deg_to_rad(45.0)
		_box_emissive(root, Vector3(0.18, 0.18, 0.18), center + Vector3(cos(angle) * 4.1, 5.2, sin(angle) * 4.1), Palette.gold_light(), accent, "ObservatoryLamp")

# ——————————————————————————————————————————————
# 21 气象观测站
# ——————————————————————————————————————————————

static func _build_weather_station(root: Node3D, e: Vector2, accent: Color) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 0.8, 0, -e.y * 0.8)
	_cyl(root, 0.28, 0.42, 8.0, center + Vector3(0, 4.0, 0), Palette.stone_dark(), "WeatherMast", 10, true)
	_cyl(root, 2.3, 2.6, 0.4, center + Vector3(0, 0.2, 0), Palette.stone(), "WeatherBase", 16, true)
	_box(root, Vector3(0.10, 0.10, 2.2), center + Vector3(0, 7.4, 0), Palette.wood_dark(), "AnemometerArm", false, yaw)
	var cup_mesh := SphereMesh.new()
	cup_mesh.radius = 0.24
	cup_mesh.height = 0.30
	cup_mesh.radial_segments = 8
	cup_mesh.rings = 4
	var cup_pivot := Node3D.new()
	cup_pivot.name = "AnemometerRotor"
	cup_pivot.position = center + Vector3(0, 7.4, 0)
	root.add_child(cup_pivot)
	var cups: Array = []
	for i in 4:
		var angle := float(i) * TAU / 4.0
		cups.append(_xform(Vector3(cos(angle) * 1.0, 0, sin(angle) * 1.0)))
	_multimesh(cup_pivot, cup_mesh, cups, Palette.ivory_light(), "AnemometerCups")
	if root.get_tree() != null:
		var cup_tween := root.create_tween()
		cup_tween.set_loops()
		cup_tween.tween_property(cup_pivot, "rotation:y", TAU, 7.0)
	_box(root, Vector3(0.10, 0.10, 1.6), center + Vector3(0, 6.4, 0), Palette.wood(), "WeatherVaneArm", false, yaw)
	_box(root, Vector3(0.5, 0.7, 0.06), center + Vector3(e.x * 0.8, 6.4, e.y * 0.8), accent, "WeatherVaneTail", false, yaw)
	_box(root, Vector3(0.8, 0.08, 0.12), center + Vector3(-e.x * 0.8, 6.4, -e.y * 0.8), Palette.gold(), "WeatherVaneArrow", false, yaw)

	var gauge := center + Vector3(e.x * 2.2, 0, e.y * 2.2)
	_cyl(root, 0.20, 0.20, 0.9, gauge + Vector3(0, 0.45, 0), Palette.ivory(), "RainGauge", 10, true)
	_cyl(root, 0.16, 0.16, 0.06, gauge + Vector3(0, 0.55, 0), Palette.water_light(), "RainGaugeWater", 10, false)
	_box(root, Vector3(0.85, 0.75, 0.55), gauge + Vector3(0.8, 0.38, 0), Palette.teal_dark(), "WeatherDataBox", true, yaw)
	_box_emissive(root, Vector3(0.50, 0.32, 0.04), gauge + Vector3(0.8, 0.52, 0.30), Palette.teal_light(), accent, "WeatherScreen", yaw)
	_box_rot(root, Vector3(1.4, 0.08, 0.9), center + Vector3(-e.x * 2.0, 1.6, -e.y * 2.0), Vector3(deg_to_rad(-28.0), yaw, 0.0), Palette.teal_dark(), "WeatherSolarPanel", false)
	for i in 4:
		_box(root, Vector3(0.14, 2.2, 0.14), center + Vector3(-e.y, 0, e.x) * (float(i) * 2.1 - 3.15) + Vector3(-e.x * 3.0, 1.1, -e.y * 3.0), Palette.wood_dark(), "WeatherFencePost", false, yaw)

# ——————————————————————————————————————————————
# 22 模型搭建沙盘
# ——————————————————————————————————————————————

static func _build_model_sandbox(root: Node3D, e: Vector2, accent: Color) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 0.8, 0, -e.y * 0.8)
	for sx in [-1.0, 1.0]:
		for sz in [-1.0, 1.0]:
			_box(root, Vector3(0.22, 1.1, 0.22), center + Vector3(-e.y, 0, e.x) * (sx * 2.0) + Vector3(e.x, 0, e.y) * (sz * 1.5) + Vector3(0, 0.55, 0), Palette.wood_dark(), "SandboxLeg", false, yaw)
	_box(root, Vector3(4.8, 0.22, 3.6), center + Vector3(0, 1.15, 0), Palette.wood(), "SandboxFrame", true, yaw)
	_box(root, Vector3(4.5, 0.16, 3.3), center + Vector3(0, 1.32, 0), Palette.stone(), "SandboxTerrain", false, yaw)
	var hills: Array = []
	for i in 5:
		hills.append(_xform(center + Vector3(-e.y, 0, e.x) * (-1.6 + float(i % 3) * 1.5) + Vector3(e.x, 0, e.y) * (-0.8 + float(i / 3) * 1.4) + Vector3(0, 1.55, 0), float(i) * 0.8, Vector3(0.8, 1.0 + float(i % 3) * 0.35, 0.8)))
	_multimesh(root, _cone_mesh(0.42, 1.0, 7), hills, Palette.lawn_dark(), "SandboxHills")
	_box(root, Vector3(3.1, 0.05, 0.35), center + Vector3(0, 1.42, 0), Palette.water_light(), "SandboxRiver", false, yaw)
	var trees: Array = []
	for i in 5:
		trees.append(_xform(center + Vector3(-e.y, 0, e.x) * (-1.5 + float(i) * 0.75) + Vector3(e.x, 0, e.y) * 1.0 + Vector3(0, 1.65, 0), float(i), Vector3(0.6, 0.8, 0.6)))
	_multimesh(root, _cone_mesh(0.28, 0.8, 6), trees, Palette.grass(), "SandboxTrees")
	var glass := MeshInstance3D.new()
	glass.name = "SandboxGlassCover"
	var box_mesh := BoxMesh.new()
	box_mesh.size = Vector3(4.8, 1.8, 3.6)
	glass.mesh = box_mesh
	glass.position = center + Vector3(0, 2.25, 0)
	glass.rotation.y = yaw
	glass.material_override = _glass_material(Color(0.72, 0.86, 0.88), 0.18)
	root.add_child(glass)
	_box(root, Vector3(1.1, 1.4, 0.7), center + Vector3(e.x * 3.0, 0.7, e.y * 3.0), Palette.teal_dark(), "SandboxConsole", true, yaw)
	_box_emissive(root, Vector3(0.80, 0.45, 0.05), center + Vector3(e.x * 3.0, 1.20, e.y * 3.0), Palette.teal_light(), accent, "SandboxScreen", yaw)
	_ring(root, 2.8, 0.08, center + Vector3(0, 0.10, 0), accent, Color(0, 0, 0, 0), "SandboxRing")

# ——————————————————————————————————————————————
# 23 历史遗迹
# ——————————————————————————————————————————————

static func _build_ruins(root: Node3D, e: Vector2, accent: Color) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 1.0, 0, -e.y * 1.0)
	var column_mesh := CylinderMesh.new()
	column_mesh.top_radius = 0.55
	column_mesh.bottom_radius = 0.65
	column_mesh.height = 1.0
	column_mesh.radial_segments = 10
	var cols: Array = []
	for i in 6:
		var angle := -PI * 0.5 + float(i) * PI / 5.0
		var radius := 3.6 + float(i % 2) * 0.8
		var h := 2.2 + float((i * 3) % 5) * 0.85
		var p := center + Vector3(cos(angle) * radius, h * 0.5, sin(angle) * radius)
		cols.append(_xform(p, angle, Vector3(1.0, h, 1.0), Vector3(0.0, 0.0, 0.06 * float(i % 3 - 1))))
	_multimesh(root, column_mesh, cols, Palette.stone(), "RuinColumns")
	var cap_mesh := BoxMesh.new()
	cap_mesh.size = Vector3(1.5, 0.38, 1.5)
	var caps: Array = []
	for i in 3:
		caps.append(_xform(center + Vector3(-2.4 + float(i) * 2.4, 5.0 + float(i % 2) * 0.4, -2.0), 0.0 + float(i) * 0.3, Vector3(1.0, 0.6 + float(i % 2) * 0.5, 1.0)))
	_multimesh(root, cap_mesh, caps, Palette.stone_dark(), "RuinColumnCaps")

	for side in SIDES:
		_box(root, Vector3(0.9, 4.6, 0.9), center + Vector3(-e.y, 0, e.x) * (side * 2.4) + Vector3(e.x * 1.5, 2.3, e.y * 1.5), Palette.stone(), "RuinArchPillar", true, yaw)
	_box(root, Vector3(5.8, 0.8, 1.1), center + Vector3(e.x * 1.5, 4.9, e.y * 1.5), Palette.stone_dark(), "RuinArchLintel", true, yaw)
	_box(root, Vector3(2.0, 0.5, 1.0), center + Vector3(e.x * 1.5, 5.55, e.y * 1.5), accent, "RuinArchCrown", false, yaw)

	var pit := center + Vector3(e.x * 3.6, 0, e.y * 3.6)
	_box(root, Vector3(3.4, 0.10, 3.4), pit + Vector3(0, 0.06, 0), Palette.wood_dark(), "RuinDigFloor", false, yaw)
	var borders: Array = []
	for side in SIDES:
		borders.append(_xform(pit + Vector3(-e.y, 0, e.x) * (side * 1.85) + Vector3(0, 0.20, 0), yaw, Vector3(0.2, 1.0, 1.0)))
		borders.append(_xform(pit + Vector3(e.x, 0, e.y) * (side * 1.85) + Vector3(0, 0.20, 0), yaw, Vector3(1.0, 1.0, 0.2)))
	_multimesh_boxes(root, Vector3(3.9, 0.35, 0.32), borders, Palette.stone_dark(), "RuinDigBorders")
	var grid: Array = []
	for i in 4:
		grid.append(_xform(pit + Vector3(-1.4 + float(i) * 0.95, 0.12, 0), yaw, Vector3(1.0, 1.0, 1.0)))
	_multimesh_boxes(root, Vector3(0.03, 0.02, 3.2), grid, Palette.wood(), "RuinDigGrid")
	var fragments: Array = []
	for i in 7:
		var angle := float(i) * 1.8
		fragments.append(_xform(center + Vector3(cos(angle), 0, sin(angle)) * (2.5 + float(i % 3) * 0.8) + Vector3(0, 0.24, 0), angle, Vector3(0.6 + float(i % 3) * 0.3, 0.5, 0.5), Vector3(0.2, 0.0, 0.3)))
	_multimesh(root, cap_mesh, fragments, Palette.stone(), "RuinFragments")
	_box(root, Vector3(1.1, 1.4, 1.0), center + Vector3(-e.x * 3.2, 0.7, -e.y * 3.2), Palette.stone_dark(), "RuinStatue", true, yaw)
	_sphere(root, 0.42, center + Vector3(-e.x * 3.2, 1.7, -e.y * 3.2), Palette.stone(), "RuinStatueHead")

# ——————————————————————————————————————————————
# 24 文化展馆（真实 GLB）
# ——————————————————————————————————————————————

static func _build_museum(root: Node3D, e: Vector2, accent: Color, assets: Node, visual: Dictionary, facility: Dictionary) -> void:
	var scale_factor := float(visual.get("scale", 1.0))
	_asset(root, assets, "arch.research-center-01", Vector3.ZERO, 0.0, scale_factor, true, facility)
	_front_sign(root, e, 8.8, _display_text(facility), accent)
	_asset(root, assets, "furn.display-case-01", Vector3(-e.y, 0, e.x) * 3.2 + Vector3(e.x * 6.2, 0.0, e.y * 6.2), _yaw_of(-e), 1.0, false)
	_asset(root, assets, "furn.display-case-01", Vector3(-e.y, 0, e.x) * -3.2 + Vector3(e.x * 6.2, 0.0, e.y * 6.2), _yaw_of(-e), 1.0, false)
	for side in SIDES:
		_box(root, Vector3(0.10, 3.0, 1.5), Vector3(-e.y, 0, e.x) * (side * 5.0) + Vector3(e.x * 6.5, 3.4, e.y * 6.5), Palette.teal(), "MuseumBanner", false, _yaw_of(e))
		_box(root, Vector3(0.55, 2.4, 0.55), Vector3(-e.y, 0, e.x) * (side * 5.8) + Vector3(e.x * 7.0, 1.2, e.y * 7.0), Palette.ivory(), "MuseumColumn", true, _yaw_of(e))
	var statues: Array = []
	for i in 2:
		statues.append(_xform(Vector3(-e.y, 0, e.x) * (-2.0 + float(i) * 4.0) + Vector3(e.x * 7.6, 0.6, e.y * 7.6), 0.0, Vector3(0.8, 1.6, 0.8)))
	_multimesh(root, _cone_mesh(0.45, 1.2, 7), statues, Palette.stone(), "MuseumStatues")
	_ring(root, 5.0, 0.10, Vector3(0, 0.13, 0), accent, Color(0, 0, 0, 0), "MuseumRing")

# ——————————————————————————————————————————————
# 25 研究档案馆（真实 GLB）
# ——————————————————————————————————————————————

static func _build_archive(root: Node3D, e: Vector2, accent: Color, assets: Node, visual: Dictionary, facility: Dictionary) -> void:
	var scale_factor := float(visual.get("scale", 1.0))
	_asset(root, assets, "arch.house-01", Vector3.ZERO, 0.0, scale_factor, true, facility)
	_front_sign(root, e, 6.2, _display_text(facility), accent)
	_asset(root, assets, "furn.bookshelf-02", Vector3(-e.y, 0, e.x) * 2.4 + Vector3(e.x * 4.6, 0.0, e.y * 4.6), _yaw_of(-e), 1.0, false)
	_asset(root, assets, "furn.cabinet-02", Vector3(-e.y, 0, e.x) * -2.4 + Vector3(e.x * 4.6, 0.0, e.y * 4.6), _yaw_of(-e), 1.0, false)
	var files: Array = []
	for i in 5:
		files.append(_xform(Vector3(-e.y, 0, e.x) * (-2.1 + float(i) * 1.05) + Vector3(e.x * 4.9, 0.30, e.y * 4.9), 0.2 * float(i)))
	_multimesh_boxes(root, Vector3(0.62, 0.42, 0.45), files, Palette.ivory(), "ArchiveFileBoxes")
	_box_emissive(root, Vector3(0.32, 0.42, 0.32), Vector3(-e.x * 4.6, 2.8, -e.y * 4.6), Palette.gold_light(), accent, "ArchiveLamp")

# ——————————————————————————————————————————————
# 26 瞭望塔
# ——————————————————————————————————————————————

static func _build_lookout(root: Node3D, e: Vector2, accent: Color) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 1.0, 0, -e.y * 1.0)
	var leg_mesh := BoxMesh.new()
	leg_mesh.size = Vector3(0.30, 9.0, 0.30)
	var legs: Array = []
	for sx in [-1.0, 1.0]:
		for sz in [-1.0, 1.0]:
			legs.append(_xform(center + Vector3(-e.y, 0, e.x) * (sx * 1.7) + Vector3(e.x, 0, e.y) * (sz * 1.7) + Vector3(0, 4.5, 0), yaw))
	_multimesh(root, leg_mesh, legs, Palette.wood_dark(), "LookoutLegs")
	var braces: Array = []
	for level in 3:
		var y := 1.8 + float(level) * 2.6
		for side in SIDES:
			braces.append(_xform(center + Vector3(-e.y, 0, e.x) * (side * 1.6) + Vector3(0, y, 0), yaw, Vector3(0.1, 1.0, 1.0)))
			braces.append(_xform(center + Vector3(e.x, 0, e.y) * (side * 1.6) + Vector3(0, y, 0), yaw, Vector3(1.0, 1.0, 0.1)))
	_multimesh_boxes(root, Vector3(3.5, 0.12, 0.12), braces, Palette.wood(), "LookoutBraces")
	_box(root, Vector3(4.2, 0.28, 4.2), center + Vector3(0, 5.4, 0), Palette.wood(), "LookoutPlatform", true, yaw)
	_box(root, Vector3(4.6, 0.24, 4.6), center + Vector3(0, 8.4, 0), Palette.wood(), "LookoutTopDeck", true, yaw)
	var rail_posts: Array = []
	var rail_bars: Array = []
	for i in 8:
		var t := -1.0 + float(i % 4) / 1.5
		var side := -1.0 if i < 4 else 1.0
		rail_posts.append(_xform(center + Vector3(t * 2.0, 8.95, side * 2.0), yaw))
		if i % 4 < 3:
			rail_bars.append(_xform(center + Vector3((t + 0.5) * 2.0, 9.35, side * 2.0), yaw))
	_multimesh_boxes(root, Vector3(0.12, 0.9, 0.12), rail_posts, Palette.wood_dark(), "LookoutRailPosts")
	_multimesh_boxes(root, Vector3(1.4, 0.10, 0.08), rail_bars, Palette.wood(), "LookoutRailBars")
	_box_rot(root, Vector3(4.9, 0.16, 3.0), center + Vector3(0, 10.1, 0), Vector3(deg_to_rad(-22.0), yaw, 0.0), Palette.roof_teal(), "LookoutRoofA", false)
	_box_rot(root, Vector3(4.9, 0.16, 3.0), center + Vector3(0, 10.1, 0), Vector3(deg_to_rad(22.0), yaw, 0.0), Palette.roof_teal(), "LookoutRoofB", false)
	_box(root, Vector3(5.0, 0.14, 0.20), center + Vector3(0, 10.62, 0), accent, "LookoutRidge", false, yaw)
	var rungs: Array = []
	for i in 9:
		rungs.append(_xform(center + Vector3(e.x * 2.05, 0.7 + float(i) * 0.85, e.y * 2.05), yaw))
	_multimesh_boxes(root, Vector3(0.11, 0.10, 1.1), rungs, Palette.wood(), "LookoutLadderRungs")
	_box(root, Vector3(0.14, 8.0, 0.14), center + Vector3(e.x * 2.05, 4.0, e.y * 2.05) + Vector3(-e.y, 0, e.x) * 0.55, Palette.wood_dark(), "LookoutLadderRail", false, yaw)
	_box(root, Vector3(0.14, 8.0, 0.14), center + Vector3(e.x * 2.05, 4.0, e.y * 2.05) - Vector3(-e.y, 0, e.x) * 0.55, Palette.wood_dark(), "LookoutLadderRail", false, yaw)
	_cyl(root, 0.18, 0.24, 1.4, center + Vector3(e.x * 0.8, 9.25, e.y * 0.8), Palette.gold(), "LookoutScope", 10, false)
	_box_emissive(root, Vector3(0.20, 0.20, 0.12), center + Vector3(e.x * 1.5, 9.5, e.y * 1.5), Palette.teal_light(), accent, "LookoutScopeLens", yaw)
	_box(root, Vector3(0.08, 2.6, 0.08), center + Vector3(-e.x * 1.8, 11.4, -e.y * 1.8), Palette.wood_dark(), "LookoutFlagpole", false, yaw)
	_box(root, Vector3(0.06, 1.2, 1.6), center + Vector3(-e.x * 1.8, 12.1, -e.y * 1.8) + Vector3(-e.y, 0, e.x) * 0.8, accent, "LookoutFlag", false, yaw)

# ——————————————————————————————————————————————
# 27 交易商店
# ——————————————————————————————————————————————

static func _build_shop(root: Node3D, e: Vector2, accent: Color, facility: Dictionary) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 0.8, 0, -e.y * 0.8)
	_box(root, Vector3(5.2, 0.20, 3.4), center + Vector3(0, 0.10, 0), Palette.wood(), "ShopFloor", false, yaw)
	for side in SIDES:
		_box(root, Vector3(0.22, 3.2, 0.22), center + Vector3(-e.y, 0, e.x) * (side * 2.2) + Vector3(-e.x * 1.2, 1.6, -e.y * 1.2), Palette.wood_dark(), "ShopPost", true, yaw)
		_box(root, Vector3(0.22, 3.2, 0.22), center + Vector3(-e.y, 0, e.x) * (side * 2.2) + Vector3(e.x * 1.2, 1.6, e.y * 1.2), Palette.wood_dark(), "ShopPost", true, yaw)
	_box_rot(root, Vector3(5.4, 0.16, 3.2), center + Vector3(0, 3.35, 0), Vector3(deg_to_rad(-12.0), yaw, 0.0), Palette.ivory(), "ShopAwningA", false)
	_box_rot(root, Vector3(5.4, 0.16, 3.2), center + Vector3(0, 3.35, 0), Vector3(deg_to_rad(12.0), yaw, 0.0), accent, "ShopAwningB", false)
	_box(root, Vector3(3.8, 1.05, 0.65), center + Vector3(e.x * 2.3, 0.62, e.y * 2.3), Palette.wood(), "ShopCounter", true, yaw)
	_box(root, Vector3(4.0, 0.12, 0.85), center + Vector3(e.x * 2.3, 1.22, e.y * 2.3), Palette.ivory_light(), "ShopCounterTop", false, yaw)
	var goods: Array = []
	var goods_mesh := BoxMesh.new()
	goods_mesh.size = Vector3(0.36, 0.36, 0.36)
	for i in 5:
		goods.append(_xform(center + Vector3(-e.y, 0, e.x) * (-1.4 + float(i) * 0.7) + Vector3(e.x * 2.35, 1.42, e.y * 2.35), float(i) * 0.3, Vector3(1.0, 0.7 + float(i % 3) * 0.5, 1.0)))
	_multimesh(root, goods_mesh, goods, accent, "ShopGoods")
	var shelves: Array = []
	for i in 4:
		shelves.append(_xform(center + Vector3(-e.y, 0, e.x) * (-1.8 + float(i) * 1.2) + Vector3(-e.x * 1.6, 1.4 + float(i % 2) * 0.7, -e.y * 1.6), yaw))
	_multimesh_boxes(root, Vector3(0.85, 0.10, 0.55), shelves, Palette.wood_dark(), "ShopShelves")
	_box(root, Vector3(0.9, 0.8, 0.8), center + Vector3(-e.x * 2.4, 0.40, -e.y * 2.4), Palette.wood(), "ShopCrate", true, yaw)
	_box(root, Vector3(0.22, 2.2, 0.22), center + Vector3(e.x * 3.2, 1.1, e.y * 3.2), Palette.wood_dark(), "ShopSignPost", false, yaw)
	_box(root, Vector3(1.6, 0.8, 0.12), center + Vector3(e.x * 3.2, 2.0, e.y * 3.2), Palette.gold(), "ShopSign", false, yaw)
	_label(root, _display_text(facility), center + Vector3(e.x * 3.2, 2.02, e.y * 3.2) + Vector3(e.x * 0.09, 0, e.y * 0.09), Palette.ink(), 34, 0.010, yaw, false)
	_vertical_ring(root, 0.55, 0.08, center + Vector3(e.x * 3.2, 2.85, e.y * 3.2), Palette.gold_light(), yaw, "ShopCoin")
	_box_emissive(root, Vector3(0.26, 0.36, 0.26), center + Vector3(-e.y, 0, e.x) * 2.3 + Vector3(0, 2.6, 0), Palette.gold_light(), accent, "ShopLantern")

# ——————————————————————————————————————————————
# 28 港口驿站
# ——————————————————————————————————————————————

static func _build_harbor(root: Node3D, e: Vector2, accent: Color, facility: Dictionary) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 0.8, 0, -e.y * 0.8)
	_box(root, Vector3(7.2, 0.20, 4.2), center + Vector3(0, 0.10, 0), Palette.wood(), "HarborDock", false, yaw)
	var piles: Array = []
	for sx in [-1.0, 1.0]:
		for sz in [-1.0, 1.0]:
			piles.append(_xform(center + Vector3(-e.y, 0, e.x) * (sx * 3.0) + Vector3(e.x, 0, e.y) * (sz * 1.7) + Vector3(0, -0.55, 0), yaw))
	_multimesh_boxes(root, Vector3(0.30, 1.5, 0.30), piles, Palette.wood_dark(), "HarborPiles")
	var bollards: Array = []
	for i in 4:
		bollards.append(_xform(center + Vector3(-e.y, 0, e.x) * (-2.6 + float(i) * 1.7) + Vector3(e.x, 0, e.y) * 1.9 + Vector3(0, 0.45, 0), yaw))
	var bollard_mesh := CylinderMesh.new()
	bollard_mesh.top_radius = 0.16
	bollard_mesh.bottom_radius = 0.22
	bollard_mesh.height = 0.9
	bollard_mesh.radial_segments = 8
	_multimesh(root, bollard_mesh, bollards, Palette.stone_dark(), "HarborBollards")

	var crane := center + Vector3(-e.x * 2.6, 0, -e.y * 2.6)
	_box(root, Vector3(0.45, 5.4, 0.45), crane + Vector3(0, 2.7, 0), Palette.stone_dark(), "HarborCranePost", true, yaw)
	_box_rot(root, Vector3(0.30, 0.30, 4.2), crane + Vector3(e.x * 1.7, 5.0, e.y * 1.7), Vector3(0.0, yaw, deg_to_rad(-12.0)), Palette.gold(), "HarborCraneBoom", false)
	_box(root, Vector3(0.06, 2.0, 0.06), crane + Vector3(e.x * 3.4, 3.8, e.y * 3.4), Palette.ink(), "HarborCraneCable", false, yaw)
	_box(root, Vector3(0.55, 0.45, 0.55), crane + Vector3(e.x * 3.4, 2.75, e.y * 3.4), accent, "HarborCraneHook", false, yaw)

	var crates: Array = []
	for i in 5:
		crates.append(_xform(center + Vector3(-e.y, 0, e.x) * (-2.0 + float(i % 3) * 0.85) + Vector3(-e.x * 2.2, 0.35 + float(i / 3) * 0.7, -e.y * 2.2), 0.2 * float(i), Vector3(0.9, 0.9, 0.9)))
	_multimesh_boxes(root, Vector3(0.85, 0.68, 0.85), crates, Palette.wood(), "HarborCrates")
	var barrels: Array = []
	for i in 3:
		barrels.append(_xform(center + Vector3(-e.y, 0, e.x) * (1.4 + float(i) * 0.65) + Vector3(-e.x * 1.8, 0.42, -e.y * 1.8), yaw))
	var barrel_mesh := CylinderMesh.new()
	barrel_mesh.top_radius = 0.30
	barrel_mesh.bottom_radius = 0.34
	barrel_mesh.height = 0.82
	barrel_mesh.radial_segments = 10
	_multimesh(root, barrel_mesh, barrels, Palette.wood_dark(), "HarborBarrels")

	var boat := center + Vector3(e.x * 4.2, 0, e.y * 4.2)
	_box_rot(root, Vector3(1.6, 0.55, 4.4), boat + Vector3(-0.45, 0.30, 0), Vector3(0.0, yaw, deg_to_rad(18.0)), Palette.wood_dark(), "HarborBoatHullA", false)
	_box_rot(root, Vector3(1.6, 0.55, 4.4), boat + Vector3(0.45, 0.30, 0), Vector3(0.0, yaw, deg_to_rad(-18.0)), Palette.wood(), "HarborBoatHullB", false)
	_box(root, Vector3(0.12, 3.4, 0.12), boat + Vector3(0, 2.0, 0), Palette.wood_dark(), "HarborBoatMast", false, yaw)
	_box_rot(root, Vector3(0.08, 2.2, 1.8), boat + Vector3(e.y * 0.8, 2.6, -e.x * 0.8), Vector3(0.0, yaw, 0.0), Palette.ivory_light(), "HarborBoatSail", false)
	var buoys: Array = []
	for i in 2:
		buoys.append(_xform(center + Vector3(-e.y, 0, e.x) * (-3.8 + float(i) * 7.6) + Vector3(e.x * 4.8, 0.10, e.y * 4.8)))
	_multimesh(root, _sphere_mesh(0.30), buoys, accent, "HarborBuoys")
	_box(root, Vector3(0.18, 2.8, 0.18), center + Vector3(-e.y,0,e.x)*3.12 + Vector3(e.x * 3.0, 1.4, e.y * 3.0), Palette.wood_dark(), "HarborSignPost", false, yaw)
	_box(root, Vector3(2.0, 0.8, 0.12), center + Vector3(-e.y,0,e.x)*3.12 + Vector3(e.x * 3.0, 2.5, e.y * 3.0), Palette.ivory(), "HarborSign", false, yaw)
	_label(root, _display_text(facility), center + Vector3(-e.y,0,e.x)*3.12 + Vector3(e.x * 3.0, 2.52, e.y * 3.0) + Vector3(e.x * 0.09, 0, e.y * 0.09), Palette.ink(), 34, 0.010, yaw, false)

# ——————————————————————————————————————————————
# 29 物资仓库
# ——————————————————————————————————————————————

static func _build_warehouse(root: Node3D, e: Vector2, accent: Color, facility: Dictionary) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 1.4, 0, -e.y * 1.4)
	_box(root, Vector3(8.4, 0.25, 6.2), center + Vector3(0, 0.125, 0), Palette.stone(), "WarehouseFloor", false, yaw)
	_box(root, Vector3(8.4, 4.2, 0.30), center + Vector3(-e.x * 2.8, 2.3, -e.y * 2.8), Palette.wood(), "WarehouseBackWall", true, yaw)
	for side in SIDES:
		_box(root, Vector3(0.30, 4.2, 5.2), center + Vector3(-e.x * 2.8, 2.3, -e.y * 2.8) + Vector3(-e.y, 0, e.x) * (side * 4.05), Palette.wood(), "WarehouseSideWall", true, yaw)
		_box(root, Vector3(0.30, 4.2, 0.30), center + Vector3(e.x * 2.7, 2.3, e.y * 2.7) + Vector3(-e.y, 0, e.x) * (side * 4.05), Palette.wood_dark(), "WarehouseFrontPost", true, yaw)
	_box_rot(root, Vector3(9.2, 0.20, 4.0), center + Vector3(0, 4.55, 0), Vector3(deg_to_rad(-20.0), yaw, 0.0), Palette.roof_deep(), "WarehouseRoofA", false)
	_box_rot(root, Vector3(9.2, 0.20, 4.0), center + Vector3(0, 4.55, 0), Vector3(deg_to_rad(20.0), yaw, 0.0), Palette.roof_teal(), "WarehouseRoofB", false)
	_box(root, Vector3(9.2, 0.14, 0.20), center + Vector3(0, 5.05, 0), accent, "WarehouseRidge", false, yaw)
	_box(root, Vector3(4.2, 2.8, 0.16), center + Vector3(e.x * 2.68, 1.65, e.y * 2.68), Palette.stone_dark(), "WarehouseRollDoor", false, yaw)
	for i in 5:
		_box(root, Vector3(3.6, 0.06, 0.20), center + Vector3(e.x * 2.64, 0.62 + float(i) * 0.45, e.y * 2.64), accent, "WarehouseDoorSlat", false, yaw)
	_box(root, Vector3(6.0, 0.35, 2.0), center + Vector3(e.x * 3.8, 0.18, e.y * 3.8), Palette.stone_dark(), "WarehouseLoadingDock", false, yaw)
	_box_rot(root, Vector3(3.2, 0.25, 2.0), center + Vector3(e.x * 5.4, 0.45, e.y * 5.4), Vector3(0.0, yaw, deg_to_rad(-10.0)), Palette.wood(), "WarehouseRamp", false)
	var crates: Array = []
	for i in 8:
		var row := i / 4
		var col := i % 4
		crates.append(_xform(center + Vector3(-e.y, 0, e.x) * (-2.0 + float(col) * 1.1) + Vector3(-e.x * 1.6, 0.36 + float(row) * 0.72, -e.y * 1.6), 0.0, Vector3(0.95, 0.95, 0.95)))
	_multimesh_boxes(root, Vector3(0.95, 0.72, 0.95), crates, Palette.wood(), "WarehouseCrates")
	var pallets: Array = []
	for i in 3:
		pallets.append(_xform(center + Vector3(-e.y, 0, e.x) * (1.3 + float(i) * 0.75) + Vector3(e.x * 2.0, 0.10, e.y * 2.0), yaw))
	_multimesh_boxes(root, Vector3(1.0, 0.10, 1.0), pallets, Palette.wood_dark(), "WarehousePallets")
	_box(root, Vector3(1.5, 0.8, 0.8), center + Vector3(-e.x * 3.6, 0.5, -e.y * 3.6), Palette.teal_dark(), "WarehouseCart", true, yaw)
	_box(root, Vector3(0.20, 2.6, 0.20), center + Vector3(-e.y,0,e.x)*3.12 + Vector3(e.x * 4.4, 1.3, e.y * 4.4), Palette.wood_dark(), "WarehouseSignPost", false, yaw)
	_box(root, Vector3(2.4, 0.8, 0.12), center + Vector3(-e.y,0,e.x)*3.12 + Vector3(e.x * 4.4, 2.4, e.y * 4.4), Palette.ivory(), "WarehouseSign", false, yaw)
	_label(root, _display_text(facility), center + Vector3(-e.y,0,e.x)*3.12 + Vector3(e.x * 4.4, 2.42, e.y * 4.4) + Vector3(e.x * 0.09, 0, e.y * 0.09), Palette.ink(), 34, 0.010, yaw, false)

# ——————————————————————————————————————————————
# 30 交互工坊
# ——————————————————————————————————————————————

static func _build_maker_space(root: Node3D, e: Vector2, accent: Color) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 0.8, 0, -e.y * 0.8)
	for sx in [-1.0, 1.0]:
		for sz in [-1.0, 1.0]:
			_box(root, Vector3(0.24, 4.2, 0.24), center + Vector3(-e.y, 0, e.x) * (sx * 2.8) + Vector3(e.x, 0, e.y) * (sz * 2.2) + Vector3(0, 2.1, 0), Palette.wood_dark(), "MakerPost", true, yaw)
	_box(root, Vector3(6.4, 0.20, 5.2), center + Vector3(0, 4.28, 0), Palette.roof_teal(), "MakerRoof", false, yaw)
	_box(root, Vector3(6.6, 0.14, 5.4), center + Vector3(0, 4.48, 0), accent, "MakerRoofTrim", false, yaw)
	_box(root, Vector3(3.8, 0.18, 1.5), center + Vector3(-e.y, 0, e.x) * 1.2 + Vector3(0, 1.0, 0), Palette.wood(), "MakerTable", true, yaw)
	for i in 4:
		_box(root, Vector3(0.16, 0.9, 0.16), center + Vector3(-e.y, 0, e.x) * 1.2 + Vector3(-e.y, 0, e.x) * (-1.5 + float(i % 2) * 3.0) + Vector3(e.x, 0, e.y) * (float(i / 2) * 1.1 - 0.55) + Vector3(0, 0.45, 0), Palette.wood_dark(), "MakerTableLeg", false, yaw)
	var tools: Array = []
	for i in 6:
		tools.append(_xform(center + Vector3(-e.y, 0, e.x) * (-1.6 + float(i) * 0.62) + Vector3(-e.x * 2.5, 2.2, -e.y * 2.5), 0.2 * float(i), Vector3(0.5, 0.8 + float(i % 2) * 0.4, 0.5)))
	_multimesh_boxes(root, Vector3(0.14, 0.60, 0.10), tools, Palette.stone_dark(), "MakerTools")

	var printer := center + Vector3(e.x * 2.0, 0, e.y * 2.0)
	_box(root, Vector3(1.3, 1.7, 1.2), printer + Vector3(0, 0.85, 0), Palette.stone_dark(), "MakerPrinterBase", true, yaw)
	_box_emissive(root, Vector3(1.0, 1.1, 0.08), printer + Vector3(e.x * 0.63, 1.05, e.y * 0.63), Palette.teal_light(), accent, "MakerPrinterGlass", yaw)
	_box(root, Vector3(0.9, 0.10, 0.8), printer + Vector3(0, 1.35, 0), Palette.gold(), "MakerPrinterBed", false, yaw)
	_box(root, Vector3(0.10, 0.55, 0.10), printer + Vector3(0, 1.65, 0), Palette.ink(), "MakerPrinterHead", false, yaw)
	var bins: Array = []
	for i in 4:
		bins.append(_xform(center + Vector3(-e.y, 0, e.x) * (-1.8 + float(i) * 0.8) + Vector3(e.x * 2.6, 0.36, e.y * 2.6), 0.0, Vector3(0.7, 0.7, 0.7)))
	_multimesh_boxes(root, Vector3(0.62, 0.58, 0.62), bins, accent, "MakerBins")
	_box(root, Vector3(2.6, 1.7, 0.4), center + Vector3(-e.x * 2.6, 0.85, -e.y * 2.6), Palette.wood(), "MakerDisplayShelf", true, yaw)
	var displays: Array = []
	for i in 5:
		displays.append(_xform(center + Vector3(-e.y, 0, e.x) * (-1.0 + float(i) * 0.5) + Vector3(-e.x * 2.38, 1.25 + float(i % 2) * 0.5, -e.y * 2.38), 0.0, Vector3(0.6, 0.7, 0.6)))
	_multimesh(root, _sphere_mesh(0.18), displays, Palette.gold_light(), "MakerDisplays")

# ——————————————————————————————————————————————
# 31 矿山探险区
# ——————————————————————————————————————————————

static func _build_mine(root: Node3D, e: Vector2, accent: Color) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 1.6, 0, -e.y * 1.6)
	var rock_mesh := BoxMesh.new()
	rock_mesh.size = Vector3(2.2, 2.0, 2.0)
	var rocks: Array = []
	for i in 8:
		var angle := float(i) * 1.7
		rocks.append(_xform(center + Vector3(cos(angle), 0, sin(angle)) * (2.2 + float(i % 3) * 0.9) + Vector3(0, 0.8 + float(i % 3) * 0.5, 0), angle, Vector3(1.0 + float(i % 2) * 0.5, 0.8 + float(i % 3) * 0.4, 1.0), Vector3(0.10, angle, 0.12)))
	_multimesh(root, rock_mesh, rocks, Palette.stone_dark(), "MineRocks")
	_box(root, Vector3(4.6, 4.0, 3.2), center + Vector3(-e.x * 1.0, 2.0, -e.y * 1.0), Palette.ink(), "MineTunnelVoid", false, yaw)
	for side in SIDES:
		_box(root, Vector3(0.45, 4.0, 0.45), center + Vector3(-e.y, 0, e.x) * (side * 2.4) + Vector3(e.x * 1.4, 2.0, e.y * 1.4), Palette.wood_dark(), "MinePost", true, yaw)
	_box(root, Vector3(5.4, 0.45, 0.45), center + Vector3(e.x * 1.4, 4.0, e.y * 1.4), Palette.wood_dark(), "MineLintel", true, yaw)
	_box(root, Vector3(5.8, 0.18, 0.55), center + Vector3(e.x * 1.4, 4.28, e.y * 1.4), accent, "MineLintelCap", false, yaw)
	for side in SIDES:
		_box(root, Vector3(0.20, 3.8, 0.20), center + Vector3(-e.y, 0, e.x) * (side * 2.0) + Vector3(-e.x * 1.0, 1.9, -e.y * 1.0), Palette.wood(), "MineSupport", true, yaw)
	_box(root, Vector3(3.6, 0.20, 0.85), center + Vector3(-e.x * 1.0, 3.9, -e.y * 1.0), Palette.wood(), "MineSupportBeam", false, yaw)

	var rail_y := 0.12
	for side in SIDES:
		_box(root, Vector3(0.10, 0.10, 7.0), center + Vector3(-e.y, 0, e.x) * (side * 0.55) + Vector3(e.x * 5.2, rail_y, e.y * 5.2), Palette.stone_dark(), "MineRail", false, yaw)
	var sleepers: Array = []
	for i in 7:
		sleepers.append(_xform(center + Vector3(e.x * (2.0 + float(i) * 0.9), rail_y - 0.03, e.y * (2.0 + float(i) * 0.9)), yaw))
	_multimesh_boxes(root, Vector3(1.45, 0.08, 0.24), sleepers, Palette.wood_dark(), "MineSleepers")
	var cart := center + Vector3(e.x * 4.2, 0, e.y * 4.2)
	_box(root, Vector3(1.15, 0.55, 1.5), cart + Vector3(0, 0.50, 0), Palette.stone_dark(), "MineCart", true, yaw)
	_box(root, Vector3(1.0, 0.18, 1.35), cart + Vector3(0, 0.78, 0), Palette.ink(), "MineCartLoad", false, yaw)
	var wheels: Array = []
	for side in SIDES:
		wheels.append(_xform(cart + Vector3(-e.y, 0, e.x) * (side * 0.56) + Vector3(0, 0.24, 0), yaw, Vector3.ONE, Vector3(deg_to_rad(90.0), 0.0, 0.0)))
	_multimesh(root, _cylinder_mesh(0.22, 0.22, 0.14, 10), wheels, Palette.ink(), "MineCartWheels")
	_crystal_cluster(root, center + Vector3(-e.y, 0, e.x) * 3.8 + Vector3(e.x * 0.5, 0, e.y * 0.5), 5, 1.8, accent, "MineCrystals")
	_box_emissive(root, Vector3(0.22, 0.30, 0.22), center + Vector3(e.x * 3.6, 2.6, e.y * 3.6), Palette.gold_light(), Color(0.95, 0.55, 0.20), "MineLantern")

# ——————————————————————————————————————————————
# 32 火山研究区
# ——————————————————————————————————————————————

static func _build_volcano_station(root: Node3D, e: Vector2, accent: Color) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 1.0, 0, -e.y * 1.0)
	_cyl(root, 4.0, 4.3, 0.45, center + Vector3(0, 0.22, 0), Palette.stone_dark(), "VolcanoPlatform", 20, true)
	_ring(root, 3.5, 0.10, center + Vector3(0, 0.47, 0), accent, accent, "VolcanoHeatRing")
	var vents: Array = []
	for i in 4:
		var angle := float(i) * TAU / 4.0
		vents.append(_xform(center + Vector3(cos(angle) * 2.5, 0.50, sin(angle) * 2.5), 0.0))
	var vent_mesh := CylinderMesh.new()
	vent_mesh.top_radius = 0.55
	vent_mesh.bottom_radius = 0.75
	vent_mesh.height = 0.35
	vent_mesh.radial_segments = 8
	_multimesh(root, vent_mesh, vents, Palette.ink(), "VolcanoVents")
	var glows: Array = []
	for i in 4:
		var angle := float(i) * TAU / 4.0
		glows.append(_xform(center + Vector3(cos(angle) * 2.5, 0.55, sin(angle) * 2.5), 0.0, Vector3(0.8, 0.2, 0.8)))
	var glow_mesh := CylinderMesh.new()
	glow_mesh.top_radius = 0.45
	glow_mesh.bottom_radius = 0.45
	glow_mesh.height = 0.12
	glow_mesh.radial_segments = 8
	_multimesh(root, glow_mesh, glows, Palette.gold_light(), "VolcanoGlow", Color(0.95, 0.38, 0.12))

	var dome := MeshInstance3D.new()
	dome.name = "VolcanoDome"
	var sphere := SphereMesh.new()
	sphere.radius = 2.2
	sphere.height = 4.4
	sphere.radial_segments = 14
	sphere.rings = 7
	dome.mesh = sphere
	dome.position = center + Vector3(-e.x * 1.3, 1.0, -e.y * 1.3)
	dome.scale = Vector3(1.0, 0.68, 1.0)
	dome.material_override = Palette.material(Color("#4A413B"))
	root.add_child(dome)
	# 穹顶径向加强肋：近距离不再是一整块黑球。
	for rib_index in 6:
		var rib_angle := float(rib_index) * TAU / 6.0
		var rib_pos := center + Vector3(-e.x * 1.3, 1.62, -e.y * 1.3) + Vector3(cos(rib_angle) * 1.92, 0.0, sin(rib_angle) * 1.92)
		_box_rot(root, Vector3(0.11, 1.35, 0.11), rib_pos, Vector3(0.0, rib_angle, 0.0), Color("#5B4F47"), "VolcanoDomeRib")
	for band in [[1.70, 1.85, Color("#D05B32")], [2.02, 1.58, Color("#2A2422")], [2.28, 1.14, Color("#2A2422")]]:
		_ring(root, float(band[1]), 0.07, center + Vector3(-e.x * 1.3, float(band[0]), -e.y * 1.3), band[2], band[2], "VolcanoDomeRing")
	# 平台边缘的铆钉，补一点工业细节。
	for i in 12:
		var ba := float(i) * TAU / 12.0
		_sphere(root, 0.09, center + Vector3(cos(ba) * 4.18, 0.52, sin(ba) * 4.18), Palette.stone_dark(), "VolcanoRivet")
	_box(root, Vector3(0.5, 2.0, 0.5), center + Vector3(-e.x * 2.8, 1.0, -e.y * 2.8), Palette.stone_dark(), "VolcanoDoor", false, yaw)

	var crane := center + Vector3(e.x * 2.4, 0, e.y * 2.4)
	_box(root, Vector3(0.35, 4.6, 0.35), crane + Vector3(0, 2.3, 0), Palette.stone_dark(), "VolcanoCranePost", true, yaw)
	_box_rot(root, Vector3(0.26, 0.26, 3.4), crane + Vector3(e.x * 1.4, 4.2, e.y * 1.4), Vector3(0.0, yaw, deg_to_rad(-16.0)), Palette.gold(), "VolcanoCraneBoom", false)
	_box(root, Vector3(0.06, 1.6, 0.06), crane + Vector3(e.x * 2.8, 3.2, e.y * 2.8), Palette.ink(), "VolcanoCraneCable", false, yaw)
	_cyl(root, 0.22, 0.28, 0.55, crane + Vector3(e.x * 2.8, 2.2, e.y * 2.8), accent, "VolcanoSampler", 8, false)
	_box(root, Vector3(1.4, 1.2, 0.6), center + Vector3(-e.y, 0, e.x) * 3.1 + Vector3(0, 0.6, 0), Palette.teal_dark(), "VolcanoConsole", true, yaw)
	_box_emissive(root, Vector3(1.0, 0.42, 0.06), center + Vector3(-e.y, 0, e.x) * 3.2 + Vector3(0, 1.0, 0), Palette.teal_light(), accent, "VolcanoScreen", yaw)
	for i in 5:
		var angle := deg_to_rad(200.0 + float(i) * 35.0)
		_box(root, Vector3(0.14, 1.8, 0.14), center + Vector3(cos(angle) * 3.9, 1.15, sin(angle) * 3.9), Palette.stone_dark(), "VolcanoRailPost", false, yaw)

# ——————————————————————————————————————————————
# 33 能源晶矿
# ——————————————————————————————————————————————

static func _build_crystal_mine(root: Node3D, e: Vector2, accent: Color) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 1.2, 0, -e.y * 1.2)
	_crystal_cluster(root, center, 12, 5.5, Palette.teal_light(), "CrystalMineCluster")
	_crystal_cluster(root, center + Vector3(e.x * 2.4, 0, e.y * 2.4), 6, 2.8, accent, "CrystalMineShards")
	_cyl(root, 4.0, 4.4, 0.35, center + Vector3(0, 0.18, 0), Palette.stone_dark(), "CrystalMineBase", 18, true)
	_ring(root, 3.5, 0.10, center + Vector3(0, 0.38, 0), accent, accent, "CrystalMineRing")

	var rig := center + Vector3(-e.x * 2.6, 0, -e.y * 2.6)
	for side in SIDES:
		_box(root, Vector3(0.45, 4.2, 0.45), rig + Vector3(-e.y, 0, e.x) * (side * 1.6) + Vector3(0, 2.1, 0), Palette.stone_dark(), "CrystalRigPost", true, yaw)
	_box(root, Vector3(4.0, 0.40, 0.45), rig + Vector3(0, 4.2, 0), Palette.gold(), "CrystalRigBeam", false, yaw)
	_box(root, Vector3(0.50, 1.2, 0.50), rig + Vector3(0, 3.4, 0), accent, "CrystalDrill", false, yaw)
	_box(root, Vector3(0.18, 1.0, 0.18), rig + Vector3(0, 2.4, 0), Palette.ink(), "CrystalDrillShaft", false, yaw)
	var cart := center + Vector3(e.x * 3.6, 0, e.y * 3.6)
	_box(root, Vector3(1.2, 0.65, 1.6), cart + Vector3(0, 0.45, 0), Palette.stone_dark(), "CrystalCart", true, yaw)
	_box(root, Vector3(0.95, 0.30, 1.3), cart + Vector3(0, 0.82, 0), Palette.teal_light(), "CrystalCartLoad", false, yaw)
	var wheels: Array = []
	for side in SIDES:
		wheels.append(_xform(cart + Vector3(-e.y, 0, e.x) * (side * 0.58) + Vector3(0, 0.22, 0), yaw, Vector3.ONE, Vector3(deg_to_rad(90.0), 0.0, 0.0)))
	_multimesh(root, _cylinder_mesh(0.22, 0.22, 0.14, 10), wheels, Palette.ink(), "CrystalCartWheels")
	var veins: Array = []
	for i in 8:
		var angle := float(i) * 1.6
		veins.append(_xform(center + Vector3(cos(angle), 0, sin(angle)) * (2.0 + float(i % 3) * 0.7) + Vector3(0, 0.55, 0), angle, Vector3(0.7, 0.7, 0.7), Vector3(0.0, 0.0, 0.4)))
	_multimesh(root, _cone_mesh(0.25, 1.1, 5), veins, Palette.teal_light(), "CrystalVeins")
	_box_emissive(root, Vector3(0.30, 0.45, 0.30), center + Vector3(e.x * 2.0, 3.6, e.y * 2.0), Palette.teal_light(), accent, "CrystalBeacon")

# ——————————————————————————————————————————————
# 34 地下洞穴口
# ——————————————————————————————————————————————

static func _build_cave_mouth(root: Node3D, e: Vector2, accent: Color, facility: Dictionary) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 1.4, 0, -e.y * 1.4)
	var rock_mesh := BoxMesh.new()
	rock_mesh.size = Vector3(2.0, 1.7, 1.8)
	var arch_rocks: Array = []
	for i in 9:
		var t := float(i) / 8.0
		var angle := lerpf(-1.55, 1.55, t)
		var r := 3.2
		var h := 2.4 + cos(angle * 1.2) * 2.3
		arch_rocks.append(_xform(center + Vector3(cos(angle) * r, h * 0.5, sin(angle) * r * 0.35) + Vector3(0, 0, 0), 0.0, Vector3(1.0, 0.8 + cos(angle) * 0.35, 1.0), Vector3(0.2 * sin(angle), 0.0, 0.0)))
	_multimesh(root, rock_mesh, arch_rocks, Palette.stone_dark(), "CaveRockArch")
	_box(root, Vector3(4.0, 3.4, 1.2), center + Vector3(-e.x * 0.4, 1.7, -e.y * 0.4), Palette.ink(), "CaveVoid", false, yaw)
	# 石砌门洞：两侧逐层叠石 + 过梁 + 压顶，替代“黑盒子”轮廓。
	for side in SIDES:
		for level in 3:
			var jp := center + Vector3(-e.x * 0.4, 0.55 + float(level) * 0.95, -e.y * 0.4) + Vector3(-e.y, 0, e.x) * (side * 2.08) + Vector3(e.x, 0, e.y) * 0.62
			_box(root, Vector3(0.46, 0.92, 0.58), jp, Palette.stone_dark(), "CaveJamb", false, yaw)
	for i in 3:
		var lp := center + Vector3(-e.x * 0.4, 3.26, -e.y * 0.4) + Vector3(-e.y, 0, e.x) * ((float(i) - 1.0) * 1.46) + Vector3(e.x, 0, e.y) * 0.62
		_box(root, Vector3(1.44, 0.52, 0.60), lp, Palette.stone(), "CaveLintel", false, yaw)
	_box(root, Vector3(4.9, 0.34, 0.72), center + Vector3(-e.x * 0.4, 3.62, -e.y * 0.4) + Vector3(e.x, 0, e.y) * 0.62, Palette.stone_dark(), "CaveLintelCap", false, yaw)
	_box(root, Vector3(4.8, 0.18, 1.0), center + Vector3(-e.x * 0.4, 0.09, -e.y * 0.4) + Vector3(e.x, 0, e.y) * 0.75, Palette.stone(), "CaveThreshold", false, yaw)
	for side in SIDES:
		_box(root, Vector3(0.40, 3.4, 0.40), center + Vector3(-e.y, 0, e.x) * (side * 1.9) + Vector3(e.x * 1.6, 1.7, e.y * 1.6), Palette.wood_dark(), "CaveTimber", true, yaw)
	_box(root, Vector3(4.4, 0.40, 0.40), center + Vector3(e.x * 1.6, 3.5, e.y * 1.6), Palette.wood_dark(), "CaveTimberBeam", true, yaw)
	_box(root, Vector3(4.8, 0.16, 0.50), center + Vector3(e.x * 1.6, 3.76, e.y * 1.6), accent, "CaveTimberCap", false, yaw)
	for side in SIDES:
		_box(root, Vector3(0.10, 0.10, 5.2), center + Vector3(-e.y, 0, e.x) * (side * 0.55) + Vector3(e.x * 4.0, 0.12, e.y * 4.0), Palette.stone_dark(), "CaveRail", false, yaw)
	var sleepers: Array = []
	for i in 5:
		sleepers.append(_xform(center + Vector3(e.x * (2.0 + float(i) * 0.9), 0.09, e.y * (2.0 + float(i) * 0.9)), yaw))
	_multimesh_boxes(root, Vector3(1.4, 0.08, 0.22), sleepers, Palette.wood_dark(), "CaveSleepers")
	_crystal_cluster(root, center + Vector3(-e.y, 0, e.x) * 1.3, 5, 1.6, Palette.teal_light(), "CaveCrystals")
	var lanterns: Array = []
	for side in SIDES:
		lanterns.append(_xform(center + Vector3(-e.y, 0, e.x) * (side * 2.8) + Vector3(e.x * 2.2, 2.6, e.y * 2.2)))
	_multimesh(root, _sphere_mesh(0.20), lanterns, Palette.gold_light(), "CaveLanterns", Color(0.95, 0.62, 0.22))
	_box(root, Vector3(0.16, 2.0, 0.16), center + Vector3(e.x * 3.6, 1.0, e.y * 3.6), Palette.wood_dark(), "CaveWarningPost", false, yaw)
	_box(root, Vector3(1.4, 0.7, 0.10), center + Vector3(e.x * 3.6, 1.9, e.y * 3.6), Palette.gold(), "CaveWarningSign", false, yaw)
	_label(root, _display_text(facility), center + Vector3(e.x * 3.6, 1.92, e.y * 3.6) + Vector3(e.x * 0.08, 0, e.y * 0.08), Palette.ink(), 30, 0.010, yaw, false)

# ——————————————————————————————————————————————
# 35 知识之树（世界地标，高度 > 18m）
# ——————————————————————————————————————————————

static func _build_knowledge_tree(root: Node3D, _e: Vector2, accent: Color) -> void:
	var base := Vector3(0, 0, 0)
	_cyl(root, 7.5, 8.2, 0.55, base + Vector3(0, 0.28, 0), Palette.stone(), "TreeRootPlatform", 28, false)
	_ring(root, 7.1, 0.14, base + Vector3(0, 0.58, 0), accent, accent, "TreeRootRing")
	for i in 6:
		var angle := float(i) * TAU / 6.0
		var p := base + Vector3(cos(angle) * 3.0, 0.55, sin(angle) * 3.0)
		_box_between(root, p, p + Vector3(cos(angle) * 4.6, -0.35, sin(angle) * 4.6), 1.05, Palette.wood_dark(), "TreeRoot", false)
	_cyl(root, 2.1, 3.4, 14.0, base + Vector3(0, 7.35, 0), Palette.wood_dark(), "TreeTrunk", 14, true)
	_cyl(root, 1.55, 2.15, 4.2, base + Vector3(0, 16.4, 0), Palette.wood(), "TreeUpperTrunk", 12, false)
	for i in 5:
		var angle := float(i) * TAU / 5.0
		var p := base + Vector3(cos(angle) * 2.4, 11.5, sin(angle) * 2.4)
		_box_between(root, p, p + Vector3(cos(angle) * 4.4, 3.1, sin(angle) * 4.4), 1.15, Palette.wood_dark(), "TreeBranch", false)

	var canopy_mesh := SphereMesh.new()
	canopy_mesh.radius = 4.0
	canopy_mesh.height = 8.0
	canopy_mesh.radial_segments = 14
	canopy_mesh.rings = 7
	var canopy: Array = []
	var canopy_spots := [
		Vector3(0, 20.0, 0), Vector3(4.0, 18.0, 1.0), Vector3(-4.2, 18.5, -0.6),
		Vector3(1.2, 17.6, 4.0), Vector3(-1.0, 18.2, -4.2), Vector3(3.0, 21.0, -2.8),
		Vector3(-3.0, 21.2, 2.6)
	]
	for i in canopy_spots.size():
		var s := 0.72 + float(i % 3) * 0.16
		canopy.append(_xform(canopy_spots[i], float(i), Vector3(s, s * 0.9, s)))
	_multimesh(root, canopy_mesh, canopy, Palette.lawn_dark(), "TreeCanopy")
	var canopy_light: Array = []
	for i in 5:
		var angle := float(i) * TAU / 5.0
		canopy_light.append(_xform(Vector3(cos(angle) * 3.6, 16.0 + float(i % 2) * 1.2, sin(angle) * 3.6), angle, Vector3(0.55, 0.55, 0.55)))
	_multimesh(root, canopy_mesh, canopy_light, Palette.lawn(), "TreeCanopyLight")

	var runes: Array = []
	for i in 10:
		var angle := float(i) * TAU / 10.0
		var y := 4.0 + float(i % 4) * 3.2
		var r := 2.8 + float(i % 2) * 0.35
		runes.append(_xform(base + Vector3(cos(angle) * r, y, sin(angle) * r), -angle + PI * 0.5, Vector3(0.7, 0.7, 0.7)))
	_multimesh_boxes(root, Vector3(0.32, 0.58, 0.05), runes, Palette.gold_light(), "TreeRunes")
	_box_emissive(root, Vector3(1.4, 0.5, 0.5), base + Vector3(0, 26.0, 0), Palette.gold_light(), accent, "TreeCrownGlow")

	var lanterns: Array = []
	for i in 6:
		var angle := float(i) * TAU / 6.0
		lanterns.append(_xform(base + Vector3(cos(angle) * 5.0, 13.0 + float(i % 3) * 1.1, sin(angle) * 5.0), 0.0, Vector3(0.7, 0.7, 0.7)))
	_multimesh(root, _sphere_mesh(0.24), lanterns, Palette.gold_light(), "TreeLanterns", accent)
	var root_lights: Array = []
	for i in 8:
		var angle := float(i) * TAU / 8.0
		root_lights.append(_xform(base + Vector3(cos(angle) * 6.4, 0.65, sin(angle) * 6.4), 0.0, Vector3(0.5, 0.5, 0.5)))
	_multimesh(root, _sphere_mesh(0.18), root_lights, accent, "TreeRootLights", accent)

# ——————————————————————————————————————————————
# 36 飞艇
# ——————————————————————————————————————————————

static func _build_airship(root: Node3D, e: Vector2, accent: Color, facility: Dictionary) -> void:
	var yaw := _yaw_of(e)
	var center := Vector3(-e.x * 0.8, 0, -e.y * 0.8)
	_cyl(root, 6.0, 6.4, 0.35, center + Vector3(0, 0.18, 0), Palette.stone_dark(), "AirshipPad", 26, true)
	_ring(root, 5.5, 0.12, center + Vector3(0, 0.38, 0), accent, accent, "AirshipPadRing")
	var pad_posts: Array = []
	for i in 8:
		var angle := float(i) * TAU / 8.0
		pad_posts.append(_xform(center + Vector3(cos(angle) * 5.4, 0.85, sin(angle) * 5.4), 0.0))
	_multimesh(root, _cylinder_mesh(0.16, 0.22, 1.4, 8), pad_posts, Palette.stone_dark(), "AirshipPadPosts")

	var mast := center + Vector3(-e.y, 0, e.x) * 4.8
	_cyl(root, 0.55, 0.85, 11.0, mast + Vector3(0, 5.5, 0), Palette.stone_dark(), "AirshipMooringMast", 10, true)
	_box(root, Vector3(3.6, 0.28, 0.28), mast + Vector3(0, 10.2, 0), Palette.gold(), "AirshipMastArm", false, yaw)
	_box(root, Vector3(0.16, 1.2, 0.16), mast + Vector3(0, 11.0, 0), accent, "AirshipMastLight", false, yaw)
	_box_emissive(root, Vector3(0.38, 0.38, 0.38), mast + Vector3(0, 11.65, 0), Palette.gold_light(), accent, "AirshipMastBeacon")

	var balloon_center := center + Vector3(-e.x * 0.4, 10.2, -e.y * 0.4)
	var balloon := MeshInstance3D.new()
	balloon.name = "AirshipBalloon"
	var sphere := SphereMesh.new()
	sphere.radius = 4.0
	sphere.height = 8.0
	sphere.radial_segments = 24
	sphere.rings = 12
	balloon.mesh = sphere
	balloon.position = balloon_center
	balloon.scale = Vector3(1.05, 0.82, 2.15)
	balloon.material_override = Palette.material(Palette.ivory())
	root.add_child(balloon)
	var band_mesh := TorusMesh.new()
	band_mesh.inner_radius = 3.8
	band_mesh.outer_radius = 3.95
	band_mesh.rings = 24
	band_mesh.ring_segments = 5
	var bands: Array = []
	for i in 3:
		bands.append(_xform(balloon_center + Vector3(0, 0, -4.2 + float(i) * 4.2), 0.0, Vector3(1.0, 0.86, 1.0), Vector3(deg_to_rad(90.0), 0.0, 0.0)))
	_multimesh(root, band_mesh, bands, accent, "AirshipBands")
	_box(root, Vector3(0.18, 1.8, 4.6), balloon_center + Vector3(0, 3.2, 0), Palette.ivory_light(), "AirshipTopFin", false, yaw)

	var gondola := balloon_center + Vector3(0, -5.5, 0)
	_box(root, Vector3(2.4, 1.15, 5.0), gondola, Palette.wood_dark(), "AirshipGondola", true, yaw)
	_box(root, Vector3(2.0, 0.85, 2.4), gondola + Vector3(0, 0.72, -0.5), Palette.wood(), "AirshipCabin", false, yaw)
	_box_emissive(root, Vector3(1.45, 0.55, 0.06), gondola + Vector3(e.x * 0.0, 0.92, 1.22), Palette.teal_light(), accent, "AirshipWindow", yaw)
	for side in SIDES:
		_box(root, Vector3(0.12, 0.12, 4.6), gondola + Vector3(-e.y, 0, e.x) * (side * 1.25) + Vector3(0, 0.55, 0), Palette.gold(), "AirshipRail", false, yaw)
	var ropes: Array = []
	for i in 4:
		var offset := Vector3(-e.y, 0, e.x) * (float(i % 2) * 1.8 - 0.9) + Vector3(0, 0, -1.6 + float(i / 2) * 3.2)
		ropes.append(_xform(balloon_center + offset + Vector3(0, -3.4, 0), yaw, Vector3(1.0, 1.0, 1.0)))
	_multimesh_boxes(root, Vector3(0.05, 2.4, 0.05), ropes, Palette.wood_dark(), "AirshipRopes")

	for side in SIDES:
		var nacelle := gondola + Vector3(-e.y, 0, e.x) * (side * 1.55) + Vector3(0, 0.1, -2.2)
		_box(root, Vector3(0.45, 0.45, 0.9), nacelle, Palette.stone_dark(), "AirshipNacelle", false, yaw)
		var blades: Array = []
		for i in 3:
			blades.append(_xform(nacelle + Vector3(-e.y, 0, e.x) * (side * 0.45), float(i) * TAU / 3.0, Vector3(0.25, 1.0, 1.0), Vector3(0.0, 0.0, deg_to_rad(90.0))))
		_multimesh_boxes(root, Vector3(0.10, 1.1, 0.18), blades, accent, "AirshipPropeller")
	_box(root, Vector3(0.12, 2.2, 2.0), balloon_center + Vector3(0, -2.0, -6.4), Palette.gold(), "AirshipTailFin", false, yaw)
	_box(root, Vector3(2.2, 1.6, 0.12), balloon_center + Vector3(0, -2.2, -6.35), Palette.ivory_light(), "AirshipTailFinSide", false, yaw)
	_box(root, Vector3(0.10, 1.8, 0.10), center + Vector3(-e.y,0,e.x)*3.12 + Vector3(e.x * 4.0, 1.4, e.y * 4.0), Palette.wood_dark(), "AirshipSignPost", false, yaw)
	_box(root, Vector3(2.2, 0.8, 0.12), center + Vector3(-e.y,0,e.x)*3.12 + Vector3(e.x * 4.0, 2.45, e.y * 4.0), Palette.ivory(), "AirshipSign", false, yaw)
	_label(root, _display_text(facility), center + Vector3(-e.y,0,e.x)*3.12 + Vector3(e.x * 4.0, 2.47, e.y * 4.0) + Vector3(e.x * 0.09, 0, e.y * 0.09), Palette.ink(), 34, 0.010, yaw, false)
	# 飞艇是世界地标，但不应在中央枢纽出生视角里遮住半个画面；整体缩放。
	root.scale = Vector3(0.78, 0.78, 0.78)

# ——————————————————————————————————————————————
# 兜底与网格工具
# ——————————————————————————————————————————————

static func _build_default(root: Node3D, e: Vector2, accent: Color) -> void:
	var yaw := _yaw_of(e)
	_box(root, Vector3(4.4, 2.6, 3.6), Vector3(-e.x * 1.0, 1.3, -e.y * 1.0), Palette.ivory(), "DefaultHall", true, yaw)
	_box_rot(root, Vector3(5.2, 0.16, 2.4), Vector3(-e.x * 1.0, 2.9, -e.y * 1.0), Vector3(deg_to_rad(-18.0), yaw, 0.0), Palette.roof_teal(), "DefaultRoofA", false)
	_box_rot(root, Vector3(5.2, 0.16, 2.4), Vector3(-e.x * 1.0, 2.9, -e.y * 1.0), Vector3(deg_to_rad(18.0), yaw, 0.0), Palette.roof_teal(), "DefaultRoofB", false)
	_box(root, Vector3(1.4, 2.0, 0.25), Vector3(e.x * 1.3, 1.0, e.y * 1.3), Palette.wood_dark(), "DefaultDoor", false, yaw)
	_box_emissive(root, Vector3(0.8, 0.55, 0.06), Vector3(-e.x * 1.0, 1.8, -e.y * 1.0) + Vector3(e.x * 1.82, 0, e.y * 1.82), Palette.teal_light(), accent, "DefaultWindow", yaw)
	_box(root, Vector3(1.1, 0.75, 0.9), Vector3(-e.y * 2.1, 0.38, e.x * 2.1), Palette.wood(), "DefaultCrate", true, yaw)

static func _cone_mesh(radius: float, height: float, segments: int = 8) -> CylinderMesh:
	var mesh := CylinderMesh.new()
	mesh.top_radius = 0.0
	mesh.bottom_radius = radius
	mesh.height = height
	mesh.radial_segments = segments
	return mesh

static func _cylinder_mesh(top_radius: float, bottom_radius: float, height: float, segments: int = 8) -> CylinderMesh:
	var mesh := CylinderMesh.new()
	mesh.top_radius = top_radius
	mesh.bottom_radius = bottom_radius
	mesh.height = height
	mesh.radial_segments = segments
	return mesh

static func _sphere_mesh(radius: float) -> SphereMesh:
	var mesh := SphereMesh.new()
	mesh.radius = radius
	mesh.height = radius * 2.0
	mesh.radial_segments = 10
	mesh.rings = 5
	return mesh
