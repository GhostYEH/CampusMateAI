class_name NatureWilds
extends RefCounted
## NatureWilds — island.nature 专用地形与林地。
## 与其它岛的平顶不同：这里用高度场生成可走的草坡、溪谷与湖盆；步道沿线压平，
## 桥头与设施前场保持原 topY，保证既有锚点、交互和存档契约不变。
## 植被分高林层与低林层，树干做碰撞，树冠只挡镜头不挡人。

const ISLAND_ID := "island.nature"
const LAKE_CENTER := Vector2(-158.4, 147.6)
const LAKE_RADIUS := 22.0
const WATER_LEVEL := -0.46
const STREAM_LEVEL := -0.28
const TRAIL_WIDTH := 4.2
const ARRIVAL := Vector2(-111.6, 100.8)
const DECK := Vector2(-203.18, 149.04)
const FOREST_TRAIL := preload("res://shaders/forest_trail.gdshader")
# Approach, front edge distance, facade half width, dominant flowers. Same order as _pads.
const ENTRANCES := [
	[Vector2(-144.77, 109.51), 2.20, 4.20, "verge_blue"],
	[Vector2(-195.53, 83.00), 4.10, 5.34, "verge_coral"],
	[Vector2(-206.42, 154.44), 2.82, 4.05, "verge_gold"],
	[Vector2(-159.74, 173.28), 2.65, 3.80, "verge_coral"],
]
const CREEK_A := Vector2(-167.4, 172.4)
const CREEK_B := Vector2(-160.9, 171.8)
const SIGN := Vector2(-113.15, 108.3)
const SUBDIVISIONS := 6
const MASK_SIZE := 512
const MASK_RADIUS := 2.5
const TRAIL_CELL := 10.0
const FLAT_LIMIT := 5.4
const ROCK_MAT := preload("res://scripts/world_shell/ShellBuildingStyle.gd")

static var _top_y := -2.36
static var _polygon := PackedVector2Array()
static var _loop := PackedVector2Array()
static var _spurs: Array = []
static var _stream := PackedVector2Array()
static var _stream_levels: Array = []
static var _stream_bounds := Rect2()
static var _trail_cells := {}
static var _height_cache: Dictionary = {}
static var _hills: Array = []
static var _pads: Array = []
static var _map_cache: Array = []
static var _built := false
static var _deck_path := PackedVector2Array()
static var _scenery_path := PackedVector2Array()
static var _font: Font = null
static var _mesh_cache: Dictionary = {}
static var _scene_cache: Dictionary = {}
const GARDEN := preload("res://scripts/world_shell/GardenCampus.gd")
static var _routes: Array = []

# ——————————————————————————————————————————————
# 对外入口
# ——————————————————————————————————————————————

static func build_terrain(root: Node3D, island: Dictionary, _shell: Dictionary) -> void:
	_top_y = float(island.get("topY", 0.0))
	_polygon = _to_polygon(island.get("polygon", []))
	_built = false
	_height_cache.clear()
	_ensure_layout()
	var ground := Node3D.new()
	ground.name = "NatureGround"
	ground.position = Vector3(0.0, _top_y, 0.0)
	root.add_child(ground)
	_build_ground(ground)
	_build_lake(ground)
	_build_stream(ground)
	_build_boardwalks(ground)
	_build_rock_walls(ground)
	_built = true
	print("[NatureWilds] terrain built poly=%d hills=%d trail=%d" % [_polygon.size(), _hills.size(), _loop.size()])
	print("[NatureWilds] lake center=%s water_world=%.2f center_h=%.2f arrival_h=%.2f" % [str(LAKE_CENTER), _top_y + WATER_LEVEL, height_local(LAKE_CENTER.x, LAKE_CENTER.y), height_local(ARRIVAL.x, ARRIVAL.y)])

static func dress(root: Node3D, island: Dictionary, _blockers: Array, _assets: Node, shell: Dictionary) -> void:
	if _built == false:
		_top_y = float(island.get("topY", 0.0))
		_polygon = _to_polygon(island.get("polygon", []))
		_ensure_layout()
	var nature := Node3D.new()
	nature.name = "NaturePlanting"
	nature.position = Vector3(0.0, _top_y, 0.0)
	root.add_child(nature)
	_plant_forest(nature)
	_scatter_cover(nature)
	_plant_verges(nature, shell)
	_build_signpost(nature)
	# Construction samples include every normal's four offset points. Gameplay
	# retains the mesh and collision shape and can still sample a height on demand.
	_height_cache.clear()
	print("[NatureWilds] planting done")

## 小地图叠加的步道。loop 与支路都来自本模块，形状与地面一致。
static func map_paths() -> Array:
	if _map_cache.is_empty():
		_ensure_layout()
		for route in _routes:
			var points: Array = []
			for p in route.points:
				points.append([p.x, p.y])
			_map_cache.append({
				"pathId": "map.nature." + route.id, "islandId": ISLAND_ID,
				"kind": "secondary" if route.id == "trail" else "branch",
				"width": route.width, "points": points,
			})
	return _map_cache

## 供植被/道具放置采样，返回相对岛屿 topY 的高度。
static func height_local(x: float, z: float) -> float:
	if _hills.is_empty():
		_ensure_layout()
	var p := Vector2(x, z)
	if _height_cache.has(p):
		return _height_cache[p]
	var h := 0.0
	for hill in _hills:
		var center: Vector2 = hill[0]
		var radius: float = hill[1]
		var height: float = hill[2]
		var d := p.distance_to(center)
		if d >= radius:
			continue
		var t := 1.0 - d / radius
		h += height * t * t * (3.0 - 2.0 * t)
	# 湖盆
	var lake_d := p.distance_to(LAKE_CENTER)
	if lake_d < 26.0:
		if lake_d <= 17.5:
			h -= 1.62
		else:
			var t := (lake_d - 17.5) / 8.5
			h -= 1.62 * (1.0 - t * t * (3.0 - 2.0 * t))
	# 溪槽：水面沿山势下降，河床随之切开，不能用一个固定高度。
	if _stream_bounds.has_point(p):
		var stream_info := _stream_level_at(p)
		var stream_d: float = stream_info[0]
		if stream_d < 3.2:
			var bed: float = float(stream_info[1]) - 0.16
			h = lerpf(h, minf(h, bed), smoothstep(3.2, 0.7, stream_d))
	# 细碎起伏
	h += sin(x * 0.21) * cos(z * 0.17) * 0.05
	# 岛缘收边
	var edge := _distance_to_polygon_edge(x, z, _polygon)
	h *= smoothstep(0.0, 7.5, edge)
	# 步道 / 设施 / 桥头压平
	h *= _protection(p)
	_height_cache[p] = h
	return h

static func world_y(x: float, z: float) -> float:
	return _top_y + height_local(x, z)

# ——————————————————————————————————————————————
# 布局（只算一次）
# ——————————————————————————————————————————————

static func _ensure_layout() -> void:
	if not _loop.is_empty():
		return
	_hills = [
		[Vector2(-206.0, 200.0), 30.0, 5.2],
		[Vector2(-158.0, 203.0), 26.0, 4.4],
		[Vector2(-238.0, 162.0), 24.0, 3.9],
		[Vector2(-243.0, 118.0), 19.0, 2.9],
		[Vector2(-214.0, 62.0), 18.0, 2.2],
		[Vector2(-112.0, 186.0), 16.0, 2.6],
		[Vector2(-101.0, 120.0), 14.0, 1.9],
		[Vector2(-167.0, 107.0), 13.0, 1.45],
		[Vector2(-135.0, 96.0), 12.0, 1.15],
	]
	_pads = [
		[Vector2(-140.08, 102.95), 8.6],
		[Vector2(-198.04, 75.48), 10.2],
		[Vector2(-203.18, 149.04), 8.4],
		[Vector2(-158.4, 180.0), 9.0],
		[ARRIVAL, 7.2],
		[Vector2(-108.0, 158.4), 7.0],
		[Vector2(-165.6, 194.4), 4.2],
	]
	var raw := PackedVector2Array([
		Vector2(-108.0, 115.2), Vector2(-136.8, 122.4), Vector2(-187.2, 86.4),
		Vector2(-230.4, 100.8), Vector2(-223.2, 151.2), Vector2(-187.2, 172.8),
		Vector2(-151.2, 165.6), Vector2(-122.4, 144.0),
	])
	var smooth := _catmull_closed(raw, 6)
	# 东岸步道压到水面之外，给湖留出完整岸线。
	for index in smooth.size():
		var p := smooth[index]
		var d := p.distance_to(LAKE_CENTER)
		if d < 27.6:
			var dir := (p - LAKE_CENTER).normalized()
			if dir.length() < 0.01:
				dir = Vector2(1, 0)
			smooth[index] = LAKE_CENTER + dir * 27.6
	_loop = _chaikin_closed(smooth, 1)
	_spurs.clear()
	_spurs.append(_bridge_spur(ARRIVAL, Vector2(-107.6, 113.6)))
	_spurs.append(_bridge_spur(Vector2(-108.0, 158.4), Vector2(-120.4, 145.6)))
	_deck_path = _line_path(Vector2(-222.6, 151.4), ENTRANCES[2][0], 8)
	# Keep terrain flattening and collision placement on the original centre lines.
	# Close the visible circuit and extend spurs through the interaction points to the porches.
	var circuit := _loop.duplicate()
	circuit.append(_loop[0])
	_routes.append({"id": "trail", "points": circuit, "width": TRAIL_WIDTH})
	for i in 2:
		var entry: PackedVector2Array = _spurs[i]
		var incoming := Vector2(-32.4, 21.6) if i == 0 else Vector2(-90.0, -43.2)
		var approach := entry[0]
		var bend := approach + incoming.normalized() * (3.1 if i == 0 else 4.3)
		var join := _nearest_on_loop(entry[-1])
		var path := _quadratic(approach, bend, join, 10)
		_routes.append({"id": "spur.%d" % i, "points": path, "width": 3.8})
	for i in ENTRANCES.size():
		var approach: Vector2 = ENTRANCES[i][0]
		var center: Vector2 = _pads[i][0]
		var door := center + center.direction_to(approach) * (float(ENTRANCES[i][1]) - 0.45)
		var branch := PackedVector2Array([door, approach])
		if i != 2:
			var spur := _facility_spur(approach)
			if not spur.is_empty():
				_spurs.append(spur)
				branch.append_array(spur.slice(1))
			else:
				branch.append(_nearest_on_loop(approach))
		_routes.append({"id": "porch.%d" % (16 + i), "points": branch, "width": 2.8})
	_routes.append({"id": "boardwalk", "points": _deck_path, "width": 2.7})
	_scenery_path = _line_path(Vector2(-201.6, 149.0), Vector2(-172.4, 145.8), 14)
	_stream = PackedVector2Array([
		Vector2(-167.2, 193.0), Vector2(-166.4, 186.0), Vector2(-165.2, 179.0),
		Vector2(-164.0, 173.2), Vector2(-162.4, 168.6), Vector2(-160.6, 166.6),
	])
	# 水面高程：北端山泉高，入湖处略高于湖面，形成小跌水。
	_stream_levels = [1.72, 1.26, 0.82, 0.36, -0.04, -0.32]
	_stream_bounds = _bounds(_stream).grow(3.21)
	# Index the original flattening lines, not the extended visible paving.
	# Each segment goes into every cell it can influence, including across a cell edge.
	for line: PackedVector2Array in [_loop] + _spurs:
		for i in line.size()-1:
			var a := line[i]
			var b := line[i+1]
			var lo := Vector2i(((a.min(b)-Vector2.ONE*(FLAT_LIMIT+.01))/TRAIL_CELL).floor())
			var hi := Vector2i(((a.max(b)+Vector2.ONE*(FLAT_LIMIT+.01))/TRAIL_CELL).floor())
			for x in range(lo.x,hi.x+1):
				for z in range(lo.y,hi.y+1):
					var key := Vector2i(x,z)
					if not _trail_cells.has(key):
						_trail_cells[key] = []
					_trail_cells[key].append([a,b])

# Only for tests within FLAT_LIMIT metres. More distant points are already flat=1.
static func _near_trail(p: Vector2) -> float:
	var cell := Vector2i((p/TRAIL_CELL).floor())
	var best := FLAT_LIMIT
	if _trail_cells.has(cell):
		for edge in _trail_cells[cell]:
			best = minf(best, _distance_to_segment(p,edge[0],edge[1]))
	return best

static func _nearest_on_loop(p: Vector2) -> Vector2:
	var closest := _loop[0]
	for i in _loop.size():
		var foot := Geometry2D.get_closest_point_to_segment(p, _loop[i - 1], _loop[i])
		if p.distance_squared_to(foot) < p.distance_squared_to(closest):
			closest = foot
	return closest

static func _bridge_spur(from: Vector2, near: Vector2) -> PackedVector2Array:
	var a := from
	var b := near
	var mid := (a + b) * 0.5 + Vector2(-(b.y - a.y), b.x - a.x).normalized() * 1.1
	return _quadratic(a, mid, b, 7)

static func _facility_spur(approach: Vector2) -> PackedVector2Array:
	var best := Vector2.ZERO
	var best_d := 9999.0
	for p in _loop:
		var d := p.distance_to(approach)
		if d < best_d:
			best_d = d
			best = p
	if best_d < 2.4 or best_d > 22.0:
		return PackedVector2Array()
	var mid := (approach + best) * 0.5 + Vector2(-(best.y - approach.y), best.x - approach.x).normalized() * 0.8
	return _quadratic(approach, mid, best, 6)

static func _protection(p: Vector2) -> float:
	var flat := smoothstep(2.9, FLAT_LIMIT, _near_trail(p))
	for pad in _pads:
		var center: Vector2 = pad[0]
		var radius: float = pad[1]
		flat = minf(flat, smoothstep(radius, radius + 2.6, p.distance_to(center)))
	return flat

# ——————————————————————————————————————————————
# 地面网格
# ——————————————————————————————————————————————

static func _build_ground(root: Node3D) -> void:
	var indices := Geometry2D.triangulate_polygon(_polygon)
	if indices.is_empty():
		push_error("[NatureWilds] 多边形三角化失败")
		return
	var tris: Array = []
	for i in range(0, indices.size(), 3):
		_subdivide(_polygon[int(indices[i])], _polygon[int(indices[i + 1])], _polygon[int(indices[i + 2])], 0, tris)
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var faces := PackedVector3Array()
	var vertices := PackedVector3Array()
	var lookup := {}
	# Height, normal, colour and UV depend only on the exact point. Reuse them
	# without rounding coordinates or simplifying any triangles. The trail shader
	# uses no normal map, so no tangent generation is needed.
	for tri: Array in tris:
		if (tri[1] - tri[0]).cross(tri[2] - tri[0]) < 0.0:
			var swap: Vector2 = tri[1]
			tri[1] = tri[2]
			tri[2] = swap
		for p: Vector2 in tri:
			if not lookup.has(p):
				var data := _ground_vertex(p)
				lookup[p] = vertices.size()
				vertices.append(data[0])
				_emit_ground(st,data)
			var index: int = lookup[p]
			st.add_index(index)
			faces.append(vertices[index])
	var mesh := st.commit()
	var instance := MeshInstance3D.new()
	instance.name = "NatureGroundMesh"
	instance.mesh = mesh
	var material := ShaderMaterial.new()
	material.shader = FOREST_TRAIL
	var rect := _bounds(_polygon)
	material.set_shader_parameter("trail_mask", ImageTexture.create_from_image(_trail_mask(rect)))
	material.set_shader_parameter("trail_rect", Vector4(rect.position.x, rect.position.y, rect.size.x, rect.size.y))
	instance.material_override = material
	# 单块 230m 地形进入太阳阴影贴图会在自身表面产生大片自阴影，
	# 表现是地面与贴地物件整体发黑；地面不投影，树影仍由树冠投射。
	instance.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(instance)
	var body := StaticBody3D.new()
	body.name = "NatureGroundCollision"
	var shape_node := CollisionShape3D.new()
	var concave := ConcavePolygonShape3D.new()
	concave.set_faces(faces)
	concave.backface_collision = true
	shape_node.shape = concave
	body.add_child(shape_node)
	root.add_child(body)
	print("[NatureWilds] ground tris=%d" % tris.size())

static func _subdivide(a: Vector2, b: Vector2, c: Vector2, depth: int, out_tris: Array) -> void:
	if depth >= SUBDIVISIONS:
		out_tris.append([a, b, c])
		return
	var ab := (a + b) * 0.5
	var bc := (b + c) * 0.5
	var ca := (c + a) * 0.5
	_subdivide(a, ab, ca, depth + 1, out_tris)
	_subdivide(ab, b, bc, depth + 1, out_tris)
	_subdivide(ca, bc, c, depth + 1, out_tris)
	_subdivide(ab, bc, ca, depth + 1, out_tris)

static func _ground_vertex(p: Vector2) -> Array:
	var h := height_local(p.x, p.y)
	var eps := 1.0
	var hx := height_local(p.x + eps, p.y) - height_local(p.x - eps, p.y)
	var hz := height_local(p.x, p.y + eps) - height_local(p.x, p.y - eps)
	var normal := Vector3(-hx, 2.0 * eps, -hz).normalized()
	var slope := 1.0 - clampf(normal.y, 0.0, 1.0)
	var edge := _distance_to_polygon_edge(p.x, p.y, _polygon)
	var grain := float(_hash2(int(p.x * 4.0), int(p.y * 4.0)) % 100) / 100.0
	var grass := Color("#B3D598")
	var deep := Color("#8CB877")
	var color := grass.lerp(deep, clampf(0.22 + slope * 3.4 + grain * 0.22, 0.0, 0.9))
	if edge < 2.2:
		color = color.darkened(0.10)
	var wet := absf(h - WATER_LEVEL)
	if wet < 0.42:
		color = color.lerp(Color("#C9BA92"), clampf(1.0 - wet / 0.42, 0.0, 1.0) * 0.55)
	color = color * (0.94 + grain * 0.10)
	return [Vector3(p.x, h, p.y), normal, color.srgb_to_linear(), Vector2(p.x, p.y)]

static func _emit_ground(st: SurfaceTool, data: Array) -> void:
	st.set_normal(data[1])
	st.set_color(data[2])
	st.set_uv(data[3])
	st.add_vertex(data[0])

# ——————————————————————————————————————————————
# 步道
# ——————————————————————————————————————————————

# One union of signed distances on the terrain. R is the footprint of the entire
# network, G marks stone at porches and landings. Both channels encode ±2.5 m.
static func _trail_mask(rect: Rect2) -> Image:
	var data := PackedByteArray()
	data.resize(MASK_SIZE * MASK_SIZE * 2)
	for route in _routes:
		var points: PackedVector2Array = route.points
		var radius: float = route.width * 0.5
		if route.id == "boardwalk":
			_stamp(data, rect, points[0], _nearest_on_loop(points[0]), radius, true)
			continue
		var porch: bool = route.id.begins_with("porch.")
		for i in range(1, points.size()):
			_stamp(data, rect, points[i-1], points[i], radius, porch)
		if route.id.begins_with("spur."):
			# Broaden the bridgeheads to the full rope deck, then taper into the bend.
			var mouth := 3.38 if route.id == "spur.0" else 2.94
			for i in 5:
				_stamp(data, rect, points[i], points[i + 1], lerpf(mouth, radius, i / 4.0), true)
	return Image.create_from_data(MASK_SIZE, MASK_SIZE, false, Image.FORMAT_RG8, data)

static func _stamp(data: PackedByteArray, rect: Rect2, a: Vector2, b: Vector2, radius: float, stone: bool) -> void:
	var step := rect.size / float(MASK_SIZE)
	var pad := Vector2.ONE * (radius + MASK_RADIUS)
	var low := ((a.min(b) - pad - rect.position) / step).floor().max(Vector2.ZERO)
	var high := ((a.max(b) + pad - rect.position) / step).ceil().min(Vector2.ONE * MASK_SIZE)
	var ab := b - a
	var inv_len_sq := 1.0 / maxf(ab.length_squared(), 0.0001)
	for z in range(int(low.y), int(high.y)):
		var dz := rect.position.y + (z + 0.5) * step.y - a.y
		for x in range(int(low.x), int(high.x)):
			var delta := Vector2(rect.position.x + (x + 0.5) * step.x - a.x, dz)
			var d := (delta - ab * clampf(delta.dot(ab) * inv_len_sq, 0.0, 1.0)).length()
			var value := clampi(roundi((0.5 + (radius - d) / (2.0 * MASK_RADIUS)) * 255.0), 0, 255)
			var pixel := (z * MASK_SIZE + x) * 2
			data[pixel] = maxi(data[pixel], value)
			if stone:
				data[pixel + 1] = maxi(data[pixel + 1], value)

# ——————————————————————————————————————————————
# 湖 / 溪
# ——————————————————————————————————————————————

static func _build_lake(root: Node3D) -> void:
	var water := MeshInstance3D.new()
	water.name = "NatureLake"
	var cylinder := CylinderMesh.new()
	cylinder.top_radius = LAKE_RADIUS + 1.4
	cylinder.bottom_radius = LAKE_RADIUS + 1.4
	cylinder.height = 0.05
	cylinder.radial_segments = 48
	water.mesh = cylinder
	water.position = Vector3(LAKE_CENTER.x, WATER_LEVEL, LAKE_CENTER.y)
	var material := ShaderMaterial.new()
	material.shader = GARDEN.WATER
	water.material_override = material
	water.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(water)
	var pads: Array = []
	for index in 46:
		var angle := float(_hash2(index, 31) % 628) / 100.0
		var radius := LAKE_RADIUS * (0.28 + float(_hash2(index, 37) % 62) / 100.0)
		var p := LAKE_CENTER + Vector2(cos(angle), sin(angle)) * radius
		pads.append(_xform(Vector3(p.x, WATER_LEVEL + 0.03, p.y), angle, Vector3(0.55, 0.10, 0.55)))
	var pad_mesh := CylinderMesh.new()
	pad_mesh.top_radius = 0.55
	pad_mesh.bottom_radius = 0.55
	pad_mesh.height = 0.04
	pad_mesh.radial_segments = 8
	var pad_node := _multimesh(root, pad_mesh, pads, Color("#5E8F55"), "NatureLilyPads")
	if pad_node != null:
		pad_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

static func _build_stream(root: Node3D) -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var half := 1.25
	var count := _stream.size()
	for i in count - 1:
		var a := _stream[i]
		var b := _stream[i + 1]
		var dir := (b - a).normalized()
		var n := Vector2(-dir.y, dir.x) * half
		var a_l := a + n
		var a_r := a - n
		var b_l := b + n
		var b_r := b - n
		var y0 := float(_stream_level_at(a)[1])
		var y1 := float(_stream_level_at(b)[1])
		for v in [
			[Vector3(a_l.x, y0, a_l.y), Vector2(a_l.x, a_l.y)],
			[Vector3(a_r.x, y0, a_r.y), Vector2(a_r.x, a_r.y)],
			[Vector3(b_r.x, y1, b_r.y), Vector2(b_r.x, b_r.y)],
			[Vector3(a_l.x, y0, a_l.y), Vector2(a_l.x, a_l.y)],
			[Vector3(b_r.x, y1, b_r.y), Vector2(b_r.x, b_r.y)],
			[Vector3(b_l.x, y1, b_l.y), Vector2(b_l.x, b_l.y)],
		]:
			st.set_normal(Vector3.UP)
			st.set_uv(v[1])
			st.add_vertex(v[0])
	var mesh := st.commit()
	if mesh != null:
		var water := MeshInstance3D.new()
		water.name = "NatureStream"
		water.mesh = mesh
		var material := ShaderMaterial.new()
		material.shader = load("res://shaders/shell_water.gdshader")
		if material.shader != null:
			water.material_override = material
		water.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		root.add_child(water)
	var mouth := MeshInstance3D.new()
	mouth.name = "NatureStreamMouth"
	var mouth_mesh := CylinderMesh.new()
	mouth_mesh.top_radius = 1.7
	mouth_mesh.bottom_radius = 1.9
	mouth_mesh.height = 0.06
	mouth_mesh.radial_segments = 14
	mouth.mesh = mouth_mesh
	mouth.position = Vector3(-160.6, WATER_LEVEL + 0.05, 166.6)
	mouth.material_override = Palette.material(Palette.ivory_light())
	mouth.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(mouth)
	# 溪石与源头泉眼
	var rocks: Array = []
	for index in 26:
		var t := float(index) / 26.0
		var p := _polyline_point(_stream, t)
		var offset := Vector2(-1.0, 0.0).rotated(float(index) * 1.7) * (1.2 + float(_hash2(index, 43) % 80) / 100.0)
		var rp := Vector2(p.x + offset.x * 0.8, p.y + offset.y * 0.8)
		var scale := 0.4 + float(index % 3) * 0.18
		rocks.append(_xform(Vector3(rp.x, height_local(rp.x, rp.y) + 0.10, rp.y), float(index), Vector3(scale, 0.3 + float(index % 2) * 0.16, scale)))
	for index in 7:
		var angle := TAU * float(index) / 7.0
		var rp := Vector2(-167.2 + cos(angle) * 1.5, 193.0 + sin(angle) * 1.3)
		rocks.append(_xform(Vector3(rp.x, height_local(rp.x, rp.y) + 0.18, rp.y), angle, Vector3(0.55, 0.45, 0.55)))
	var rock_mesh := SphereMesh.new()
	rock_mesh.radius = 0.6
	rock_mesh.height = 0.75
	rock_mesh.radial_segments = 6
	rock_mesh.rings = 3
	var rock_node := _multimesh(root, rock_mesh, rocks, Color("#8B8578"), "NatureStreamRocks")
	if rock_node != null:
		rock_node.material_override = ROCK_MAT.plaster_material(Color("#8B8578"), 0.95)

# ——————————————————————————————————————————————
# 木栈道 / 桥 / 栈桥
# ——————————————————————————————————————————————

static func _build_boardwalks(root: Node3D) -> void:
	_boardwalk(root, CREEK_A, CREEK_B, 3.8, 0.16, true, true, "NatureCreekBridge")
	if _deck_path.size() > 1:
		_boardwalk(root, _deck_path[0], _deck_path[_deck_path.size() - 1], 2.7, 0.22, true, true, "NatureDeckWalk")
	if _scenery_path.size() > 1:
		_boardwalk(root, _scenery_path[0], _scenery_path[_scenery_path.size() - 1], 2.5, 0.16, true, true, "NaturePier")

static func _boardwalk(root: Node3D, from: Vector2, to: Vector2, width: float, lift: float, left_rail: bool, right_rail: bool, node_name: String) -> void:
	var delta := to - from
	var length := delta.length()
	if length < 1.0:
		return
	var dir := delta / length
	var yaw := atan2(dir.x, dir.y)
	var mid := (from + to) * 0.5
	var base_y := maxf(height_local(from.x, from.y), height_local(to.x, to.y)) + lift
	var group := Node3D.new()
	group.name = node_name
	root.add_child(group)
	# Crosswise planks sit on one dark backing. The unchanged walk box carries the player.
	Geo.box(group, Vector3(width - .14, .13, length), Vector3(mid.x, base_y - .064, mid.y), Palette.wood_dark(), "Deck", false, yaw)
	_lay_planks(group, from, to, width, base_y, yaw)
	for end_value in [[from, -1.0], [to, 1.0]]:
		var p: Vector2 = end_value[0]
		var sign_value: float = end_value[1]
		Geo.box(group, Vector3(width, 0.10, 1.0), Vector3(p.x, base_y - 0.06, p.y) - Vector3(dir.x, 0, dir.y) * sign_value * 0.35, Palette.wood_dark(), "Ramp", false, yaw)
	var posts: Array = []
	var post_count := maxi(2, int(ceil(length / 2.6)))
	for i in post_count + 1:
		var t := float(i) / float(post_count)
		var p := from.lerp(to, t)
		for side in [-1.0, 1.0]:
			var offset := Vector2(-dir.y, dir.x) * (width * 0.5 - 0.12) * float(side)
			posts.append(_xform(Vector3(p.x + offset.x, base_y - 1.14, p.y + offset.y), yaw, Vector3(1.0, 2.6, 1.0)))
	var post_mesh := BoxMesh.new()
	post_mesh.size = Vector3(0.16, 0.9, 0.16)
	var post_node := _multimesh(group, post_mesh, posts, Palette.wood_dark(), "Posts")
	if post_node != null:
		post_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var rail_posts: Array = []
	var rails: Array = []
	var sides: Array = []
	if left_rail:
		sides.append(-1.0)
	if right_rail:
		sides.append(1.0)
	for side in sides:
		var offset := Vector2(-dir.y, dir.x) * (width * 0.5 - 0.10) * float(side)
		# The last bay opens towards the observation hut, clear of the arrival marker.
		var bays := post_count - 1 if node_name == "NatureDeckWalk" and side < 0 else post_count
		for i in bays + 1:
			var t := float(i) / float(post_count)
			var p := from.lerp(to, t) + offset
			rail_posts.append(_xform(Vector3(p.x, base_y + 0.52, p.y), yaw, Vector3(1.0, 1.05, 1.0)))
		for i in bays:
			var t0 := float(i) / float(post_count)
			var t1 := float(i + 1) / float(post_count)
			var p0 := from.lerp(to, t0) + offset
			var p1 := from.lerp(to, t1) + offset
			var mid_p := (p0 + p1) * 0.5
			var seg_len := p0.distance_to(p1)
			rails.append(_xform(Vector3(mid_p.x, base_y + 0.98, mid_p.y), yaw, Vector3(1.0, 1.0, seg_len)))
			rails.append(_xform(Vector3(mid_p.x, base_y + 0.55, mid_p.y), yaw, Vector3(1.0, 1.0, seg_len)))
	var rail_post_mesh := BoxMesh.new()
	rail_post_mesh.size = Vector3(0.115, 1.08, 0.115)
	var rail_post_node := _multimesh(group, rail_post_mesh, rail_posts, Palette.wood_dark(), "RailPosts")
	if rail_post_node != null:
		rail_post_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var rail_mesh := BoxMesh.new()
	rail_mesh.size = Vector3(0.09, 0.09, 1.0)
	var rail_node := _multimesh(group, rail_mesh, rails, Palette.wood(), "Rails")
	if rail_node != null:
		rail_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var body := StaticBody3D.new()
	body.name = "WalkCollision"
	var shape_node := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = Vector3(width, 0.24, length)
	shape_node.shape = shape
	body.add_child(shape_node)
	body.position = Vector3(mid.x, base_y - 0.02, mid.y)
	body.rotation.y = yaw
	group.add_child(body)

static func _lay_planks(root: Node3D, a: Vector2, b: Vector2, width: float, y: float, yaw: float) -> void:
	var length := a.distance_to(b)
	var count := ceili(length / .34)
	var board := BoxMesh.new()
	board.size = Vector3(width, .108, length / count - .012)
	var batch := MultiMesh.new()
	batch.transform_format = MultiMesh.TRANSFORM_3D
	batch.use_colors = true
	batch.mesh = board
	batch.instance_count = count
	var pegs: Array = []
	var across := Vector2(cos(yaw), -sin(yaw))
	for i in count:
		var p := a.lerp(b, (i + .5) / count)
		var variation := float(_hash2(i, 193) % 100) / 100.
		var tone := Color("#A57049").lerp(Color("#CB955E"), variation)
		var size := Vector3(.991 + variation * .02, 1., 1.)
		batch.set_instance_transform(i, _xform(Vector3(p.x, y + .046, p.y), yaw, size))
		batch.set_instance_color(i, tone.srgb_to_linear())
		for side in [-1., 1.]:
			var bolt := p + across * (width * .5 - .29) * float(side)
			pegs.append(_xform(Vector3(bolt.x, y + .10, bolt.y), yaw, Vector3.ONE))
	var material := StandardMaterial3D.new()
	material.vertex_color_use_as_albedo = true
	material.roughness = .91
	var planks := MultiMeshInstance3D.new()
	planks.name = "CrossPlanks"
	planks.multimesh = batch
	planks.material_override = material
	planks.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(planks)
	var head := CylinderMesh.new()
	head.top_radius = .024
	head.bottom_radius = .032
	head.height = .013
	head.radial_segments = 6
	var node := _multimesh(root, head, pegs, Palette.wood_dark(), "Pegs")
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	node.visibility_range_end = 21.

# ——————————————————————————————————————————————
# 岩壁
# ——————————————————————————————————————————————

static func _build_rock_walls(root: Node3D) -> void:
	var walls := [
		[PackedVector2Array([Vector2(-236.0, 148.0), Vector2(-239.0, 164.0), Vector2(-232.0, 181.0)]), 3.4],
		[PackedVector2Array([Vector2(-193.0, 199.0), Vector2(-177.0, 205.0), Vector2(-159.0, 206.0)]), 4.0],
		[PackedVector2Array([Vector2(-112.0, 178.0), Vector2(-119.0, 190.0)]), 2.8],
		[PackedVector2Array([Vector2(-96.9, 120.0), Vector2(-100.1, 108.0)]), 1.37],
	]
	var transforms: Array = []
	var collisions: Array = []
	for wall_value in walls:
		var points: PackedVector2Array = wall_value[0]
		var height: float = wall_value[1]
		for i in points.size() - 1:
			var a := points[i]
			var b := points[i + 1]
			var length := a.distance_to(b)
			if length < 0.1:
				continue
			var dir := (b - a) / length
			var yaw := atan2(dir.x, dir.y)
			var blocks := maxi(2, int(ceil(length / 3.2)))
			for k in blocks:
				var t := (float(k) + 0.5) / float(blocks)
				var p := a.lerp(b, t)
				var jitter := float(_hash2(i * 17 + k, 71) % 100) / 100.0
				var block_h := height * (0.49 + jitter * 0.48)
				var base := height_local(p.x, p.y)
				var origin := Vector3(p.x,base-.16,p.y)
				var angle := yaw + (jitter-.5)*.77
				var scale := Vector3(1.11+.26*jitter,block_h,1.81+.37*jitter)
				transforms.append(_xform(origin,angle,scale))
				collisions.append([origin+Vector3.UP*(block_h*.38),Vector3(1.82,block_h*.85,3.02),angle])
	var node := MultiMeshInstance3D.new()
	node.name = "NatureRockWall"
	var multi := MultiMesh.new()
	multi.transform_format = MultiMesh.TRANSFORM_3D
	multi.mesh = GARDEN._mesh("rock")
	multi.instance_count = transforms.size()
	for index in transforms.size():
		multi.set_instance_transform(index, transforms[index])
	node.multimesh = multi
	root.add_child(node)
	for item in collisions:
		var body := StaticBody3D.new()
		body.name = "RockWallCollision"
		body.position = item[0]
		body.rotation.y = item[2]
		var shape_node := CollisionShape3D.new()
		var shape := BoxShape3D.new()
		shape.size = item[1]
		shape_node.shape = shape
		body.add_child(shape_node)
		root.add_child(body)

# ——————————————————————————————————————————————
# 林地
# ——————————————————————————————————————————————

static func _plant_forest(root: Node3D) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 20261212
	var tall_points: Array = []
	var under_points: Array = []
	var attempts := 0
	while tall_points.size() < 167 and attempts < 3200:
		attempts += 1
		var p := _random_point(rng)
		if not _tree_spot_ok(p, tall_points, 6.2, true):
			continue
		tall_points.append(p)
	attempts = 0
	while under_points.size() < 156 and attempts < 2600:
		attempts += 1
		var p := _random_point(rng)
		if not _tree_spot_ok(p, under_points, 3.1, false):
			continue
		if _near_tall(p, tall_points, 2.2):
			continue
		under_points.append(p)
	var groups: Dictionary = {}
	for p in tall_points:
		var kind := _pick_kind(rng)
		var tone := rng.randi_range(0, 2)
		var key := "%s|%d" % [kind, tone]
		if not groups.has(key):
			groups[key] = {"kind": kind, "tone": tone, "items": []}
		var scale := rng.randf_range(0.86, 1.34)
		(groups[key]["items"] as Array).append({"p": p, "scale": scale, "yaw": rng.randf_range(0.0, TAU)})
	for p in under_points:
		var kind := "under" if rng.randf() < 0.72 else "shrub"
		var tone := rng.randi_range(0, 2)
		var key := "%s|%d" % [kind, tone]
		if not groups.has(key):
			groups[key] = {"kind": kind, "tone": tone, "items": []}
		var scale := rng.randf_range(0.75, 1.25)
		(groups[key]["items"] as Array).append({"p": p, "scale": scale, "yaw": rng.randf_range(0.0, TAU)})
	# Different tone groups may share a mesh. Keep each instance's original
	# colour, but partition by location so a shadow cascade needn't draw the island.
	var stands := {}
	var species := {}
	var trunk_transforms: Array = []
	var trunk_scales: Array = []
	var canopy_positions: Array = []
	for key in groups:
		var group: Dictionary = groups[key]
		var items: Array = group["items"]
		if items.is_empty():
			continue
		var variant := _tree_variant(str(group["kind"]), int(group["tone"]))
		var mesh := GARDEN._mesh(variant)
		if mesh == null:
			continue
		var t := 0
		if not stands.has(mesh):
			stands[mesh] = {}
			species[mesh] = variant
		var cells: Dictionary = stands[mesh]
		for entry in items:
			var p: Vector2 = entry["p"]
			var scale: float = entry["scale"] * (.51 if group.kind == "under" else 1.0)
			if group.kind != "shrub" and GARDEN.blocks_view(p.x,p.y,4.76*scale+.68): continue
			var y := height_local(p.x, p.y)
			var transform := _xform(Vector3(p.x, y, p.y), float(entry["yaw"]), Vector3.ONE * scale)
			var cell := Vector2i((p / 48.0).floor())
			if not cells.has(cell):
				cells[cell] = []
			var tone_value := 0.82 + float((t * 37 + 11) % 23) / 100.0
			cells[cell].append([transform, Color(tone_value * 1.04, tone_value, tone_value * 0.92)])
			t += 1
			if str(group["kind"]) != "shrub" and str(group["kind"]) != "under":
				trunk_transforms.append(Vector3(p.x, y + 1.7 * scale, p.y))
				trunk_scales.append(scale)
				canopy_positions.append(Vector3(p.x, y + 6.1 * scale, p.y))
	var count := 0
	for mesh: Mesh in stands:
		for batch: Array in stands[mesh].values():
			var multi := MultiMesh.new()
			multi.transform_format = MultiMesh.TRANSFORM_3D
			multi.mesh = mesh
			multi.use_colors = true
			multi.instance_count = batch.size()
			for i in batch.size():
				multi.set_instance_transform(i,batch[i][0])
				multi.set_instance_color(i,batch[i][1])
			var node := MultiMeshInstance3D.new()
			node.name = "NatureTrees_%d" % count
			count += 1
			node.multimesh = multi
			if species[mesh] == "shrub":
				node.visibility_range_end = 95.
			else:
				GARDEN.tree_distance(node, species[mesh])
			root.add_child(node)
	if not trunk_transforms.is_empty():
		var trunk_body := StaticBody3D.new()
		trunk_body.name = "NatureTrunks"
		for i in trunk_transforms.size():
			var shape_node := CollisionShape3D.new()
			var shape := CylinderShape3D.new()
			shape.radius = 0.42 * float(trunk_scales[i])
			shape.height = 3.2 * float(trunk_scales[i])
			shape_node.shape = shape
			shape_node.position = trunk_transforms[i]
			trunk_body.add_child(shape_node)
		root.add_child(trunk_body)
	if not canopy_positions.is_empty():
		var canopy_body := StaticBody3D.new()
		canopy_body.name = "NatureCanopies"
		canopy_body.collision_layer = 8
		canopy_body.collision_mask = 0
		for pos in canopy_positions:
			var shape_node := CollisionShape3D.new()
			var sphere := SphereShape3D.new()
			sphere.radius = 2.56
			shape_node.shape = sphere
			shape_node.position = pos
			canopy_body.add_child(shape_node)
		root.add_child(canopy_body)
	print("[NatureWilds] trees tall=%d under=%d groups=%d" % [tall_points.size(), under_points.size(), count])

static func _tree_spot_ok(p: Vector2, existing: Array, min_d: float, tall: bool) -> bool:
	if not Geometry2D.is_point_in_polygon(p, _polygon):
		return false
	if _distance_to_polygon_edge(p.x, p.y, _polygon) < 4.2:
		return false
	if p.distance_to(LAKE_CENTER) < LAKE_RADIUS + 1.6:
		return false
	if _near_trail(p) < 4.6:
		return false
	if _distance_to_polyline(p, _stream) < 2.6:
		return false
	for pad in _pads:
		if p.distance_to(pad[0]) < float(pad[1]) + 3.4:
			return false
	for other in existing:
		if p.distance_to(other) < min_d:
			return false
	if tall:
		if p.distance_to(ARRIVAL) < 17.0:
			return false
		if p.distance_to(Vector2(-168.0, 107.0)) < 15.5:
			return false
		if _distance_to_segment(p, ARRIVAL, DECK) < 9.5 and p.x > -196.0:
			return false
		if _distance_to_segment(p, Vector2(-201.0, 149.0), Vector2(-181.0, 146.2)) < 5.0:
			return false
		var h := height_local(p.x, p.y)
		if h < WATER_LEVEL + 0.45:
			return false
		var slope := absf(height_local(p.x + 1.0, p.y) - h) + absf(height_local(p.x, p.y + 1.0) - h)
		if slope > 1.1:
			return false
	return true

static func _near_tall(p: Vector2, tall: Array, d: float) -> bool:
	for other in tall:
		if p.distance_to(other) < d:
			return true
	return false

static func _pick_kind(rng: RandomNumberGenerator) -> String:
	var roll := rng.randf()
	if roll < 0.38:
		return "pine"
	if roll < 0.68:
		return "oak"
	if roll < 0.88:
		return "broad"
	return "birch"

static func _random_point(rng: RandomNumberGenerator) -> Vector2:
	var bounds := _bounds(_polygon)
	return Vector2(rng.randf_range(bounds.position.x, bounds.position.x + bounds.size.x), rng.randf_range(bounds.position.y, bounds.position.y + bounds.size.y))

# ——————————————————————————————————————————————
# 程序化树
# ——————————————————————————————————————————————

static func _tree_variant(kind: String, tone: int) -> String:
	var model := "elm" if tone == 0 else "maple"
	match kind:
		"pine": model = "spruce"
		"shrub": model = "shrub"
		"birch": model = "blossom" if tone == 2 else "maple"
	return model

static func _scatter_cover(root: Node3D) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 771205
	var grass: Array = []
	for cluster in 210:
		var center := _random_point(rng)
		if not _cover_ok(center, 0.9):
			continue
		var count := rng.randi_range(3, 8)
		for i in count:
			var p := center + Vector2(rng.randf_range(-1.3, 1.3), rng.randf_range(-1.3, 1.3))
			if not _cover_ok(p, 0.35):
				continue
			grass.append(_xform(Vector3(p.x, height_local(p.x, p.y) + 0.02, p.y), rng.randf_range(0.0, TAU), Vector3.ONE * rng.randf_range(0.8, 1.5)))
	_field_plants(root, "tuft", grass, "NatureGrass")
	var buckets := [[], [], []]
	for cluster in 52:
		var center := _random_point(rng)
		if not _cover_ok(center, 1.1):
			continue
		if rng.randf() < 0.45 and center.distance_to(Vector2(-168.0, 107.0)) > 22.0:
			continue
		for i in rng.randi_range(4, 7):
			var p := center + Vector2(rng.randf_range(-0.8, 0.8), rng.randf_range(-0.8, 0.8))
			if not _cover_ok(p, 0.3):
				continue
			buckets[rng.randi_range(0, 2)].append(_xform(Vector3(p.x, height_local(p.x, p.y) + 0.02, p.y), rng.randf_range(0.0, TAU), Vector3.ONE * rng.randf_range(1.0, 1.6)))
	var flowers := GARDEN.FIELD_FLOWERS
	for index in 3:
		_field_plants(root, flowers[index], buckets[index], "NatureFlowers_%d" % index)
	var rocks: Array = []
	for index in 46:
		var p := _random_point(rng)
		if not Geometry2D.is_point_in_polygon(p, _polygon) or _distance_to_polygon_edge(p.x, p.y, _polygon) < 2.0:
			continue
		if p.distance_to(LAKE_CENTER) < 23.0:
			continue
		if _near_trail(p) < 3.0:
			continue
		var scale := rng.randf_range(0.45, 1.35)
		rocks.append([p, scale, rng.randf_range(0.0, TAU)])
	_multimesh_props(root, "nat-rock-a", rocks, "NatureRocks")
	var logs: Array = []
	var stumps: Array = []
	var mushrooms: Array = []
	for index in 9:
		var p := _random_point(rng)
		if not _cover_ok(p, 2.2):
			continue
		logs.append([p, rng.randf_range(0.0, TAU)])
	for index in 7:
		var p := _random_point(rng)
		if not _cover_ok(p, 1.6):
			continue
		stumps.append([p, rng.randf_range(0.0, TAU)])
	for index in 26:
		var p := _random_point(rng)
		if not _cover_ok(p, 0.5):
			continue
		mushrooms.append([p, rng.randf_range(0.0, TAU)])
	_prop_scene(root, "nat-log", logs, 1.0, "NatureLogs")
	_prop_scene(root, "nat-stump", stumps, 1.0, "NatureStumps")
	_prop_scene(root, "nat-mushroom", mushrooms, 1.0, "NatureMushrooms")
	var reeds: Array = []
	for cluster in 10:
		var angle := rng.randf_range(0.0, TAU)
		var radius := LAKE_RADIUS + rng.randf_range(-1.0, 1.6)
		var center := LAKE_CENTER + Vector2(cos(angle), sin(angle)) * radius
		for i in rng.randi_range(8, 14):
			var p := center + Vector2(rng.randf_range(-2.0, 2.0), rng.randf_range(-2.0, 2.0))
			if p.distance_to(LAKE_CENTER) > LAKE_RADIUS + 2.2:
				continue
			if not Geometry2D.is_point_in_polygon(p, _polygon):
				continue
			reeds.append(_xform(Vector3(p.x, WATER_LEVEL + 0.01, p.y), angle + rng.randf_range(-0.6, 0.6), Vector3(0.9, rng.randf_range(0.7, 1.15), 0.9)))
	var reed_mesh := CylinderMesh.new()
	reed_mesh.top_radius = 0.035
	reed_mesh.bottom_radius = 0.06
	reed_mesh.height = 1.1
	reed_mesh.radial_segments = 5
	var reed_node := _multimesh(root, reed_mesh, reeds, Color("#7C9552"), "NatureReeds")
	if reed_node != null:
		reed_node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

# Along the paths, arrange planting in groups rather than scattering single flowers.
# Put short, bright borders nearest the player and set taller fronds back on the slope.
static func _plant_verges(root: Node3D, shell: Dictionary) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 802693
	var batches := {}
	var clear := PackedVector2Array([SIGN])
	for key in ["npcAnchors", "ambientNpcs", "explorationPoints"]:
		for anchor in shell.get(key, []):
			if anchor.islandId == ISLAND_ID:
				clear.append(Vector2(anchor.position[0], anchor.position[2]))
	var triangles := Geometry2D.triangulate_polygon(_polygon)
	var colors := ["verge_gold", "verge_blue", "verge_coral"]
	# Frame each door without putting a plant across its threshold or the interaction marker.
	for i in ENTRANCES.size():
		var center: Vector2 = _pads[i][0]
		var face := center.direction_to(ENTRANCES[i][0])
		var across := Vector2(-face.y, face.x)
		var porch := center + face * float(ENTRANCES[i][1])
		for side in [-1., 1.]:
			var flank := across * float(side)
			for j in 3:
				var point := porch + flank * (2.52 + 1.53 * j) + face * (0.95 + .23 * (j % 2))
				var kind: String = ENTRANCES[i][3] if j != 1 else colors[(i + 1) % 3]
				_verge_item(batches, clear, triangles, point, flank, kind, 1.09 - .09 * j)
			_verge_item(batches, clear, triangles, porch + flank * 2.37 + face * 2.61, face, "verge_fern", .96)
	# Alternate small drifts and gaps. The two sides start independently on every curve.
	for route in _routes:
		if route.id.begins_with("porch."):
			continue
		var points: PackedVector2Array = route.points
		var loop: bool = route.id == "trail"
		for side in [-1., 1.]:
			var offset := rng.randf_range(.4, 3.8) if loop else 1.4
			for i in range(1, points.size()):
				var tangent := points[i - 1].direction_to(points[i])
				var out := Vector2(-tangent.y, tangent.x) * float(side)
				var length := points[i - 1].distance_to(points[i])
				while offset < length:
					var center := points[i - 1] + tangent * offset
					var radius := float(route.width) * .5
					if route.id.begins_with("spur."):
						radius += maxf(0., 1.5 - points[0].distance_to(center) * .44)
					var color := rng.randi_range(0, 2)
					var count := rng.randi_range(2, 4)
					for j in count:
						var p := center + tangent * (j - .5 * (count - 1)) * 1.65
						p += out * (radius + rng.randf_range(.69, 1.18))
						var kind: String = colors[color] if j < count - 1 else "verge_fern"
						var scale := rng.randf_range(.77, 1.12)
						_verge_item(batches, clear, triangles, p, tangent.rotated(rng.randf_range(-.21,.21)), kind, scale)
					var back := center + out * (radius + 2.04)
					var second: String = colors[(color + 1) % 3] if rng.randf() < .59 else "verge_rose"
					_verge_item(batches, clear, triangles, back, tangent.rotated(.37), second, rng.randf_range(1., 1.29))
					offset += rng.randf_range(4.8, 9.4) if loop else rng.randf_range(3.6, 5.3)
				offset -= length
	var nectar := {}
	for key in batches:
		var batch: Dictionary = batches[key]
		for pose: Transform3D in batch.items:
			GARDEN.butterfly_home(nectar, batch.kind, pose)
		var node := _multimesh(root, GARDEN._mesh(batch.kind), batch.items, Color.WHITE, "NatureVerge_" + key)
		if node != null:
			node.material_override = null
			node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
			node.visibility_range_end = 46.
			node.visibility_range_end_margin = 4.
	GARDEN.plant_butterflies(root, nectar)

static func _verge_item(batches: Dictionary, clear: PackedVector2Array, triangles: PackedInt32Array, p: Vector2, tangent: Vector2, kind: String, scale: float) -> void:
	if p.distance_to(LAKE_CENTER) < LAKE_RADIUS + 1.8 or _distance_to_polyline(p, _stream) < 2.15:
		return
	if _distance_to_segment(p, CREEK_A, CREEK_B) < 2.56 or _distance_to_polyline(p, _scenery_path) < 2.04:
		return
	for anchor in clear:
		if p.distance_squared_to(anchor) < 2.89:
			return
	for route in _routes:
		var points: PackedVector2Array = route.points
		if _distance_to_polyline(p, points) < float(route.width) * .5 + .53 * scale:
			return
		if route.id.begins_with("spur."):
			var heading := Vector2(32.4, -21.6) if route.id == "spur.0" else Vector2(90., 43.2)
			var radius := 3.38 if route.id == "spur.0" else 2.94
			if _distance_to_segment(p, points[0], points[0] + heading.normalized() * 10.) < radius + .6:
				return
	for i in ENTRANCES.size():
		var c: Vector2 = _pads[i][0]
		var face := c.direction_to(ENTRANCES[i][0])
		var width: float = ENTRANCES[i][2]
		if absf((p - c).cross(face)) < width + .7 and (p - c).dot(face) < float(ENTRANCES[i][1]) + .7 and p.distance_to(c) < 8.:
			return
	var pose := _surface_pose(p, tangent, triangles)
	if pose.basis.y.y < .91 or pose.origin.y < WATER_LEVEL + .18:
		return
	pose.basis = pose.basis.scaled_local(Vector3.ONE * scale)
	var key := "%s_%d_%d" % [kind, floori(p.x / 22.), floori(p.y / 22.)]
	if not batches.has(key):
		batches[key] = {"kind": kind, "items": []}
	batches[key].items.append(pose)

# Reconstruct the same triangle as _subdivide. Interpolating its vertices follows
# the actual collision surface, including slopes that cut across a path's shoulder.
static func _surface_pose(p: Vector2, tangent: Vector2, indices: PackedInt32Array) -> Transform3D:
	var steps := float(1 << SUBDIVISIONS)
	for i in range(0, indices.size(), 3):
		var a := _polygon[indices[i]]
		var b := _polygon[indices[i + 1]] - a
		var c := _polygon[indices[i + 2]] - a
		var determinant := b.cross(c)
		var u := (p - a).cross(c) / determinant
		var v := b.cross(p - a) / determinant
		if u < 0. or v < 0. or u + v > 1.:
			continue
		b /= steps
		c /= steps
		u *= steps
		v *= steps
		a += b * floorf(u) + c * floorf(v)
		u -= floorf(u)
		v -= floorf(v)
		if u + v > 1.:
			a += b + c
			b = -b
			c = -c
			u = 1. - u
			v = 1. - v
		var h := height_local(a.x, a.y)
		var db := height_local(a.x + b.x, a.y + b.y) - h
		var dc := height_local(a.x + c.x, a.y + c.y) - h
		var normal := Vector3(b.x, db, b.y).cross(Vector3(c.x, dc, c.y)).normalized()
		if normal.y < 0.:
			normal = -normal
		var x := Vector3(tangent.x, 0., tangent.y).slide(normal).normalized()
		return Transform3D(Basis(x, normal, x.cross(normal)), Vector3(p.x, h + db*u + dc*v, p.y))
	return Transform3D(Basis.IDENTITY, Vector3.DOWN * 100.)

static func _cover_ok(p: Vector2, margin: float) -> bool:
	if not Geometry2D.is_point_in_polygon(p, _polygon):
		return false
	if _distance_to_polygon_edge(p.x, p.y, _polygon) < 1.5 + margin:
		return false
	if p.distance_to(LAKE_CENTER) < LAKE_RADIUS + margin:
		return false
	if _near_trail(p) < TRAIL_WIDTH * 0.5 + 0.5 + margin:
		return false
	if _distance_to_polyline(p, _stream) < 1.2 + margin:
		return false
	for pad in _pads:
		if p.distance_to(pad[0]) < float(pad[1]) - 1.0 + margin:
			return false
	return true

# ——————————————————————————————————————————————
# 标牌
# ——————————————————————————————————————————————

static func _build_signpost(root: Node3D) -> void:
	# Face the walkway. The signs are offset from the wood so their type stays legible.
	var p := SIGN
	var sign := Node3D.new()
	sign.name = "TrailDirections"
	sign.position = Vector3(p.x,height_local(p.x,p.y),p.y)
	sign.rotation.y = 2.32
	root.add_child(sign)
	Geo.box(sign,Vector3(.19,2.94,.19),Vector3.UP*1.47,Palette.wood_dark(),"Post",false)
	Geo.box(sign,Vector3(.32,.18,.32),Vector3.UP*2.93,Palette.gold(),"PostCap",false)
	var rows := ["湖畔观察台","水文实验台","生态温室"]
	for i in rows.size():
		var center := Vector3((.28 if i == 1 else -.28),2.51-.47*i,.15)
		Geo.box(sign,Vector3(2.12,.419,.144),center,Palette.wood(),"Direction",false)
		Geo.box(sign,Vector3(2.,.356,.05),center+Vector3.BACK*.08,Palette.teal_dark(),"Face",false)
		var label := Geo.label(sign,rows[i],center+Vector3.BACK*.112,Palette.ivory_light(),_get_font(),38,.006)
		label.outline_size = 3
	Geo.add_box_collision(sign,Vector3(.4,2.9,.4),Vector3.UP*1.45,0.,"PostCollision")

static func _get_font() -> Font:
	if _font == null:
		_font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
	if _font == null:
		_font = ThemeDB.fallback_font
	return _font

# ——————————————————————————————————————————————
# 小工具
# ——————————————————————————————————————————————

static func _multimesh(root: Node3D, mesh: Mesh, transforms: Array, color: Color, node_name: String) -> MultiMeshInstance3D:
	if transforms.is_empty() or mesh == null:
		return null
	var node := MultiMeshInstance3D.new()
	node.name = node_name
	var multi := MultiMesh.new()
	multi.transform_format = MultiMesh.TRANSFORM_3D
	multi.mesh = mesh
	multi.instance_count = transforms.size()
	for index in transforms.size():
		multi.set_instance_transform(index, transforms[index])
	node.multimesh = multi
	node.material_override = Palette.material(color)
	root.add_child(node)
	return node

static func _field_plants(root: Node3D, key: String, transforms: Array, node_name: String) -> void:
	var group := _multimesh(root, GARDEN._mesh(key), transforms, Color.WHITE, node_name)
	if group != null:
		group.material_override = null
		group.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		group.visibility_range_end = 125.0

static func _multimesh_props(root: Node3D, asset_id: String, items: Array, node_name: String) -> void:
	if items.is_empty():
		return
	var mesh := _asset_mesh(asset_id)
	if mesh == null:
		return
	var transforms: Array = []
	for item in items:
		var p: Vector2 = item[0]
		var scale: float = item[1]
		var yaw: float = item[2]
		transforms.append(_xform(Vector3(p.x, height_local(p.x, p.y) + 0.12 * scale, p.y), yaw, Vector3.ONE * scale))
	var node := MultiMeshInstance3D.new()
	node.name = node_name
	var multi := MultiMesh.new()
	multi.transform_format = MultiMesh.TRANSFORM_3D
	multi.mesh = mesh
	multi.instance_count = transforms.size()
	for index in transforms.size():
		multi.set_instance_transform(index, transforms[index])
	node.multimesh = multi
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(node)

static func _prop_scene(root: Node3D, asset_id: String, items: Array, scale_mul: float, node_name: String) -> void:
	if items.is_empty():
		return
	var scene := _asset_scene(asset_id)
	if scene == null:
		return
	for item in items:
		var p: Vector2 = item[0]
		var yaw: float = item[1]
		var instance := scene.instantiate() as Node3D
		if instance == null:
			continue
		instance.position = Vector3(p.x, height_local(p.x, p.y), p.y)
		instance.rotation.y = yaw
		instance.scale = Vector3.ONE * scale_mul
		instance.name = node_name
		root.add_child(instance)

static func _asset_mesh(asset_id: String) -> Mesh:
	if _mesh_cache.has("mesh|" + asset_id):
		return _mesh_cache["mesh|" + asset_id]
	var scene := _asset_scene(asset_id)
	if scene == null:
		return null
	var instance := scene.instantiate()
	var mesh_instances := instance.find_children("*", "MeshInstance3D", true, false)
	var mesh: Mesh = null
	for node in mesh_instances:
		var mi := node as MeshInstance3D
		if mi.mesh != null and (mesh == null or mi.mesh.get_aabb().size.length() > mesh.get_aabb().size.length()):
			mesh = mi.mesh
	instance.queue_free()
	_mesh_cache["mesh|" + asset_id] = mesh
	return mesh

static func _asset_scene(asset_id: String) -> PackedScene:
	if _scene_cache.has(asset_id):
		return _scene_cache[asset_id]
	var path := "res://assets/models/%s.glb" % asset_id
	if not ResourceLoader.exists(path):
		push_warning("[NatureWilds] missing asset " + path)
		_scene_cache[asset_id] = null
		return null
	var packed: PackedScene = load(path)
	_scene_cache[asset_id] = packed
	return packed

static func _xform(pos: Vector3, yaw: float = 0.0, scale_v: Vector3 = Vector3.ONE, tilt: Vector3 = Vector3.ZERO) -> Transform3D:
	var basis := Basis.from_euler(Vector3(tilt.x, yaw, tilt.z)) * Basis.from_scale(scale_v)
	return Transform3D(basis, pos)

static func _to_polygon(value: Variant) -> PackedVector2Array:
	var points := PackedVector2Array()
	if typeof(value) != TYPE_ARRAY:
		return points
	for item in value:
		if typeof(item) == TYPE_ARRAY and (item as Array).size() >= 2:
			points.append(Vector2(float(item[0]), float(item[1])))
	return points

static func _bounds(polygon: PackedVector2Array) -> Rect2:
	var rect := Rect2(polygon[0], Vector2.ZERO)
	for p in polygon:
		rect = rect.expand(p)
	return rect

static func _distance_to_polygon_edge(x: float, z: float, polygon: PackedVector2Array) -> float:
	var p := Vector2(x, z)
	var best := 99999.0
	for index in polygon.size():
		best = minf(best, _distance_to_segment(p, polygon[index], polygon[(index + 1) % polygon.size()]))
	return best

static func _distance_to_segment(p: Vector2, a: Vector2, b: Vector2) -> float:
	var ab := b - a
	var length_sq := ab.length_squared()
	if length_sq < 0.0001:
		return p.distance_to(a)
	var t := clampf((p - a).dot(ab) / length_sq, 0.0, 1.0)
	return p.distance_to(a + ab * t)

static func _distance_to_polyline(p: Vector2, points: PackedVector2Array) -> float:
	if points.size() < 2:
		return 99999.0
	var best := 99999.0
	for index in points.size() - 1:
		best = minf(best, _distance_to_segment(p, points[index], points[index + 1]))
	return best

## 返回 [到溪心距离, 该处水面高度]。
static func _stream_level_at(p: Vector2) -> Array:
	if _stream.size() < 2 or _stream_levels.is_empty():
		return [99999.0, STREAM_LEVEL]
	var total := 0.0
	var seg_lengths: Array = []
	for index in _stream.size() - 1:
		var seg := _stream[index].distance_to(_stream[index + 1])
		seg_lengths.append(seg)
		total += seg
	var best_d := 99999.0
	var best_s := 0.0
	var walked := 0.0
	for index in _stream.size() - 1:
		var a := _stream[index]
		var ab := _stream[index + 1] - a
		var length_sq := ab.length_squared()
		var u := 0.0
		if length_sq > 0.0001:
			u = clampf((p - a).dot(ab) / length_sq, 0.0, 1.0)
		var q := a + ab * u
		var d := p.distance_to(q)
		if d < best_d:
			best_d = d
			best_s = walked + u * float(seg_lengths[index])
		walked += float(seg_lengths[index])
	var t := 0.0 if total < 0.001 else best_s / total
	var steps := _stream_levels.size() - 1
	var index := clampi(int(floor(t * float(steps))), 0, steps - 1)
	var f := clampf(t * float(steps) - float(index), 0.0, 1.0)
	return [best_d, lerpf(float(_stream_levels[index]), float(_stream_levels[index + 1]), f)]

static func _polyline_point(points: PackedVector2Array, t: float) -> Vector2:
	if points.size() < 2:
		return Vector2.ZERO
	var total := 0.0
	for index in points.size() - 1:
		total += points[index].distance_to(points[index + 1])
	var target := clampf(t, 0.0, 1.0) * total
	var walked := 0.0
	for index in points.size() - 1:
		var seg := points[index].distance_to(points[index + 1])
		if walked + seg >= target:
			var f := 0.0 if seg < 0.001 else (target - walked) / seg
			return points[index].lerp(points[index + 1], f)
		walked += seg
	return points[points.size() - 1]

static func _catmull_closed(points: PackedVector2Array, samples: int) -> PackedVector2Array:
	var out := PackedVector2Array()
	var count := points.size()
	for index in count:
		var p0 := points[(index - 1 + count) % count]
		var p1 := points[index]
		var p2 := points[(index + 1) % count]
		var p3 := points[(index + 2) % count]
		for s in samples:
			var t := float(s) / float(samples)
			var t2 := t * t
			var t3 := t2 * t
			var value := 0.5 * ((2.0 * p1) + (-p0 + p2) * t + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2 + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3)
			out.append(value)
	return out

static func _chaikin_closed(points: PackedVector2Array, iterations: int) -> PackedVector2Array:
	var current := points
	for _iteration in iterations:
		var out := PackedVector2Array()
		var count := current.size()
		for index in count:
			var a := current[index]
			var b := current[(index + 1) % count]
			out.append(a.lerp(b, 0.25))
			out.append(a.lerp(b, 0.75))
		current = out
	return current

static func _quadratic(a: Vector2, control: Vector2, b: Vector2, samples: int) -> PackedVector2Array:
	var out := PackedVector2Array()
	for index in samples + 1:
		var t := float(index) / float(samples)
		out.append(a * (1.0 - t) * (1.0 - t) + control * 2.0 * (1.0 - t) * t + b * t * t)
	return out

static func _line_path(a: Vector2, b: Vector2, samples: int) -> PackedVector2Array:
	var out := PackedVector2Array()
	for index in samples + 1:
		out.append(a.lerp(b, float(index) / float(samples)))
	return out

static func _hash2(a: int, b: int) -> int:
	var h := (a * 374761393 + b * 668265263) ^ (a << 13)
	h = (h ^ (h >> 13)) * 1274126177
	return absi(h ^ (h >> 16))
