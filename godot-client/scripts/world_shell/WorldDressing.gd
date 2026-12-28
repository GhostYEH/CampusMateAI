class_name ShellWorldDressing
extends RefCounted
## WorldDressing — 非设施环境内容：探索点实体、路标、长椅、货箱、花箱、
## 旗帜、矿车、冰晶、陶罐、营地火堆。让固定世界不只有 36 个交互点。

static var _font: Font = null

static func build_exploration_prop(root: Node3D, point: Dictionary) -> void:
	var position_value: Array = point.get("position", [0, 0, 0])
	var pos := Vector3(float(position_value[0]), float(position_value[1]), float(position_value[2]))
	var kind := str(point.get("kind", "lore"))
	match kind:
		"chest":
			_box(root, Vector3(1.25, 0.65, 0.85), pos + Vector3(0, 0.34, 0), Palette.wood(), "LoreChest", 0.0)
			_box(root, Vector3(1.32, 0.22, 0.92), pos + Vector3(0, 0.74, 0), Palette.wood_dark(), "LoreChestLid", 0.0)
			_box(root, Vector3(1.38, 0.08, 0.10), pos + Vector3(0, 0.77, 0), Palette.gold(), "LoreChestBand", 0.0)
			_box(root, Vector3(0.16, 0.22, 0.12), pos + Vector3(0, 0.72, 0.48), Palette.gold_light(), "LoreChestLock", 0.0)
		"viewpoint":
			_cyl(root, 1.5, 1.7, 0.25, pos + Vector3(0, 0.13, 0), Palette.stone(), "LoreViewDeck", 12)
			_cyl(root, 0.08, 0.12, 1.4, pos + Vector3(0.9, 0.95, 0), Palette.wood_dark(), "LoreViewPost", 6)
			_cyl(root, 0.18, 0.24, 1.7, pos + Vector3(0.9, 1.75, 0), Palette.gold(), "LoreTelescope", 10)
			_box(root, Vector3(0.08, 1.3, 0.08), pos + Vector3(-0.9, 0.8, 0), Palette.wood_dark(), "LoreFlagPole", 0.0)
			_box(root, Vector3(1.1, 0.55, 0.04), pos + Vector3(-0.35, 1.25, 0), Palette.teal_light(), "LoreFlag", 0.0)
		"camp":
			for index in 6:
				var angle := TAU * float(index) / 6.0
				_cyl(root, 0.18, 0.24, 0.28, pos + Vector3(cos(angle) * 1.1, 0.14, sin(angle) * 1.1), Palette.stone(), "LoreCampStone", 6)
			_cyl(root, 0.10, 0.14, 1.3, pos + Vector3(-0.4, 0.3, 0), Palette.wood_dark(), "LoreCampLog", 6)
			_cyl(root, 0.10, 0.14, 1.3, pos + Vector3(0.4, 0.3, 0), Palette.wood_dark(), "LoreCampLog", 6)
			_box_emissive(root, Vector3(0.38, 0.4, 0.38), pos + Vector3(0, 0.42, 0), Palette.gold_light(), Palette.gold_light(), "LoreCampFire")
		"ruin":
			_cyl(root, 0.42, 0.52, 1.8, pos + Vector3(-0.5, 0.9, 0), Palette.stone(), "LoreBrokenColumn", 8)
			_box(root, Vector3(0.8, 0.5, 1.1), pos + Vector3(0.7, 0.25, 0.2), Palette.stone_dark(), "LoreFallenBlock", 0.3)
			_box_emissive(root, Vector3(0.32, 0.3, 0.05), pos + Vector3(-0.5, 1.35, 0.46), Palette.ink(), Palette.teal_light(), "LoreRune")
		"terminal":
			_cyl(root, 0.7, 0.85, 0.25, pos + Vector3(0, 0.13, 0), Palette.stone_dark(), "LoreTerminalBase", 10)
			_box(root, Vector3(0.75, 0.9, 0.28), pos + Vector3(0, 0.75, 0), Palette.ink(), "LoreTerminal", 0.0)
			_box_emissive(root, Vector3(0.55, 0.42, 0.05), pos + Vector3(0, 0.82, 0.15), Palette.teal_light(), Palette.teal_light(), "LoreTerminalScreen")
		_:
			_cyl(root, 1.0, 1.2, 0.22, pos + Vector3(0, 0.11, 0), Palette.stone(), "LoreBase", 10)
			_box(root, Vector3(0.55, 1.45, 0.40), pos + Vector3(0, 0.84, 0), Palette.stone_dark(), "LoreStele", 0.0)
			_box_emissive(root, Vector3(0.30, 0.55, 0.05), pos + Vector3(0, 0.95, 0.22), Palette.ink(), Palette.teal_light(), "LoreRune")

static func dress_island(root: Node3D, island: Dictionary, blockers: Array, path_segments: Array, shell: Dictionary, _assets: Node) -> void:
	if bool(island.get("enclosed", false)):
		return
	_font = _get_font()
	var island_id := str(island.get("islandId", ""))
	var top_y := float(island.get("topY", 0.0))
	var rng := RandomNumberGenerator.new()
	rng.seed = hash(island_id + "|shell-dressing-v2")
	var center_value: Array = island.get("center", [0, 0, 0])
	var center := Vector3(float(center_value[0]), top_y, float(center_value[2]))
	# 世界 XZ 尺度由 shell 数据下发，所有按设计坐标写死的道具都必须跟着缩放。
	var xz := float(shell.get("worldScale", {}).get("xz", 3.24))
	# 岛名路标
	var arrival_value: Array = island.get("arrival", [center.x, top_y, center.z])
	var sign_pos := Vector3(float(arrival_value[0]) + 2.8, top_y, float(arrival_value[2]) + 2.2)
	if _is_clear(sign_pos, blockers, 2.8) and not _near_road(sign_pos, path_segments, 1.2):
		_build_signpost(root, island, shell, sign_pos, blockers)
	# 街道家具：主/次干道双侧长椅与花箱交替，形成连续的步行街带。
	var street_segments: Array = []
	for path_value in shell.get("paths", []):
		if typeof(path_value) != TYPE_DICTIONARY:
			continue
		var path: Dictionary = path_value
		if str(path.get("islandId", "")) != island_id:
			continue
		var path_kind := str(path.get("kind", "secondary"))
		if path_kind != "main" and path_kind != "secondary":
			continue
		var points: Array = path.get("points", [])
		for point_index in range(0, maxi(points.size() - 1, 0)):
			street_segments.append({
				"a": _vec2(points[point_index]),
				"b": _vec2(points[point_index + 1]),
				"width": float(path.get("width", 3.0)),
				"kind": path_kind,
			})
	var furniture_count := 0
	for segment in street_segments:
		if furniture_count >= 10:
			break
		var a: Vector2 = segment["a"]
		var b: Vector2 = segment["b"]
		var direction := b - a
		if direction.length() < 8.0:
			continue
		var perpendicular := Vector2(-direction.y, direction.x).normalized()
		var spacing := 36.0 if str(segment["kind"]) == "main" else 48.0
		var slots := int(floor(direction.length() / spacing))
		for slot in slots:
			for side in [-1.0, 1.0]:
				if furniture_count >= 10:
					break
				var t := (float(slot) + 0.6) / float(maxi(slots, 1))
				var point := a + direction * t + perpendicular * float(side) * (float(segment["width"]) * 0.5 + 3.6)
				var spot := Vector3(point.x, top_y, point.y)
				if _near_road(spot, path_segments, 1.4):
					continue
				if not _is_clear(spot, blockers, 1.8):
					continue
				if furniture_count % 3 == 2:
					_build_planter(root, spot)
					blockers.append({"position": spot, "radius": 1.1, "kind": "planter"})
				else:
					_build_bench(root, spot, atan2(direction.x, direction.y) + PI * 0.5)
					blockers.append({"position": spot, "radius": 1.2, "kind": "bench"})
				furniture_count += 1
	# 设施周边货箱 / 花箱
	for facility_value in shell.get("facilities", []):
		if typeof(facility_value) != TYPE_DICTIONARY:
			continue
		var facility: Dictionary = facility_value
		if str(facility.get("islandId", "")) != island_id:
			continue
		var kind := str(facility.get("visual", {}).get("kind", ""))
		var fp: Array = facility.get("position", [0, 0, 0])
		var facility_pos := Vector3(float(fp[0]), float(fp[1]), float(fp[2]))
		if ["shop", "harbor", "warehouse", "workshop", "mine", "maker-space"].has(kind):
			var radius := float(facility.get("visual", {}).get("blockRadius", 5.0))
			for side in [-1.0, 1.0]:
				var angle: float = atan2(float(fp[2]) - center.z, float(fp[0]) - center.x) + float(side) * 0.9
				var crate_pos := facility_pos + Vector3(cos(angle), 0, sin(angle)) * (radius + 3.4)
				if _near_road(crate_pos, path_segments, 1.0):
					continue
				if _is_clear(crate_pos, blockers, 1.2):
					_build_crate(root, crate_pos, rng)
					blockers.append({"position": crate_pos, "radius": 1.1, "kind": "crate"})
		if ["greenhouse", "library", "biology-bench", "lab"].has(kind):
			var radius := float(facility.get("visual", {}).get("blockRadius", 5.0))
			for side in [-1.0, 1.0]:
				var planter_pos := facility_pos + Vector3(side * (radius + 3.0), 0, 3.0)
				if _near_road(planter_pos, path_segments, 1.0):
					continue
				if _is_clear(planter_pos, blockers, 1.2):
					_build_planter(root, planter_pos)
					blockers.append({"position": planter_pos, "radius": 1.0, "kind": "planter"})
		if kind == "ruins" or kind == "museum":
			var urn_radius := float(facility.get("visual", {}).get("blockRadius", 5.0)) + 3.2
			for index in 3:
				var urn_pos := facility_pos + Vector3(cos(float(index) * 2.1) * urn_radius, 0, sin(float(index) * 2.1) * urn_radius)
				if _near_road(urn_pos, path_segments, 0.9):
					continue
				if _is_clear(urn_pos, blockers, 1.0):
					_build_urn(root, urn_pos)
	# 中央广场旗帜
	if island_id == "island.central":
		var plaza_value: Array = [0, top_y, 8.7]
		for facility_value in shell.get("facilities", []):
			if typeof(facility_value) == TYPE_DICTIONARY and int(facility_value.get("index", 0)) == 2:
				plaza_value = facility_value.get("position", plaza_value)
				break
		for index in 4:
			var angle := TAU * float(index) / 4.0 + PI * 0.25
			var banner_pos := Vector3(float(plaza_value[0]) + cos(angle) * 12.0, top_y, float(plaza_value[2]) + sin(angle) * 12.0)
			if _near_road(banner_pos, path_segments, 1.1):
				continue
			if _is_clear(banner_pos, blockers, 1.2):
				_build_banner(root, banner_pos, angle + PI)
	# 矿区矿车
	if island_id == "island.volcano":
		_build_ore_cart(root, Vector3(-69 * xz, top_y, -16 * xz), 0.7)
	# 雪山冰晶
	if island_id == "island.snow":
		for index in 4:
			var angle := 0.8 + float(index) * 1.2
			_build_ice_crystal(root, Vector3(18 * xz + cos(angle) * 7.0 * xz / 1.45, top_y, -54 * xz + sin(angle) * 6.0 * xz / 1.45))
	# 中央市集：广场东侧的三座小摊，填补空旷草地
	if island_id == "island.central":
		var stall_specs := [
			[Vector3(31.0 * xz, top_y, 8.0 * xz), 0.5, Palette.gold()],
			[Vector3(35.0 * xz, top_y, 15.0 * xz), -0.4, Palette.teal()],
			[Vector3(27.0 * xz, top_y, 22.0 * xz), 0.9, Color("#B8653A")],
		]
		for stall_value in stall_specs:
			var stall_pos: Vector3 = stall_value[0]
			var stall_color: Color = stall_value[2]
			if _near_road(stall_pos, path_segments, 1.5):
				continue
			_build_market_stall(root, stall_pos, float(stall_value[1]), stall_color)
			blockers.append({"position": stall_pos, "radius": 2.0, "kind": "stall"})
	# 自然岛野外营地：帐篷 + 营火
	if island_id == "island.nature":
		_build_campfire(root, center + Vector3(-3.6, 0.0, 22.0))
		_build_tent(root, center + Vector3(-8.2, 0.0, 25.5), 0.0)
		blockers.append({"position": center + Vector3(-5.5, 0.0, 23.5), "radius": 4.5, "kind": "camp"})

static func _build_signpost(root: Node3D, island: Dictionary, shell: Dictionary, pos: Vector3, blockers: Array) -> void:
	_cyl(root, 0.12, 0.16, 2.8, pos + Vector3(0, 1.4, 0), Palette.wood_dark(), "Signpost", 6)
	_box(root, Vector3(0.10, 0.10, 0.10), pos + Vector3(0, 2.9, 0), Palette.gold(), "SignpostCap", 0.0)
	var neighbors: Array = []
	for bridge_value in shell.get("bridges", []):
		if typeof(bridge_value) != TYPE_DICTIONARY:
			continue
		if str(bridge_value.get("islandA", "")) == str(island.get("islandId", "")):
			neighbors.append(str(bridge_value.get("islandB", "")))
		elif str(bridge_value.get("islandB", "")) == str(island.get("islandId", "")):
			neighbors.append(str(bridge_value.get("islandA", "")))
	for portal_value in shell.get("portals", []):
		if typeof(portal_value) != TYPE_DICTIONARY:
			continue
		if str(portal_value.get("islandFrom", "")) == str(island.get("islandId", "")):
			neighbors.append(str(portal_value.get("islandTo", "")))
	var names: Array = [str(island.get("name", ""))]
	for neighbor_id in neighbors:
		for other in shell.get("islands", []):
			if typeof(other) == TYPE_DICTIONARY and str(other.get("islandId", "")) == neighbor_id:
				names.append(str(other.get("name", "")))
				break
	for index in mini(2, names.size()):
		var yaw := deg_to_rad(-18.0 + float(index) * 36.0) + PI * 0.5
		_box(root, Vector3(1.9, 0.42, 0.12), pos + Vector3(cos(yaw) * 0.8, 2.25 - float(index) * 0.55, sin(yaw) * 0.8), Palette.wood(), "SignBoard", yaw)
		if _font != null:
			Geo.label(root, names[index], pos + Vector3(cos(yaw) * 0.8, 2.27 - float(index) * 0.55, sin(yaw) * 0.8) + Vector3(0, 0.02, 0), Palette.ink(), _font, 22, 0.007, yaw, true)
	blockers.append({"position": pos, "radius": 1.2, "kind": "signpost"})

static func _build_bench(root: Node3D, pos: Vector3, yaw: float) -> void:
	_box(root, Vector3(2.2, 0.18, 0.65), pos + Vector3(0, 0.55, 0), Palette.wood(), "BenchSeat", yaw)
	_box(root, Vector3(2.2, 0.55, 0.14), pos + Vector3(0, 0.95, -0.30), Palette.wood_dark(), "BenchBack", yaw)
	for side in [-0.8, 0.8]:
		_box(root, Vector3(0.14, 0.55, 0.55), pos + Vector3(side, 0.28, 0), Palette.wood_dark(), "BenchLeg", yaw)

static func _build_crate(root: Node3D, pos: Vector3, rng: RandomNumberGenerator) -> void:
	var size := 0.7 + rng.randf() * 0.3
	_box(root, Vector3(size, size, size), pos + Vector3(0, size * 0.5, 0), Palette.wood(), "Crate", rng.randf() * TAU)
	_box(root, Vector3(size * 1.02, 0.10, size * 1.02), pos + Vector3(0, size * 0.82, 0), Palette.wood_dark(), "CrateBand", 0.0)
	_box(root, Vector3(size * 1.04, 0.10, size * 1.04), pos + Vector3(0, size * 0.18, 0), Palette.wood_dark(), "CrateBand", 0.0)

static func _build_planter(root: Node3D, pos: Vector3) -> void:
	_box(root, Vector3(1.3, 0.55, 0.8), pos + Vector3(0, 0.28, 0), Palette.stone(), "PlanterBox", 0.0)
	_box(root, Vector3(1.15, 0.10, 0.65), pos + Vector3(0, 0.57, 0), Color("#4A382A"), "PlanterSoil", 0.0)
	for index in 3:
		_sphere(root, 0.28, pos + Vector3(-0.35 + float(index) * 0.35, 0.78, 0), Color("#5E9450"), "PlanterBush")

static func _build_banner(root: Node3D, pos: Vector3, yaw: float) -> void:
	_cyl(root, 0.09, 0.13, 3.2, pos + Vector3(0, 1.6, 0), Palette.wood_dark(), "BannerPole", 6)
	_box(root, Vector3(0.92, 1.7, 0.06), pos + Vector3(cos(yaw) * 0.5, 2.2, sin(yaw) * 0.5), Palette.teal(), "BannerCloth", yaw)
	_box(root, Vector3(0.92, 0.20, 0.08), pos + Vector3(cos(yaw) * 0.5, 2.95, sin(yaw) * 0.5), Palette.gold(), "BannerTrim", yaw)

static func _build_urn(root: Node3D, pos: Vector3) -> void:
	_cyl(root, 0.30, 0.42, 0.85, pos + Vector3(0, 0.43, 0), Palette.stone(), "AncientUrn", 8)
	_cyl(root, 0.38, 0.30, 0.12, pos + Vector3(0, 0.88, 0), Palette.stone_dark(), "UrnRim", 8)

static func _build_ore_cart(root: Node3D, pos: Vector3, yaw: float) -> void:
	_box(root, Vector3(1.6, 0.8, 1.0), pos + Vector3(0, 0.62, 0), Palette.wood_dark(), "OreCart", yaw)
	for side in [-0.55, 0.55]:
		for front in [-0.7, 0.7]:
			_cyl(root, 0.24, 0.24, 0.12, pos + Vector3(front, 0.28, side), Palette.ink(), "OreCartWheel", 8)
	_box(root, Vector3(0.5, 0.35, 0.4), pos + Vector3(0, 1.1, 0), Color("#4A4038"), "OrePile", yaw)
	_box(root, Vector3(0.10, 0.06, 4.0), pos + Vector3(0, 0.05, 0), Palette.stone_dark(), "OreRail", yaw)

static func _build_ice_crystal(root: Node3D, pos: Vector3) -> void:
	var material := StandardMaterial3D.new()
	material.albedo_color = Color("#A8DDE8")
	material.emission_enabled = true
	material.emission = Color("#5FA8C4")
	material.emission_energy_multiplier = 0.6
	material.roughness = 0.2
	for index in 3:
		var shard := MeshInstance3D.new()
		shard.name = "IceCrystal"
		var mesh := CylinderMesh.new()
		mesh.top_radius = 0.02
		mesh.bottom_radius = 0.16 + float(index) * 0.04
		mesh.height = 0.9 + float(index) * 0.35
		mesh.radial_segments = 5
		shard.mesh = mesh
		shard.position = pos + Vector3(float(index) * 0.35 - 0.35, mesh.height * 0.45, float(index % 2) * 0.25)
		shard.rotation.z = (float(index) - 1.0) * 0.18
		shard.material_override = material
		root.add_child(shard)

static func _build_market_stall(root: Node3D, pos: Vector3, yaw: float, accent: Color) -> void:
	_box(root, Vector3(2.6, 0.95, 1.2), pos + Vector3(0, 0.48, 0), Palette.wood(), "StallCounter", yaw)
	_box(root, Vector3(2.7, 0.10, 1.25), pos + Vector3(0, 0.98, 0), Palette.wood_dark(), "StallCounterTop", yaw)
	for sx in [-1.05, 1.05]:
		for sz in [-0.5, 0.5]:
			var offset := Vector3(cos(yaw) * sx - sin(yaw) * sz, 0, sin(yaw) * sx + cos(yaw) * sz)
			_box(root, Vector3(0.12, 2.5, 0.12), pos + offset + Vector3(0, 1.25, 0), Palette.wood_dark(), "StallPost", 0.0)
	_box(root, Vector3(2.9, 0.14, 1.7), pos + Vector3(0, 2.55, 0), accent, "StallAwning", yaw)
	_box(root, Vector3(2.9, 0.12, 0.18), pos + Vector3(0, 2.4, 0.78), accent.darkened(0.2), "StallTrim", yaw)
	var goods := [Palette.gold_light(), Palette.teal_light(), Color("#D98D62")]
	for index in 3:
		_box(root, Vector3(0.36, 0.24, 0.36), pos + Vector3(-0.65 + float(index) * 0.65, 1.12, 0.2), goods[index], "StallGoods", 0.0)
	_build_crate(root, pos + Vector3(1.65, 0, 0.6), RandomNumberGenerator.new())
	if _font != null:
		Geo.label(root, "河湾集市", pos + Vector3(0, 2.9, 0), Palette.ivory_light(), _font, 26, 0.008, yaw, true)

static func _build_tent(root: Node3D, pos: Vector3, yaw: float) -> void:
	_box(root, Vector3(3.0, 0.18, 4.0), pos + Vector3(0, 0.10, 0), Palette.stone_dark(), "TentFloor", yaw)
	var left := MeshInstance3D.new()
	var left_mesh := BoxMesh.new()
	left_mesh.size = Vector3(2.4, 0.12, 4.0)
	left.mesh = left_mesh
	left.position = pos + Vector3(-0.62, 1.15, 0)
	left.rotation = Vector3(0, yaw, -0.55)
	left.material_override = Palette.material(Palette.ivory())
	root.add_child(left)
	var right := MeshInstance3D.new()
	var right_mesh := BoxMesh.new()
	right_mesh.size = Vector3(2.4, 0.12, 4.0)
	right.mesh = right_mesh
	right.position = pos + Vector3(0.62, 1.15, 0)
	right.rotation = Vector3(0, yaw, 0.55)
	right.material_override = Palette.material(Palette.ivory())
	root.add_child(right)
	_box(root, Vector3(0.9, 1.2, 0.10), pos + Vector3(0, 0.65, 2.05), Palette.ink(), "TentDoor", yaw)

static func _build_campfire(root: Node3D, pos: Vector3) -> void:
	for index in 6:
		var angle := TAU * float(index) / 6.0
		_cyl(root, 0.18, 0.22, 0.26, pos + Vector3(cos(angle) * 1.0, 0.13, sin(angle) * 1.0), Palette.stone(), "CampStone", 6)
	for index in 2:
		_cyl(root, 0.10, 0.14, 1.4, pos + Vector3(-0.35 + float(index) * 0.7, 0.35, 0), Palette.wood_dark(), "CampLog", 6)
	_box_emissive(root, Vector3(0.4, 0.5, 0.4), pos + Vector3(0, 0.48, 0), Palette.gold_light(), Palette.gold_light(), "CampFire")

static func _box(root: Node3D, size: Vector3, pos: Vector3, color: Color, node_name: String, yaw: float) -> MeshInstance3D:
	return Geo.box(root, size, pos, color, node_name, false, yaw)

static func _box_emissive(root: Node3D, size: Vector3, pos: Vector3, color: Color, emission: Color, node_name: String) -> MeshInstance3D:
	return Geo.box_emissive(root, size, pos, color, emission, node_name, 0.0)

static func _cyl(root: Node3D, top_radius: float, bottom_radius: float, height: float, pos: Vector3, color: Color, node_name: String, segments: int) -> MeshInstance3D:
	return Geo.cylinder(root, top_radius, bottom_radius, height, pos, color, node_name, segments, false)

static func _sphere(root: Node3D, radius: float, pos: Vector3, color: Color, node_name: String) -> MeshInstance3D:
	return Geo.sphere(root, radius, pos, color, node_name, false)

static func _near_road(pos: Vector3, path_segments: Array, clearance: float) -> bool:
	var point := Vector2(pos.x, pos.z)
	for segment_value in path_segments:
		if typeof(segment_value) != TYPE_DICTIONARY:
			continue
		var segment: Dictionary = segment_value
		var a: Vector2 = segment["a"]
		var b: Vector2 = segment["b"]
		var width := float(segment.get("width", 3.0))
		if _distance_point_segment(point, a, b) < width * 0.5 + clearance:
			return true
	return false


static func _distance_point_segment(point: Vector2, a: Vector2, b: Vector2) -> float:
	var ab := b - a
	var length_sq := ab.length_squared()
	if length_sq < 0.0001:
		return point.distance_to(a)
	var t := clampf((point - a).dot(ab) / length_sq, 0.0, 1.0)
	return point.distance_to(a + ab * t)


static func _is_clear(pos: Vector3, blockers: Array, clearance: float) -> bool:
	for blocker_value in blockers:
		if typeof(blocker_value) != TYPE_DICTIONARY:
			continue
		var blocker: Dictionary = blocker_value
		var p: Variant = blocker.get("position", Vector3.ZERO)
		var bp := Vector3.ZERO
		if p is Vector3:
			bp = p
		var radius := float(blocker.get("radius", 1.0))
		if Vector2(pos.x - bp.x, pos.z - bp.z).length() < radius + clearance:
			return false
	return true

static func _vec2(value: Variant) -> Vector2:
	if typeof(value) == TYPE_ARRAY and value.size() >= 2:
		return Vector2(float(value[0]), float(value[1]))
	return Vector2.ZERO

static func _get_font() -> Font:
	if _font == null:
		_font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
		if _font == null:
			_font = ThemeDB.fallback_font
	return _font
