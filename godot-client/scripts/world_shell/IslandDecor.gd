class_name ShellIslandDecor
extends RefCounted
## ShellIslandDecor — 岛屿植被、岩石、花、蘑菇、晶体、熔岩裂纹与雪堆。
## 全部使用确定性随机；避开设施、道路、桥头与湖面。草/花/小件用 MultiMesh。

const ROCKS := ["nat-rock-a", "nat-rock-b", "nat-rock-small"]
const TREES := {
	"oak": "kn-tree-oak",
	"broad": "kn-tree-detailed",
	"pine": "kn-tree-pine-tall",
	"pine-round": "nat-tree-pine-round",
	"cherry": "kn-tree-detailed",
	"small": "kn-tree-small",
}
## Kenney 树木原模型高约 1 单位，需放大约 4 倍才是 5~7m 的景观树。
const KN_TREE_SCALE := 4.4
## Kenney 商业楼原模型高约 1.3~1.7 单位，约 5.2 倍才是 8~9m 的临街楼。
const KN_BUILDING_SCALE := 5.2
const KN_TREE_GREENS := {
	"oak": Color("#4F8B3C"),
	"broad": Color("#5E9E49"),
	"pine": Color("#3E6F4C"),
	"small": Color("#74A94F"),
	"cherry": Color("#E6A3BE"),
}

static var _mesh_cache: Dictionary = {}
static var _scene_cache: Dictionary = {}
static var _crystal_mat: StandardMaterial3D = null
static var _lava_mat: StandardMaterial3D = null
static var _snow_mat: StandardMaterial3D = null
static var _tree_mat_cache: Dictionary = {}
static var _clump_mesh: SphereMesh = null
const SURFACE := preload("res://scripts/world_shell/ShellSurfaceStyle.gd")
const BUILDING_STYLE := preload("res://scripts/world_shell/ShellBuildingStyle.gd")
const GARDEN := preload("res://scripts/world_shell/GardenCampus.gd")

static func _garden_shrub(groves: Dictionary, spot: Vector2, y: float, yaw: float, size: float) -> void:
	if not groves.has("shrub"):
		groves["shrub"] = []
	groves["shrub"].append([spot.x,y-.022,spot.y,size,yaw])

static func _garden_tree(groves: Dictionary, variant: String, at: Vector3, rng: RandomNumberGenerator) -> void:
	var s := rng.randf_range(.73,1.24)
	if at.distance_to(Vector3(141,3.54,64)) < 10.:
		return
	if not groves.has(variant):
		groves[variant] = []
	groves[variant].append([at.x,at.y-.08,at.z,s,rng.randf()*TAU])

const WORKSHOP := preload("res://scripts/world_shell/WorkshopYard.gd")

static func dress_island(parent: Node3D, island: Dictionary, blockers: Array, path_segments: Array, shell: Dictionary, assets: Node = null) -> void:
	var island_id := str(island.get("islandId", ""))
	var polygon := _polygon(island.get("polygon", []))
	if polygon.size() < 3:
		return
	var top_y := float(island.get("topY", 0.0))
	var decor: Dictionary = island.get("decor", {})
	var kind := str(island.get("kind", ""))
	var palette: Dictionary = island.get("palette", {})
	var rng := RandomNumberGenerator.new()
	rng.seed = hash(island_id + "|shell-decor-v2")
	var pond: Dictionary = decor.get("pond", {})
	var pond_center := Vector2.ZERO
	var pond_radius := 0.0
	if not pond.is_empty():
		var c: Array = pond.get("center", [0, 0])
		pond_center = Vector2(float(c[0]), float(c[1]))
		pond_radius = float(pond.get("radius", 5.0))
	var root := Node3D.new()
	root.name = "Decor_" + island_id.replace(".", "_")
	parent.add_child(root)
	if kind == "workshop":
		# 三组用途建筑先占位，后面的树/花散布会绕开。
		WORKSHOP.reserve(blockers)
	# 树冠叶簇：收集后统一走 MultiMesh，避免每棵树额外 draw call。
	var clumps: Array = []

	# 地下洞穴 / 隐晶岛：晶体与蘑菇
	if str(island.get("kind", "")) == "underground" or bool(decor.get("crystals", false)):
		var landing: Array = island.get("arrival", [0, top_y, 0])
		_crystals(root, polygon, top_y, rng, 16 if kind == "crystal" else 10, Vector2(landing[0], landing[2]))
		_mushrooms_multi(root, polygon, top_y, blockers, path_segments, pond_center, pond_radius, rng, 16, 0.8)
		if kind == "underground":
			_glow_motes(root, polygon, top_y + 1.5, rng, 18, Color("#9A86E8"))
		return

	# 火山熔岩裂纹
	if bool(decor.get("lava", false)):
		_lava_cracks(root, polygon, top_y, rng, 14)

	# 雪堆
	if bool(decor.get("snowy", false)):
		_snow_mounds(root, polygon, top_y, blockers, path_segments, pond_center, pond_radius, rng, 22)

	var groves := {}
	var tree_count := int(decor.get("treeCount", 0))
	if tree_count > 0:
		var spots := _spots(polygon, tree_count, 5.4, blockers, path_segments, pond_center, pond_radius, rng, 2.0)
		for j in spots.size():
			var spot: Vector2 = spots[j]
			var variant: String = ["elm", "spruce", "maple", "maple", "elm", "blossom"][j%6]
			_garden_tree(groves,variant,Vector3(spot.x,top_y,spot.y),rng)
	var bush_count := int(decor.get("bushCount", 0))
	if bush_count > 0:
		var spots := _spots(polygon, bush_count, 1.8, blockers, path_segments, pond_center, pond_radius, rng, 1.2)
		for index in spots.size():
			_garden_shrub(groves, spots[index], top_y, rng.randf_range(0.0, TAU), rng.randf_range(.48, .79))

	var rock_count := int(decor.get("rockCount", 0))
	if rock_count > 0:
		var spots := _spots(polygon, rock_count, 1.5, blockers, path_segments, pond_center, pond_radius, rng, 1.0)
		for index in spots.size():
			var asset_id := str(ROCKS[index % ROCKS.size()])
			_instance(root, asset_id, Vector3(spots[index].x, top_y, spots[index].y), rng.randf_range(0.0, TAU), rng.randf_range(0.7, 1.6))

	var grass_count := int(decor.get("grassCount", 0))
	if grass_count > 0:
		var spots := _spots(polygon, grass_count, 0.7, blockers, path_segments, pond_center, pond_radius, rng, 0.0)
		var transforms: Array = []
		for spot in spots:
			transforms.append(_xform(Vector3(spot.x, top_y + 0.02, spot.y), rng.randf_range(0.0, TAU), Vector3.ONE * rng.randf_range(0.9, 1.7)))
		_multimesh_asset(root, "tuft", transforms, "Grass")

	var flower_count := int(decor.get("flowerCount", 0))
	if flower_count > 0:
		var spots := _spots(polygon, flower_count, 1.0, blockers, path_segments, pond_center, pond_radius, rng, 0.0)
		var buckets := [[], [], []]
		for spot in spots:
			# 每个落点生成 3~5 株，构成花丛；不再是单株散点。
			var cluster_size := rng.randi_range(4, 6)
			for index in cluster_size:
				var offset := Vector2(rng.randf_range(-0.72, 0.72), rng.randf_range(-0.72, 0.72))
				buckets[rng.randi_range(0, 2)].append({
					"pos": spot + offset,
					"yaw": rng.randf_range(0.0, TAU),
					"scale": rng.randf_range(1.15, 1.8),
				})
		for flower_index in 3:
			var bucket: Array = buckets[flower_index]
			if bucket.is_empty():
				continue
			var transforms: Array = []
			for entry in bucket:
				var point: Vector2 = entry["pos"]
				transforms.append(_xform(Vector3(point.x, top_y + 0.02, point.y), float(entry["yaw"]), Vector3.ONE * float(entry["scale"])))
			var flower_asset := str(GARDEN.FIELD_FLOWERS[flower_index])
			_multimesh_asset(root, flower_asset, transforms, "Flowers_%d" % flower_index)

	_lawn_patches(root, groves, polygon, top_y, blockers, path_segments, rng, palette, pond_center, pond_radius)
	_street_furniture(root, island_id, top_y, polygon, path_segments, blockers, rng, kind, groves)
	_edge_planting(root, groves, polygon, top_y, blockers, rng, kind)
	for species in groves:
		GARDEN._plant(root,species,groves[species])
	# 街区感：所有主岛沿主/次干道补临街建筑，避免放大后只剩几个设施漂在空草地上。
	if assets != null:
		if kind == "workshop":
			_workshop_blocks(root, island_id, top_y, polygon, path_segments, blockers, assets, decor)
		elif kind in ["hub", "science", "nature", "history", "snow"]:
			_street_rows(root, island_id, top_y, polygon, path_segments, blockers, assets, kind, 10)
			var arrival_value: Array = island.get("arrival", [])
			if arrival_value.size() >= 3:
				_arrival_blocks(root, island_id, top_y, polygon, path_segments, blockers, assets, kind, Vector2(float(arrival_value[0]), float(arrival_value[2])))

	var mushroom_count := int(decor.get("mushroomCount", 0))
	if mushroom_count > 0:
		_mushrooms_multi(root, polygon, top_y, blockers, path_segments, pond_center, pond_radius, rng, mushroom_count, 1.0)

	if bool(decor.get("arcane", false)):
		_glow_motes(root, polygon, top_y + 2.0, rng, 22, Color("#8FE3D6"))
	if not pond.is_empty():
		_reeds(root, pond_center, pond_radius, top_y, rng)

# ——————————————————————————————————————————————
# 街道元素：斑马线 / 红绿灯 / 行道树
# ——————————————————————————————————————————————

static func _lawn_patches(root: Node3D, groves: Dictionary, polygon: PackedVector2Array, top_y: float, blockers: Array, path_segments: Array, rng: RandomNumberGenerator, palette: Dictionary, pond_center: Vector2, pond_radius: float) -> void:
	# 大块草坪上的地被斑块：压扁的球体做深色草甸/苔藓，成本极低但能打散纯色平面。
	var bounds := _bounds(polygon)
	var area := bounds.size.x * bounds.size.y
	var count := clampi(int(area / 820.0), 10, 110)
	var deep := Color(str(palette.get("grassDeep", "#4C7A42")))
	var spots := _spots(polygon, count, 5.0, blockers, path_segments, pond_center, pond_radius, rng, 1.2)
	if spots.is_empty():
		return
	var transforms: Array = []
	for spot in spots:
		var width := rng.randf_range(2.4, 6.2)
		var depth := width * rng.randf_range(0.62, 1.0)
		transforms.append(Transform3D(Basis().scaled(Vector3(width, rng.randf_range(0.22, 0.4), depth)), Vector3(spot.x, top_y + 0.01, spot.y)))
		# Recheck each outer stem, preserving the seeded draws for subsequent trees.
		for shrub_index in rng.randi_range(2, 4):
			var offset := Vector2(rng.randf_range(-width * .55, width * .55), rng.randf_range(-depth * .55, depth * .55))
			var point := spot + offset
			var size := rng.randf_range(.75, 1.6) * .68
			var yaw := rng.randf_range(0.0, TAU)
			var margin := size * 1.23
			if not Geometry2D.is_point_in_polygon(point,polygon) or _distance_to_polygon_edge(point,polygon) < margin:
				continue
			if _near_blocker(point,blockers,margin) or (pond_radius > 0 and point.distance_to(pond_center) < pond_radius + margin):
				continue
			var clear := true
			for walk in path_segments:
				if walk is Dictionary and _distance_point_segment(point,walk.a,walk.b) < float(walk.get("width",3.0))*.5 + margin:
					clear = false
					break
			if clear:
				_garden_shrub(groves, point, top_y, yaw, size)
	var node := MultiMeshInstance3D.new()
	node.name = "LawnPatches"
	var multi := MultiMesh.new()
	multi.transform_format = MultiMesh.TRANSFORM_3D
	multi.mesh = _clump_sphere()
	multi.instance_count = transforms.size()
	for index in transforms.size():
		multi.set_instance_transform(index, transforms[index])
	node.multimesh = multi
	node.material_override = Palette.material(deep.darkened(0.06))
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(node)

static func _street_furniture(root: Node3D, island_id: String, top_y: float, polygon: PackedVector2Array, path_segments: Array, blockers: Array, rng: RandomNumberGenerator, kind: String, groves: Dictionary) -> void:
	# 街道绿化：主干道与次干道两侧都做“行道树 + 草带 + 花丛 + 灌木”的组合，
	# 不再是单侧每隔 16m 一棵树的稀疏排布。
	var streets: Array = []
	for segment_value in path_segments:
		if typeof(segment_value) != TYPE_DICTIONARY:
			continue
		var segment: Dictionary = segment_value
		if str(segment.get("islandId", "")) != island_id:
			continue
		var seg_kind := str(segment.get("kind", ""))
		if seg_kind != "main" and seg_kind != "secondary":
			continue
		var a: Vector2 = segment.get("a", Vector2.ZERO)
		var b: Vector2 = segment.get("b", Vector2.ZERO)
		if a.distance_to(b) < 14.0:
			continue
		# 跨桥/跨岛的路段整段不在本岛多边形内，跳过，避免树长在云海上。
		if not _segment_inside(a, b, polygon):
			continue
		streets.append(segment)
	if streets.is_empty():
		return
	streets.sort_custom(func(x, y): return (x["a"] as Vector2).distance_to(x["b"]) > (y["a"] as Vector2).distance_to(y["b"]))
	var limit := 7 if kind == "world" else 4
	var used := 0
	for segment in streets:
		if used >= limit:
			break
		_plant_street_verge(root, top_y, polygon, blockers, segment, rng, groves)
		used += 1

static func _plant_street_verge(root: Node3D, top_y: float, polygon: PackedVector2Array, blockers: Array, segment: Dictionary, rng: RandomNumberGenerator, groves: Dictionary) -> void:
	var a: Vector2 = segment["a"]
	var b: Vector2 = segment["b"]
	var width := float(segment.get("width", 3.0))
	var is_main := str(segment.get("kind", "")) == "main"
	var length := a.distance_to(b)
	var dir := (b - a).normalized()
	var cross := Vector2(-dir.y, dir.x)
	var grass_transforms: Array = []
	var flower_buckets := [[], [], []]
	# 行道树：双侧交错，每 5 个落点空一个，避免形成两堵树墙。
	var tree_spacing := 15.0 if is_main else 19.0
	var tree_count := int(floor(length / tree_spacing))
	for index in tree_count:
		var t := (float(index) + 0.5) / float(maxi(tree_count, 1))
		var point := a.lerp(b, t)
		for side_index in 2:
			if (index + side_index) % 5 == 4:
				continue
			var side := 1.0 if side_index == 0 else -1.0
			var spot := point + cross * side * (width * 0.5 + (3.6 if is_main else 3.0))
			if not Geometry2D.is_point_in_polygon(spot, polygon):
				continue
			if _distance_to_polygon_edge(spot, polygon) < 1.8:
				continue
			if _near_blocker(spot, blockers, 1.5):
				continue
			if spot.distance_to(Vector2(141,65)) < 10.:
				continue
			_garden_tree(groves,"elm" if (index+side_index)%3 == 0 else "maple",Vector3(spot.x,top_y,spot.y),rng)
	# 草带：沿人行道内侧每 2.2m 一丛，双向密铺，形成连续的绿化边。
	var grass_step := 2.2
	var grass_slots := int(floor(length / grass_step))
	for index in grass_slots:
		var t := (float(index) + 0.5) / float(maxi(grass_slots, 1))
		var point := a.lerp(b, t)
		for side_index in 2:
			var side := 1.0 if side_index == 0 else -1.0
			var spot := point + cross * side * (width * 0.5 + (2.5 if is_main else 2.0))
			spot += Vector2(rng.randf_range(-0.35, 0.35), rng.randf_range(-0.35, 0.35))
			if not Geometry2D.is_point_in_polygon(spot, polygon):
				continue
			grass_transforms.append(_xform(Vector3(spot.x, top_y + 0.02, spot.y), rng.randf_range(0.0, TAU), Vector3.ONE * rng.randf_range(0.8, 1.2)))
			if index % 5 == 2:
				grass_transforms.append(_xform(Vector3(spot.x + 0.75, top_y + 0.02, spot.y - 0.45), rng.randf_range(0.0, TAU), Vector3.ONE * rng.randf_range(0.7, 1.0)))
	# 花丛：每 ~17m 一处，左右交替，贴绿化带外缘。
	var flower_slots := int(floor(length / 17.0))
	for index in flower_slots:
		var t := (float(index) + 0.5) / float(maxi(flower_slots, 1))
		var point := a.lerp(b, t)
		var side := 1.0 if index % 2 == 0 else -1.0
		var center := point + cross * side * (width * 0.5 + (3.0 if is_main else 2.4))
		if not Geometry2D.is_point_in_polygon(center, polygon):
			continue
		if _near_blocker(center, blockers, 1.0):
			continue
		for flower_index in rng.randi_range(5, 8):
			var spot := center + Vector2(rng.randf_range(-1.1, 1.1), rng.randf_range(-1.1, 1.1))
			if not Geometry2D.is_point_in_polygon(spot, polygon):
				continue
			(flower_buckets[rng.randi_range(0, 2)] as Array).append(_xform(Vector3(spot.x, top_y + 0.02, spot.y), rng.randf_range(0.0, TAU), Vector3.ONE * rng.randf_range(1.05, 1.6)))
	# 灌木：每 ~26m 一处，单侧，填补树与花之间的空档。
	var bush_slots := int(floor(length / 26.0))
	for index in bush_slots:
		var t := (float(index) + 0.5) / float(maxi(bush_slots, 1))
		var point := a.lerp(b, t)
		var side := -1.0 if index % 2 == 0 else 1.0
		var spot := point + cross * side * (width * 0.5 + (4.0 if is_main else 3.3))
		if not Geometry2D.is_point_in_polygon(spot, polygon):
			continue
		if _distance_to_polygon_edge(spot, polygon) < 1.2:
			continue
		if _near_blocker(spot, blockers, 1.2):
			continue
		_garden_shrub(groves, spot, top_y, rng.randf_range(0.0, TAU), rng.randf_range(.58, .83))
	# Cull after jitter to keep the random stream for adjacent trees stable.
	var walks := blockers.filter(func(b): return b.get("kind", "") == "walk")
	if not walks.is_empty():
		grass_transforms = grass_transforms.filter(func(xf: Transform3D):
			return not _near_blocker(Vector2(xf.origin.x, xf.origin.z), walks, .45))
	if not grass_transforms.is_empty():
		_multimesh_asset(root, "tuft", grass_transforms, "StreetGrass")
	for flower_index in 3:
		var bucket: Array = flower_buckets[flower_index]
		if bucket.is_empty():
			continue
		var flower_asset := str(GARDEN.FIELD_FLOWERS[flower_index])
		_multimesh_asset(root, flower_asset, bucket, "StreetFlowers_%d" % flower_index)

# ——————————————————————————————————————————————
# 岛缘绿化：沿海岸线内侧一圈灌木、草与针叶树，压住硬边
# ——————————————————————————————————————————————

static func _edge_planting(root: Node3D, groves: Dictionary, polygon: PackedVector2Array, top_y: float, blockers: Array, rng: RandomNumberGenerator, kind: String) -> void:
	if kind == "underground" or kind == "crystal" or kind == "cave":
		return
	var center := _poly_center(polygon)
	var transforms: Array = []
	var bush_count := 0
	for edge_index in polygon.size():
		var a := polygon[edge_index]
		var b := polygon[(edge_index + 1) % polygon.size()]
		var length := a.distance_to(b)
		if length < 1.0:
			continue
		var steps := int(floor(length / 4.5))
		var dir := (b - a).normalized()
		var inward := Vector2(-dir.y, dir.x)
		if inward.dot(center - a) < 0.0:
			inward = -inward
		for step in steps:
			var t := (float(step) + 0.5) / float(maxi(steps, 1))
			var point := a.lerp(b, t)
			var spot := point + inward * rng.randf_range(1.5, 3.8)
			if _near_blocker(spot, blockers, 1.0):
				continue
			transforms.append(_xform(Vector3(spot.x, top_y + 0.02, spot.y), rng.randf_range(0.0, TAU), Vector3.ONE * rng.randf_range(0.85, 1.3)))
			if step % 4 == 1 and bush_count < 48:
				_garden_shrub(groves, spot, top_y, rng.randf_range(0.0, TAU), rng.randf_range(.48,.68))
				bush_count += 1
			elif step % 11 == 3 and bush_count < 48:
				var ridge_asset := str(TREES.get("pine", "nat-tree-pine"))
				var ridge_scale := rng.randf_range(0.85, 1.05)
				if ridge_asset.begins_with("kn-"):
					ridge_scale *= KN_TREE_SCALE
				var ridge_tree := _instance(root, ridge_asset, Vector3(spot.x, top_y, spot.y), rng.randf_range(0.0, TAU), ridge_scale)
				if ridge_asset.begins_with("kn-"):
					_kn_finish(ridge_tree, KN_TREE_GREENS["pine"])
				bush_count += 1
	if not transforms.is_empty():
		_multimesh_asset(root, "tuft", transforms, "EdgeGrass")

# ——————————————————————————————————————————————
# 工坊街区：沿环路外侧补建筑、门前铺装与支路
# ——————————————————————————————————————————————

static func _workshop_blocks(root: Node3D, island_id: String, top_y: float, polygon: PackedVector2Array, path_segments: Array, blockers: Array, assets: Node, decor: Dictionary) -> void:
	if island_id == "island.workshop":
		# 重复临街民居改为三组用途建筑（装配车间 / 机器人测试区 / 水边仓库）。
		WORKSHOP.build(root, top_y, blockers)
		print("[District] ", island_id, " workshop groups=3")
		return
	if assets == null:
		return
	# 设计数据里给了明确的临街建筑排布，就按图纸建，不再用网格乱放。
	var explicit: Variant = decor.get("districtBuildings", [])
	if typeof(explicit) == TYPE_ARRAY and not (explicit as Array).is_empty():
		var built := 0
		for plot in explicit.size():
			if plot % 3 == 1:
				continue
			var entry_value: Variant = explicit[plot]
			if typeof(entry_value) != TYPE_ARRAY or (entry_value as Array).size() < 4:
				continue
			var entry: Array = entry_value
			var spot := Vector2(float(entry[0]), float(entry[1]))
			if not Geometry2D.is_point_in_polygon(spot, polygon):
				continue
			var yaw := deg_to_rad(float(entry[2]))
			var asset_id := str(entry[3])
			var dir := Vector2(0.0, 1.0)
			var link := _nearest_path_point(spot, island_id, path_segments)
			if not link.is_empty():
				var point: Vector2 = link["point"]
				var delta := point - spot
				if delta.length() > 0.1:
					dir = delta.normalized()
			var holder := _spawn_building(assets, root, asset_id, Vector3(spot.x, top_y, spot.y), yaw, float(decor.get("districtBuildingScale", 0.82)))
			if holder == null:
				continue
			var front := 4.2
			if holder.has_meta("footprint_xz"):
				var footprint: Vector2 = holder.get_meta("footprint_xz")
				front = maxf(1.2, maxf(footprint.x, footprint.y) * 0.5 + 0.25)
			if not link.is_empty():
				var center_distance := spot.distance_to(link["point"])
				var curb_distance := center_distance - float(link.get("width", 3.0)) * 0.5
				if front > curb_distance - 0.5:
					var push := front - (curb_distance - 0.5)
					spot -= dir * push
					holder.position = Vector3(spot.x, top_y, spot.y)
			blockers.append({"position": Vector3(spot.x, top_y, spot.y), "radius": front + 0.6, "kind": "district-building"})
			if not link.is_empty():
				# 支路从路缘起步，只铺到门口；不再用 7.8×5.8m 的大方垫压住路面。
				var start: Vector2 = link["point"]
				var away := spot - start
				var curb_distance := away.length() - float(link.get("width", 3.0)) * 0.5
				if curb_distance > front + 0.6:
					start += away.normalized() * (float(link.get("width", 3.0)) * 0.5 + 0.35)
					_pave_box(root, Vector3(4.2, 0.07, 2.0), Vector3(spot.x + dir.x * (front + 1.0), top_y + 0.05, spot.y + dir.y * (front + 1.0)), Palette.stone_dark(), "DistrictApron", yaw)
					_front_spur(root, island_id, spot, dir, front, top_y, path_segments, "DistrictSpur")
			built += 1
		print("[District] ", island_id, " workshop buildings=", built)
		return
	var assets_ids := ["arch.workshop-01", "arch.house-01"]
	var placed: Array = []
	# 环线两侧已被设施和岛缘占满，改为全岛网格搜索空地补建筑，正面朝最近道路。
	var bounds := _bounds(polygon)
	var x := bounds.position.x + 8.0
	while x <= bounds.end.x - 8.0:
		var z := bounds.position.y + 8.0
		while z <= bounds.end.y - 8.0:
			if placed.size() >= 3:
				break
			var spot := Vector2(x, z)
			var reason := _block_reject_reason(spot, polygon, blockers, placed, island_id, path_segments)
			if reason != "":
				z += 5.0
				continue
			var link := _nearest_path_point(spot, island_id, path_segments)
			var point: Vector2 = link["point"]
			var dir := (point - spot).normalized()
			var yaw := atan2(dir.x, dir.y)
			placed.append(spot)
			_spawn_building(assets, root, str(assets_ids[(placed.size() - 1) % assets_ids.size()]), Vector3(spot.x, top_y, spot.y), yaw)
			Geo.box(root, Vector3(4.6, 0.07, 3.6), Vector3(spot.x + dir.x * 3.8, top_y + 0.05, spot.y + dir.y * 3.8), Palette.stone(), "WorkshopApron", false, yaw)
			Geo.path_segment(root, point, spot + dir * 4.6, 2.2, Palette.stone(), top_y + 0.055, "WorkshopSpur")
			z += 5.0
		x += 5.0
	print("[District] ", island_id, " workshop buildings=", placed.size())

static func _pave_box(root: Node3D, size: Vector3, pos: Vector3, color: Color, node_name: String, yaw: float) -> void:
	var box := Geo.box(root, size, pos, color, node_name, false, yaw)
	if box != null:
		box.material_override = SURFACE.paving_material(color)
		box.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF


## 只从同一侧路缘连到门口；连接线一旦碰到任何道路就放弃，避免白色支路横穿马路。
static func _front_spur(root: Node3D, island_id: String, spot: Vector2, face: Vector2, front: float, top_y: float, path_segments: Array, node_name: String) -> void:
	var door := spot + face * (front + 0.10)
	var best: Dictionary = {}
	var best_distance := 1.0e9
	for segment_value in path_segments:
		if typeof(segment_value) != TYPE_DICTIONARY:
			continue
		var segment: Dictionary = segment_value
		if str(segment.get("islandId", "")) != island_id:
			continue
		var kind := str(segment.get("kind", "secondary"))
		if kind != "main" and kind != "secondary":
			continue
		var a: Vector2 = segment["a"]
		var b: Vector2 = segment["b"]
		var ab := b - a
		var length_sq := ab.length_squared()
		if length_sq < 1.0:
			continue
		var t := clampf((door - a).dot(ab) / length_sq, 0.0, 1.0)
		var point := a + ab * t
		var distance := point.distance_to(door)
		if distance < best_distance:
			best_distance = distance
			best = {"point": point, "width": float(segment.get("width", 3.0))}
	if best.is_empty():
		return
	var center: Vector2 = best["point"]
	var width := float(best["width"])
	var away := door - center
	if away.length() < 0.1:
		return
	var curb := center + away.normalized() * (width * 0.5 + 0.55)
	var length := curb.distance_to(door)
	if length < 0.35 or length > 4.2:
		return
	for index in 7:
		var sample := curb.lerp(door, float(index) / 6.0)
		for segment_value in path_segments:
			if typeof(segment_value) != TYPE_DICTIONARY:
				continue
			var segment: Dictionary = segment_value
			if str(segment.get("islandId", "")) != island_id:
				continue
			var kind := str(segment.get("kind", "secondary"))
			if kind != "main" and kind != "secondary":
				continue
			var a: Vector2 = segment["a"]
			var b: Vector2 = segment["b"]
			if _distance_point_segment(sample, a, b) < float(segment.get("width", 3.0)) * 0.5 + 0.20:
				return
	var spur := Geo.path_segment(root, curb, door, 2.2, Palette.stone_dark(), top_y + 0.055, node_name)
	if spur != null:
		spur.material_override = SURFACE.paving_material(Palette.stone_dark())
		spur.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF


static func _street_rows(root: Node3D, island_id: String, top_y: float, polygon: PackedVector2Array, path_segments: Array, blockers: Array, assets: Node, kind: String, budget: int) -> void:
	# 沿最长的两条主/次干道排队布置临街建筑：两侧各一排，正面朝街。
	var candidates: Array = []
	for segment_value in path_segments:
		if typeof(segment_value) != TYPE_DICTIONARY:
			continue
		var segment: Dictionary = segment_value
		if str(segment.get("islandId", "")) != island_id:
			continue
		var path_kind := str(segment.get("kind", "secondary"))
		if path_kind != "main" and path_kind != "secondary":
			continue
		var a: Vector2 = segment["a"]
		var b: Vector2 = segment["b"]
		var length := a.distance_to(b)
		if length < 34.0:
			continue
		candidates.append({"a": a, "b": b, "w": float(segment.get("width", 3.0)), "len": length, "kind": path_kind})
	if candidates.is_empty():
		return
	candidates.sort_custom(func(x, y): return float(x["len"]) > float(y["len"]))
	var asset_ids := _street_assets(kind)
	var placed: Array = []
	var spacing := 22.0
	for index in mini(candidates.size(), 4):
		if placed.size() >= budget:
			break
		var seg: Dictionary = candidates[index]
		var a: Vector2 = seg["a"]
		var b: Vector2 = seg["b"]
		var dir := (b - a).normalized()
		var perp := Vector2(-dir.y, dir.x)
		var slots := int(float(seg["len"]) / spacing)
		for slot in slots:
			if placed.size() >= budget:
				break
			var point := a + dir * ((float(slot) + 0.5) * spacing)
			for side in [-1.0, 1.0]:
				if placed.size() >= budget:
					break
				var offset := perp * float(side) * (float(seg["w"]) * 0.5 + 8.0)
				var spot := point + offset
				if not Geometry2D.is_point_in_polygon(spot, polygon):
					continue
				if _distance_to_polygon_edge(spot, polygon) < 5.5:
					continue
				if _near_blocker(spot, blockers, 3.2):
					continue
				var blocked := false
				for other in placed:
					if spot.distance_to(other) < 10.0:
						blocked = true
						break
				if blocked:
					continue
				var face := -offset.normalized()
				var yaw := atan2(face.x, face.y)
				var asset_id := str(asset_ids[placed.size() % asset_ids.size()])
				var holder := _spawn_building(assets, root, asset_id, Vector3(spot.x, top_y, spot.y), yaw, 1.25, kind)
				if holder == null:
					continue
				var front := 4.2
				if holder.has_meta("footprint_xz"):
					var footprint: Vector2 = holder.get_meta("footprint_xz")
					front = maxf(1.2, maxf(footprint.x, footprint.y) * 0.5 + 0.25)
				var center_distance := float(seg["w"]) * 0.5 + 8.0
				if front > center_distance - 1.0:
					holder.queue_free()
					continue
				placed.append(spot)
				blockers.append({"position": Vector3(spot.x, top_y, spot.y), "radius": front + 0.6, "kind": "street-building"})
				_pave_box(root, Vector3(4.2, 0.07, 2.0), Vector3(spot.x + face.x * (front + 1.0), top_y + 0.05, spot.y + face.y * (front + 1.0)), Palette.stone_dark(), "StreetApron", yaw)
				_front_spur(root, island_id, spot, face, front, top_y, path_segments, "StreetSpur")
	print("[Street] ", island_id, " row buildings=", placed.size())

static func _arrival_blocks(root: Node3D, island_id: String, top_y: float, polygon: PackedVector2Array, path_segments: Array, blockers: Array, assets: Node, kind: String, arrival: Vector2) -> void:
	# 到达点两侧各放一栋临街建筑，保证传送落地第一眼就有房子。
	var best := {}
	var best_distance := 9999.0
	for segment_value in path_segments:
		if typeof(segment_value) != TYPE_DICTIONARY:
			continue
		var segment: Dictionary = segment_value
		if str(segment.get("islandId", "")) != island_id:
			continue
		var path_kind := str(segment.get("kind", "secondary"))
		if path_kind != "main" and path_kind != "secondary":
			continue
		var a: Vector2 = segment["a"]
		var b: Vector2 = segment["b"]
		var ab := b - a
		var length_sq := ab.length_squared()
		if length_sq < 1.0:
			continue
		var t := clampf((arrival - a).dot(ab) / length_sq, 0.0, 1.0)
		var point := a + ab * t
		var distance := arrival.distance_to(point)
		if distance < best_distance:
			best_distance = distance
			best = {"point": point, "dir": ab.normalized(), "width": float(segment.get("width", 6.0))}
	if best.is_empty():
		return
	var point: Vector2 = best["point"]
	var dir: Vector2 = best["dir"]
	var perp := Vector2(-dir.y, dir.x)
	var asset_ids := _street_assets(kind)
	var built := 0
	for side in [-1.0, 1.0]:
		var spot := point + perp * float(side) * (float(best["width"]) * 0.5 + 8.0) - dir * 6.0
		if not Geometry2D.is_point_in_polygon(spot, polygon):
			continue
		if _distance_to_polygon_edge(spot, polygon) < 6.5:
			continue
		if _near_blocker(spot, blockers, 6.0):
			continue
		var face := -perp * float(side)
		var yaw := atan2(face.x, face.y)
		var holder := _spawn_building(assets, root, "arch.house-01", Vector3(spot.x, top_y, spot.y), yaw, 1.15, kind)
		if holder == null:
			continue
		var front := 4.2
		if holder.has_meta("footprint_xz"):
			var footprint: Vector2 = holder.get_meta("footprint_xz")
			front = maxf(1.2, maxf(footprint.x, footprint.y) * 0.5 + 0.25)
		var center_distance := float(best["width"]) * 0.5 + 8.0
		if front > center_distance - 1.0:
			holder.queue_free()
			continue
		blockers.append({"position": Vector3(spot.x, top_y, spot.y), "radius": front + 0.6, "kind": "arrival-building"})
		_pave_box(root, Vector3(4.2, 0.07, 2.0), Vector3(spot.x + face.x * (front + 1.0), top_y + 0.05, spot.y + face.y * (front + 1.0)), Palette.stone_dark(), "ArrivalApron", yaw)
		_front_spur(root, island_id, spot, face, front, top_y, path_segments, "ArrivalSpur")
		built += 1
	print("[Street] ", island_id, " arrival buildings=", built)

static func _street_assets(kind: String) -> Array:
	match kind:
		"science":
			return ["kn-shop-a", "kn-shop-b", "kn-shop-c", "arch.laboratory-01"]
		"history":
			return ["kn-shop-d", "kn-shop-e", "arch.house-01", "arch.library-01"]
		"nature":
			return ["arch.house-01"]
		"snow":
			return ["arch.house-01", "arch.research-center-01"]
		_:
			return ["kn-shop-f", "kn-shop-g", "arch.house-01", "arch.workshop-01"]

static func _block_reject_reason(spot: Vector2, polygon: PackedVector2Array, blockers: Array, placed: Array, island_id: String, path_segments: Array) -> String:
	if not Geometry2D.is_point_in_polygon(spot, polygon):
		return "outside"
	if _distance_to_polygon_edge(spot, polygon) < 5.0:
		return "edge"
	if _near_blocker(spot, blockers, 1.2):
		return "blocker"
	for other in placed:
		if spot.distance_to(other) < 10.0:
			return "spacing"
	var link := _nearest_path_point(spot, island_id, path_segments)
	if link.is_empty():
		return "nopath"
	if spot.distance_to(link["point"]) < 5.4:
		return "nearpath"
	return ""

static func _nearest_path_point(spot: Vector2, island_id: String, path_segments: Array) -> Dictionary:
	var best: Dictionary = {}
	var best_distance := 9999.0
	for segment_value in path_segments:
		if typeof(segment_value) != TYPE_DICTIONARY:
			continue
		var segment: Dictionary = segment_value
		if str(segment.get("islandId", "")) != island_id:
			continue
		if str(segment.get("kind", "")) == "branch":
			continue
		var a: Vector2 = segment["a"]
		var b: Vector2 = segment["b"]
		var ab := b - a
		var length_sq := ab.length_squared()
		var t := 0.0
		if length_sq > 0.0001:
			t = clampf((spot - a).dot(ab) / length_sq, 0.0, 1.0)
		var point := a + ab * t
		var distance := spot.distance_to(point)
		if distance < best_distance:
			best_distance = distance
			best = {"point": point, "distance": distance}
	return best

static func _spawn_building(assets: Node, root: Node3D, asset_id: String, pos: Vector3, yaw: float, scale_factor: float = 0.82, category: String = "workshop") -> Node3D:
	var holder := Node3D.new()
	holder.name = "District_" + asset_id.replace(".", "_")
	holder.position = pos
	root.add_child(holder)
	var effective_scale := scale_factor
	if asset_id.begins_with("kn-"):
		effective_scale *= KN_BUILDING_SCALE
	var node: Node3D = assets.call("spawn", asset_id, holder, Vector3.ZERO, rad_to_deg(yaw), effective_scale, false, true)
	if node == null:
		holder.queue_free()
		return null
	var footprint := _measure_footprint(holder)
	holder.set_meta("footprint_xz", footprint)
	if asset_id.begins_with("kn-"):
		_kn_finish(holder)
		return holder
	var accent := Color("#C67F2D")
	match category:
		"science":
			accent = Color("#2F8F86")
		"history":
			accent = Color("#8A6A9E")
		"nature":
			accent = Color("#4F8B45")
		"snow":
			accent = Color("#4C7FA8")
		_:
			accent = Color("#C67F2D")
	BUILDING_STYLE.style_glb(holder, category, accent)
	var size := Vector3(clampf(footprint.x * 1.08, 4.2, 15.0), 0.58, clampf(footprint.y * 1.08, 4.2, 15.0))
	BUILDING_STYLE.dress_plinth(holder, size, "workshop")
	return holder


static func _measure_footprint(holder: Node3D) -> Vector2:
	var bounds := AABB()
	var has_bounds := false
	for child in holder.find_children("*", "MeshInstance3D", true, false):
		var mi := child as MeshInstance3D
		if mi == null or mi.mesh == null:
			continue
		var local_transform := holder.global_transform.affine_inverse() * mi.global_transform
		var box := mi.mesh.get_aabb()
		for xi in [0.0, 1.0]:
			for yi in [0.0, 1.0]:
				for zi in [0.0, 1.0]:
					var corner := box.position + Vector3(box.size.x * xi, box.size.y * yi, box.size.z * zi)
					var world_corner := local_transform * corner
					if has_bounds:
						bounds = bounds.expand(world_corner)
					else:
						bounds = AABB(world_corner, Vector3.ZERO)
						has_bounds = true
	if not has_bounds:
		return Vector2(6.0, 6.0)
	return Vector2(clampf(bounds.size.x, 3.0, 24.0), clampf(bounds.size.z, 3.0, 24.0))


static func _kn_finish(node: Node3D, leaf_color: Color = Color(0, 0, 0, 0)) -> void:
	if node == null:
		return
	for child in node.find_children("*", "MeshInstance3D", true, false):
		var mi := child as MeshInstance3D
		if mi == null or mi.mesh == null:
			continue
		for surface_index in range(mi.mesh.get_surface_count()):
			var base := mi.mesh.surface_get_material(surface_index)
			if not (base is StandardMaterial3D):
				continue
			var mat: StandardMaterial3D = (base as StandardMaterial3D).duplicate()
			mat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_NEAREST
			if leaf_color.a > 0.0 and mat.albedo_color.r <= mat.albedo_color.g:
				mat.albedo_color = leaf_color
			mi.set_surface_override_material(surface_index, mat)

static func _segment_inside(a: Vector2, b: Vector2, polygon: PackedVector2Array) -> bool:
	for t in [0.0, 0.25, 0.5, 0.75, 1.0]:
		if not Geometry2D.is_point_in_polygon(a.lerp(b, t), polygon):
			return false
	return true

static func _near_blocker(point: Vector2, blockers: Array, margin: float) -> bool:
	for blocker_value in blockers:
		if typeof(blocker_value) != TYPE_DICTIONARY:
			continue
		var blocker: Dictionary = blocker_value
		var position_value: Variant = blocker.get("position", Vector3.ZERO)
		var bpos := Vector3.ZERO
		if position_value is Vector3:
			bpos = position_value
		var radius := float(blocker.get("radius", 3.0))
		if Vector2(point.x - bpos.x, point.y - bpos.z).length() < radius + margin:
			return true
	return false

static func _poly_center(polygon: PackedVector2Array) -> Vector2:
	var total := Vector2.ZERO
	for point in polygon:
		total += point
	return total / float(maxi(polygon.size(), 1))

static func build_sky(parent: Node3D, shell: Dictionary) -> void:
	var script: GDScript = load("res://scripts/world_shell/IslandTerrain.gd")
	if script != null:
		script.call("build_sky", parent, shell)

# ——————————————————————————————————————————————
# 放置算法
# ——————————————————————————————————————————————

static func _spots(polygon: PackedVector2Array, count: int, min_distance: float, blockers: Array, path_segments: Array, pond_center: Vector2, pond_radius: float, rng: RandomNumberGenerator, edge_margin: float) -> Array[Vector2]:
	var points: Array[Vector2] = []
	var bounds := _bounds(polygon)
	var attempts := count * 26 + 80
	var margin := maxf(1.2, edge_margin + 1.2)
	for attempt in attempts:
		if points.size() >= count:
			break
		var x := rng.randf_range(bounds.position.x + 1.0, bounds.position.x + bounds.size.x - 1.0)
		var z := rng.randf_range(bounds.position.y + 1.0, bounds.position.y + bounds.size.y - 1.0)
		var point := Vector2(x, z)
		if not Geometry2D.is_point_in_polygon(point, polygon):
			continue
		if _distance_to_polygon_edge(point, polygon) < margin:
			continue
		if pond_radius > 0.0 and point.distance_to(pond_center) < pond_radius + 1.3:
			continue
		var blocked := false
		for blocker_value in blockers:
			if typeof(blocker_value) != TYPE_DICTIONARY:
				continue
			var blocker: Dictionary = blocker_value
			var position_value: Variant = blocker.get("position", Vector3.ZERO)
			var bpos := Vector3.ZERO
			if position_value is Vector3:
				bpos = position_value
			var radius := float(blocker.get("radius", 3.0))
			if Vector2(point.x - bpos.x, point.y - bpos.z).length() < radius + 0.9:
				blocked = true
				break
		if blocked:
			continue
		for segment_value in path_segments:
			if typeof(segment_value) != TYPE_DICTIONARY:
				continue
			var segment: Dictionary = segment_value
			var a: Vector2 = segment.get("a", Vector2.ZERO)
			var b: Vector2 = segment.get("b", Vector2.ZERO)
			var width := float(segment.get("width", 3.0))
			if _distance_point_segment(point, a, b) < width * 0.5 + 1.0:
				blocked = true
				break
		if blocked:
			continue
		var too_close := false
		for existing in points:
			if existing.distance_to(point) < min_distance:
				too_close = true
				break
		if too_close:
			continue
		points.append(point)
	return points

# ——————————————————————————————————————————————
# 实例 / MultiMesh
# ——————————————————————————————————————————————

static func _instance(parent: Node3D, asset_id: String, pos: Vector3, yaw: float, scale_factor: float) -> Node3D:
	var scene := _scene(asset_id)
	if scene == null:
		return null
	var instance := scene.instantiate()
	if instance == null:
		return null
	instance.position = pos
	instance.rotation.y = yaw
	instance.scale = Vector3.ONE * scale_factor
	parent.add_child(instance)
	return instance

static func _multimesh_asset(parent: Node3D, asset_id: String, transforms: Array, node_name: String) -> void:
	var field := asset_id == "tuft" or asset_id in GARDEN.FIELD_FLOWERS
	var mesh := GARDEN._mesh(asset_id) if field else _mesh(asset_id)
	if mesh == null or transforms.is_empty():
		return
	var node := MultiMeshInstance3D.new()
	node.name = node_name
	var multi := MultiMesh.new()
	multi.transform_format = MultiMesh.TRANSFORM_3D
	multi.mesh = mesh
	multi.instance_count = transforms.size()
	for index in transforms.size():
		multi.set_instance_transform(index, transforms[index])
	node.multimesh = multi
	if field:
		node.visibility_range_end = 96.0
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(node)

# ——————————————————————————————————————————————
# 树木细节：树冠分色 + 偏心叶簇
# ——————————————————————————————————————————————

static func _style_tree(tree: Node3D, tree_kind: String, asset_id: String, tree_scale: float, rng: RandomNumberGenerator, clumps: Array) -> void:
	if tree == null:
		return
	# 体积最大的网格就是树冠，树干只做保留。
	var canopy: MeshInstance3D = null
	var canopy_volume := 0.0
	for child in tree.find_children("*", "MeshInstance3D", true, false):
		var mi := child as MeshInstance3D
		if mi == null or mi.mesh == null:
			continue
		var size := mi.mesh.get_aabb().size
		var volume := size.x * size.y * size.z
		if volume > canopy_volume:
			canopy_volume = volume
			canopy = mi
	if canopy == null:
		return
	var variant := rng.randi_range(0, 2)
	var tinted := _tree_canopy_material(asset_id, canopy, variant, tree_kind)
	canopy.material_override = tinted
	if tree_kind == "pine":
		return
	# 圆冠树加两个偏心叶簇，打散完美球形剪影。
	var aabb := canopy.mesh.get_aabb()
	var size := aabb.size * tree_scale
	var center := tree.position + (canopy.position + aabb.get_center()) * tree_scale
	var base_color := tinted.albedo_color
	for index in 2:
		var angle := rng.randf_range(0.0, TAU)
		var spread := size.x * rng.randf_range(0.26, 0.40)
		var pos := center + Vector3(cos(angle) * spread, size.y * rng.randf_range(-0.08, 0.16), sin(angle) * spread)
		var color := base_color.lightened(0.07) if index == 0 else base_color.darkened(0.06)
		clumps.append({
			"pos": pos,
			"radius": maxf(0.22, size.x * rng.randf_range(0.24, 0.33)),
			"color": color,
		})

static func _flush_tree_clumps(root: Node3D, clumps: Array) -> void:
	if clumps.is_empty():
		return
	var mesh := _clump_sphere()
	var groups: Dictionary = {}
	for entry in clumps:
		var key := (entry["color"] as Color).to_html(true)
		if not groups.has(key):
			groups[key] = {"color": entry["color"], "items": []}
		(groups[key]["items"] as Array).append(entry)
	var group_index := 0
	for key in groups:
		var group: Dictionary = groups[key]
		var transforms: Array = []
		for entry in group["items"]:
			var radius := float(entry["radius"])
			transforms.append(Transform3D(Basis().scaled(Vector3.ONE * radius * 2.0), entry["pos"]))
		var node := MultiMeshInstance3D.new()
		node.name = "TreeClumps_%d" % group_index
		var multi := MultiMesh.new()
		multi.transform_format = MultiMesh.TRANSFORM_3D
		multi.mesh = mesh
		multi.instance_count = transforms.size()
		for index in transforms.size():
			multi.set_instance_transform(index, transforms[index])
		node.multimesh = multi
		node.material_override = Palette.material(group["color"])
		root.add_child(node)
		group_index += 1

static func _tree_canopy_material(asset_id: String, canopy: MeshInstance3D, variant: int, tree_kind: String = "") -> StandardMaterial3D:
	var key := "%s|%d|%s" % [asset_id, variant, tree_kind]
	if _tree_mat_cache.has(key):
		return _tree_mat_cache[key]
	var base := canopy.get_active_material(0)
	var mat: StandardMaterial3D
	if base is StandardMaterial3D:
		mat = (base as StandardMaterial3D).duplicate()
	else:
		mat = StandardMaterial3D.new()
		mat.albedo_color = Color(0.42, 0.60, 0.36)
	var tints := [Color(0.86, 0.98, 0.82), Color(0.76, 0.92, 0.70), Color(0.93, 0.96, 0.78)]
	var tint: Color = tints[clampi(variant, 0, 2)]
	if tree_kind == "cherry":
		mat.albedo_color = [Color(0.94, 0.62, 0.74), Color(0.90, 0.55, 0.70), Color(0.97, 0.70, 0.80)][clampi(variant, 0, 2)]
	var c := mat.albedo_color
	mat.albedo_color = Color(clampf(c.r * tint.r, 0.0, 1.0), clampf(c.g * tint.g, 0.0, 1.0), clampf(c.b * tint.b, 0.0, 1.0), c.a)
	mat.normal_enabled = true
	mat.normal_texture = SURFACE.foliage_normal()
	mat.normal_scale = 0.65
	mat.uv1_scale = Vector3(2.2, 2.2, 1.0)
	mat.roughness = 0.90
	mat.rim_enabled = true
	mat.rim = 0.30
	mat.rim_tint = 0.55
	_tree_mat_cache[key] = mat
	return mat

static func _clump_sphere() -> SphereMesh:
	if _clump_mesh != null:
		return _clump_mesh
	var mesh := SphereMesh.new()
	mesh.radius = 0.5
	mesh.height = 1.0
	mesh.radial_segments = 10
	mesh.rings = 6
	_clump_mesh = mesh
	return mesh

static func _mesh(asset_id: String) -> Mesh:
	if _mesh_cache.has(asset_id):
		return _mesh_cache[asset_id]
	var scene := _scene(asset_id)
	if scene == null:
		return null
	var instance := scene.instantiate()
	var mesh_instances := instance.find_children("*", "MeshInstance3D", true, false)
	var mesh: Mesh = null
	if not mesh_instances.is_empty():
		mesh = (mesh_instances[0] as MeshInstance3D).mesh
	instance.queue_free()
	_mesh_cache[asset_id] = mesh
	return mesh

static func _scene(asset_id: String) -> PackedScene:
	if _scene_cache.has(asset_id):
		return _scene_cache[asset_id]
	var path := "res://assets/models/%s.glb" % asset_id
	if not ResourceLoader.exists(path):
		push_warning("[ShellDecor] 缺失 GLB: " + path)
		_scene_cache[asset_id] = null
		return null
	var packed: PackedScene = load(path)
	_scene_cache[asset_id] = packed
	return packed

# ——————————————————————————————————————————————
# 特殊地貌
# ——————————————————————————————————————————————

static func _crystals(root: Node3D, polygon: PackedVector2Array, top_y: float, rng: RandomNumberGenerator, count: int, arrival: Vector2) -> void:
	var bounds := _bounds(polygon)
	for index in count:
		for attempt in 20:
			var point := Vector2(rng.randf_range(bounds.position.x, bounds.position.x + bounds.size.x), rng.randf_range(bounds.position.y, bounds.position.y + bounds.size.y))
			if not Geometry2D.is_point_in_polygon(point, polygon):
				continue
			if _distance_to_polygon_edge(point, polygon) < 1.5 or point.distance_to(arrival) < 3.5:
				continue
			var shard_count := rng.randi_range(3, 6)
			for shard_index in shard_count:
				var shard := MeshInstance3D.new()
				shard.name = "CrystalShard"
				var mesh := CylinderMesh.new()
				mesh.top_radius = 0.02
				mesh.bottom_radius = rng.randf_range(0.12, 0.30)
				mesh.height = rng.randf_range(0.8, 2.8)
				mesh.radial_segments = 5
				shard.mesh = mesh
				shard.position = Vector3(point.x + rng.randf_range(-0.6, 0.6), top_y + mesh.height * 0.45, point.y + rng.randf_range(-0.6, 0.6))
				shard.rotation.y = rng.randf_range(0.0, TAU)
				shard.rotation.z = rng.randf_range(-0.25, 0.25)
				shard.material_override = _crystal_material()
				root.add_child(shard, true)
			break

static func _mushrooms_multi(root: Node3D, polygon: PackedVector2Array, top_y: float, blockers: Array, path_segments: Array, pond_center: Vector2, pond_radius: float, rng: RandomNumberGenerator, count: int, scale_factor: float) -> void:
	var spots := _spots(polygon, count, 0.8, blockers, path_segments, pond_center, pond_radius, rng, 0.8)
	var transforms: Array = []
	for spot in spots:
		transforms.append(_xform(Vector3(spot.x, top_y + 0.02, spot.y), rng.randf_range(0.0, TAU), Vector3.ONE * rng.randf_range(0.7, 1.4) * scale_factor))
	_multimesh_asset(root, "nat-mushroom", transforms, "Mushrooms")

static func _lava_cracks(root: Node3D, polygon: PackedVector2Array, top_y: float, rng: RandomNumberGenerator, count: int) -> void:
	var bounds := _bounds(polygon)
	for index in count:
		var point := Vector2(rng.randf_range(bounds.position.x, bounds.position.x + bounds.size.x), rng.randf_range(bounds.position.y, bounds.position.y + bounds.size.y))
		if not Geometry2D.is_point_in_polygon(point, polygon) or _distance_to_polygon_edge(point, polygon) < 3.0:
			continue
		var crack := MeshInstance3D.new()
		crack.name = "LavaCrack"
		var mesh := BoxMesh.new()
		mesh.size = Vector3(rng.randf_range(0.5, 1.4), 0.04, rng.randf_range(1.2, 3.6))
		crack.mesh = mesh
		crack.position = Vector3(point.x, top_y + 0.05, point.y)
		crack.rotation.y = rng.randf_range(0.0, TAU)
		crack.material_override = _lava_material()
		root.add_child(crack)

static func _snow_mounds(root: Node3D, polygon: PackedVector2Array, top_y: float, blockers: Array, path_segments: Array, pond_center: Vector2, pond_radius: float, rng: RandomNumberGenerator, count: int) -> void:
	var spots := _spots(polygon, count, 2.5, blockers, path_segments, pond_center, pond_radius, rng, 2.0)
	for spot in spots:
		var mound := MeshInstance3D.new()
		mound.name = "SnowMound"
		var mesh := SphereMesh.new()
		mesh.radius = rng.randf_range(0.8, 2.2)
		mesh.height = mesh.radius * 0.55
		mesh.radial_segments = 10
		mesh.rings = 5
		mound.mesh = mesh
		mound.position = Vector3(spot.x, top_y + 0.10, spot.y)
		mound.material_override = _snow_material()
		root.add_child(mound)

static func _glow_motes(root: Node3D, polygon: PackedVector2Array, y: float, rng: RandomNumberGenerator, count: int, color: Color) -> void:
	var bounds := _bounds(polygon)
	var mesh := SphereMesh.new()
	mesh.radius = 0.08
	mesh.height = 0.16
	mesh.radial_segments = 6
	mesh.rings = 3
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.emission_enabled = true
	material.emission = color
	material.emission_energy_multiplier = 1.6
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	var transforms: Array = []
	for index in count:
		for attempt in 12:
			var point := Vector2(rng.randf_range(bounds.position.x, bounds.position.x + bounds.size.x), rng.randf_range(bounds.position.y, bounds.position.y + bounds.size.y))
			if Geometry2D.is_point_in_polygon(point, polygon):
				transforms.append(_xform(Vector3(point.x, y + rng.randf_range(0.3, 3.0), point.y), 0.0, Vector3.ONE * rng.randf_range(0.6, 1.4)))
				break
	var node := MultiMeshInstance3D.new()
	node.name = "GlowMotes"
	var multi := MultiMesh.new()
	multi.transform_format = MultiMesh.TRANSFORM_3D
	multi.mesh = mesh
	multi.instance_count = transforms.size()
	for index in transforms.size():
		multi.set_instance_transform(index, transforms[index])
	node.multimesh = multi
	node.material_override = material
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(node)

static func _reeds(root: Node3D, center: Vector2, radius: float, top_y: float, rng: RandomNumberGenerator) -> void:
	var mesh := CylinderMesh.new()
	mesh.top_radius = 0.02
	mesh.bottom_radius = 0.04
	mesh.height = rng.randf_range(0.8, 1.4)
	mesh.radial_segments = 4
	var transforms: Array = []
	for index in 26:
		var angle := rng.randf_range(0.0, TAU)
		var r := radius * rng.randf_range(0.92, 1.12)
		var point := center + Vector2(cos(angle), sin(angle)) * r
		transforms.append(_xform(Vector3(point.x, top_y + 0.4, point.y), rng.randf_range(0.0, TAU), Vector3.ONE * rng.randf_range(0.8, 1.4)))
	var node := MultiMeshInstance3D.new()
	node.name = "Reeds"
	var multi := MultiMesh.new()
	multi.transform_format = MultiMesh.TRANSFORM_3D
	multi.mesh = mesh
	multi.instance_count = transforms.size()
	for index in transforms.size():
		multi.set_instance_transform(index, transforms[index])
	node.multimesh = multi
	node.material_override = Palette.material(Color("#7A9A52"))
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(node)

# ——————————————————————————————————————————————
# 工具
# ——————————————————————————————————————————————

static func _crystal_material() -> StandardMaterial3D:
	if _crystal_mat == null:
		_crystal_mat = StandardMaterial3D.new()
		_crystal_mat.albedo_color = Color(0.56, 0.47, 0.88)
		_crystal_mat.emission_enabled = true
		_crystal_mat.emission = Color(0.36, 0.28, 0.75)
		_crystal_mat.emission_energy_multiplier = 1.2
		_crystal_mat.roughness = 0.26
	return _crystal_mat

static func _lava_material() -> StandardMaterial3D:
	if _lava_mat == null:
		_lava_mat = StandardMaterial3D.new()
		_lava_mat.albedo_color = Color("#D05B32")
		_lava_mat.emission_enabled = true
		_lava_mat.emission = Color("#C8481F")
		_lava_mat.emission_energy_multiplier = 1.1
		_lava_mat.roughness = 0.6
	return _lava_mat

static func _snow_material() -> StandardMaterial3D:
	if _snow_mat == null:
		_snow_mat = StandardMaterial3D.new()
		_snow_mat.albedo_color = Color("#E8EEF0")
		_snow_mat.roughness = 0.95
	return _snow_mat

static func _xform(pos: Vector3, yaw: float = 0.0, scale_v: Vector3 = Vector3.ONE) -> Transform3D:
	return Transform3D(Basis(Vector3.UP, yaw).scaled(scale_v), pos)

static func _polygon(value: Variant) -> PackedVector2Array:
	var result := PackedVector2Array()
	if typeof(value) != TYPE_ARRAY:
		return result
	for point_value in value:
		if typeof(point_value) == TYPE_ARRAY and (point_value as Array).size() >= 2:
			result.append(Vector2(float(point_value[0]), float(point_value[1])))
	return result

static func _bounds(polygon: PackedVector2Array) -> Rect2:
	var min_x := 99999.0
	var min_z := 99999.0
	var max_x := -99999.0
	var max_z := -99999.0
	for point in polygon:
		min_x = minf(min_x, point.x)
		min_z = minf(min_z, point.y)
		max_x = maxf(max_x, point.x)
		max_z = maxf(max_z, point.y)
	return Rect2(Vector2(min_x, min_z), Vector2(max_x - min_x, max_z - min_z))

static func _distance_to_polygon_edge(point: Vector2, polygon: PackedVector2Array) -> float:
	var best := 99999.0
	for index in polygon.size():
		best = minf(best, _distance_point_segment(point, polygon[index], polygon[(index + 1) % polygon.size()]))
	return best

static func _distance_point_segment(point: Vector2, a: Vector2, b: Vector2) -> float:
	var ab := b - a
	var length_sq := ab.length_squared()
	if length_sq <= 0.0001:
		return point.distance_to(a)
	var t := clampf((point - a).dot(ab) / length_sq, 0.0, 1.0)
	return point.distance_to(a + ab * t)
