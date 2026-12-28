class_name ShellIslandTerrain
extends RefCounted
## ShellIslandTerrain — 固定世界 V2 的浮空岛地形。
## 顶面三角化 + 真实碰撞；多层岩层悬崖 + 收束岩锥；边缘护栏在桥头留缺口；
## 湖泊/瀑布/洞穴穹顶/岛名地标。所有数据来自 shell.islands。

const HIGHLANDS := preload("res://scripts/world_shell/Highlands.gd")
const GARDEN := preload("res://scripts/world_shell/GardenCampus.gd")
const NATURE := preload("res://scripts/world_shell/NatureWilds.gd")
const ROCK_PATH := "res://assets/models/nat-rock-a.glb"
const ROCK_B_PATH := "res://assets/models/nat-rock-b.glb"
const WATER_SHADER := "res://shaders/shell_water.gdshader"
const FALL_SHADER := "res://shaders/shell_waterfall.gdshader"
const SURFACE := preload("res://scripts/world_shell/ShellSurfaceStyle.gd")

static var _font: Font = null
static var _vertex_material: StandardMaterial3D = null
static var _boulder_mesh: Mesh = null
static var _cloud_mesh: Mesh = null
static var _crystal_mat: StandardMaterial3D = null
static var _mist_mat: StandardMaterial3D = null

static func build_island(parent: Node3D, island: Dictionary, shell: Dictionary) -> Dictionary:
	var island_id := str(island.get("islandId", "island.unknown"))
	var root := Node3D.new()
	root.name = "Island_" + island_id.replace(".", "_")
	parent.add_child(root)
	var polygon := _polygon(island.get("polygon", []))
	if polygon.size() < 3:
		push_error("[ShellTerrain] 岛屿多边形无效: " + island_id)
		return {"root": root, "top_y": 0.0, "polygon": [], "blockers": []}
	var top_y := float(island.get("topY", 0.0))
	var center := _polygon_center(polygon)
	var palette: Dictionary = island.get("palette", {})
	var enclosed := bool(island.get("enclosed", false))
	var kind := str(island.get("kind", ""))

	if GARDEN.GARDENS.has(island_id):
		GARDEN.build_garden(root, island_id, top_y)
		_build_cliff(root, island, polygon, center, top_y, palette)
		_build_waterfall(root, island, polygon, top_y)
	elif island_id == "island.nature":
		# 自然岛有自己的高度场、湖盆和溪谷；护栏改用树干、树冠与浅水岸坡。
		NATURE.build_terrain(root, island, shell)
		_build_cliff(root, island, polygon, center, top_y, palette)
		_build_waterfall(root, island, polygon, top_y)
		_build_edge_vines(root, island, polygon, top_y, palette)
	elif HIGHLANDS.BIOMES.has(island_id):
		HIGHLANDS.build(root, island, shell)
		_build_cliff(root, island, polygon, center, top_y, palette)
	elif enclosed:
		_build_cave(root, island, polygon, center, top_y, palette)
	else:
		_build_top(root, island, polygon, top_y, palette)
		_build_cliff(root, island, polygon, center, top_y, palette)
		_build_parapet(root, island, polygon, center, top_y, palette, shell)
		_build_pond(root, island, top_y, palette)
		_build_waterfall(root, island, polygon, top_y)
		_build_edge_vines(root, island, polygon, top_y, palette)
		if kind == "volcano":
			_build_volcano_cone(root, island, top_y)
	if not GARDEN.GARDENS.has(island_id) and island_id != "island.nature" and not HIGHLANDS.BIOMES.has(island_id):
		_build_label(root, island, center, top_y, enclosed)
	print("[ShellTerrain] %s top=%.1f poly=%d enclosed=%s" % [island_id, top_y, polygon.size(), str(enclosed)])
	return {"root": root, "top_y": top_y, "polygon": polygon, "blockers": []}

# ——————————————————————————————————————————————
# 顶面
# ——————————————————————————————————————————————

static func _build_top(root: Node3D, island: Dictionary, polygon: PackedVector2Array, top_y: float, palette: Dictionary) -> void:
	var indices := Geometry2D.triangulate_polygon(polygon)
	if indices.is_empty():
		indices = _fan_indices(polygon.size())
	var grass := _color(palette.get("grass", "#7FA96B"), Color("#7FA96B"))
	var grass_deep := _color(palette.get("grassDeep", "#5E8C52"), Color("#5E8C52"))
	var vertices := PackedVector3Array()
	var colors := PackedColorArray()
	var surface := SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	for raw_index in indices:
		var index := int(raw_index)
		var point := polygon[index]
		var distance_to_edge := _distance_to_polygon_edge(point.x, point.y, polygon)
		var shade := 0.92 + float(_hash2(int(point.x * 10.0), int(point.y * 10.0)) % 100) / 700.0
		var color := grass.lerp(grass_deep, 0.26 + 0.30 * (1.0 - clampf(distance_to_edge / 8.0, 0.0, 1.0)))
		color = color * shade
		vertices.append(Vector3(point.x, top_y, point.y))
		colors.append(color)
		surface.set_color(color)
		surface.set_normal(Vector3.UP)
		# UV 直接写世界米，配合 grass_material 的 uv1_scale 获得 2m 一个循环，避免拉伸。
		surface.set_uv(Vector2(point.x, point.y))
		surface.add_vertex(Vector3(point.x, top_y, point.y))
	var mesh := surface.commit()
	var mesh_instance := MeshInstance3D.new()
	mesh_instance.name = "IslandTop"
	mesh_instance.mesh = mesh
	if island.get("kind") in ["workshop","rest","airship","knowledge"]:
		var lawn := ShaderMaterial.new()
		lawn.shader = GARDEN.GROUND
		lawn.set_shader_parameter("wild", true)
		mesh_instance.material_override = lawn
	else:
		mesh_instance.material_override = SURFACE.grass_material()
	root.add_child(mesh_instance)
	var body := StaticBody3D.new()
	body.name = "IslandTopCollision"
	var shape := CollisionShape3D.new()
	var concave := ConcavePolygonShape3D.new()
	concave.set_faces(vertices)
	shape.shape = concave
	body.add_child(shape)
	root.add_child(body)
	# 顶面补一圈草地边沿，遮住三角网接缝。
	var rim := _make_rim_mesh(polygon, top_y + 0.01, 0.75, grass.darkened(0.08))
	var rim_mesh := MeshInstance3D.new()
	rim_mesh.name = "IslandGrassRim"
	rim_mesh.mesh = rim
	rim_mesh.material_override = SURFACE.grass_triplanar_material()
	root.add_child(rim_mesh)

# ——————————————————————————————————————————————
# 悬崖 / 岩层 / 岛底
# ——————————————————————————————————————————————

static func _shore_cut(at: Vector3) -> float:
	var start := Vector2(-79.2,79.2)
	var end := Vector2(-111.6,100.8)
	var p := Vector2(at.x,at.z)
	var u := (p-start).dot(end-start)/start.distance_squared_to(end)
	var d := Geometry2D.get_closest_point_to_segment(p,start,end).distance_to(p)
	return -2.36*clampf((u-.59)/.32,0.,1.)*(1.-smoothstep(4.31,8.66,d))

static func _build_cliff(root: Node3D, island: Dictionary, polygon: PackedVector2Array, center: Vector2, top_y: float, palette: Dictionary) -> void:
	var kind := str(island.get("kind", ""))
	# 世界放大后岛体也要有对应的厚度，否则从全景看像薄板。
	var depth := 46.0
	match kind:
		"volcano": depth = 54.0
		"snow": depth = 60.0
		"knowledge": depth = 46.0
		"airship": depth = 28.0
		"rest": depth = 34.0
		"crystal": depth = 46.0
	var rock := _color(palette.get("rock", "#6F5C49"), Color("#6F5C49"))
	var cliff := _color(palette.get("cliff", "#96795A"), Color("#96795A"))
	var grass := _color(palette.get("grass", "#7FA96B"), Color("#7FA96B"))
	# Follow the true contour instead of a radius from the island centre. The
	# upper lip meets the walkable surface, then shelves and rock columns taper
	# downwards. One mesh shares all strata, including the snow overhangs.
	var rim := PackedVector2Array()
	for i in polygon.size():
		var a := polygon[i]
		var b := polygon[(i+1)%polygon.size()]
		var spacing := .95 if kind=="hub" and a.x < -70. and b.x < -70. and a.y > 70. and b.y > 70. else 4.4
		var pieces := maxi(1,ceili(a.distance_to(b)/spacing))
		for j in pieces:
			rim.append(a.lerp(b,float(j)/pieces))
	var moss := grass.darkened(.09)
	var cap := moss.lerp(cliff,.54)
	if kind=="snow":
		moss = Color("#e8f5ff")
		cap = Color("#b4d3de")
		cliff = Color("#7e99b0")
		rock = Color("#485674")
	elif kind=="volcano":
		cap = Color("#764848")
		cliff = Color("#574254")
	elif kind=="crystal":
		cap = Color("#6082a2")
		cliff = Color("#515784")
	var levels := PackedFloat32Array([0.,.018,.046,.065,.148,.176,.27,.38,.52,.73,.90,1.])
	var width := PackedFloat32Array([1.,1.003,.992,1.,.984,.962,.95,.877,.786,.562,.292,.095])
	var palette_ring := [moss,cap,cap.darkened(.13),cliff,cliff.darkened(.20),rock,cliff,rock,rock.darkened(.11),rock.darkened(.19),rock.darkened(.26),rock.darkened(.31)]
	var rings: Array[PackedVector3Array] = []
	for j in levels.size():
		var loop := PackedVector3Array()
		var t := levels[j]
		for i in rim.size():
			var v := rim[i]-center
			var strength := minf(1.,v.length()*.024)
			var peak := float(_hash2(i,93)%997)/997.
			var crease := float(_hash2(i,j+57)%919)/919.
			var ripple := sin(rim[i].dot(Vector2(.123,.159)))*.5+.5
			var shift := 0.
			var lift := 0.
			if j>0:
				shift = (peak*2.25+crease*1.35+ripple*1.64-2.) * strength * width[j]
				shift *= smoothstep(0.,.071,t)
				lift = (ripple-.5+crease*.46-peak*.41) * minf(3.,t*19.)
			var point := center + v*width[j] + v.normalized()*shift
			var pos := Vector3(point.x, top_y - t*depth + lift, point.y)
			if kind=="hub" and point.x < -65. and point.y > 66.:
				pos.y += _shore_cut(pos)*(1.-smoothstep(.015,.22,t))
			loop.append(pos)
		rings.append(loop)
	var surface := SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	surface.set_smooth_group(-1)
	for i in rim.size():
		var n := (i+1)%rim.size()
		var shade := .71 + float(_hash2(i,27)%100)*.0044
		for j in levels.size()-1:
			var albedo: Color = palette_ring[j]
			var color := albedo.srgb_to_linear() * shade
			var low := color.darkened(.17 if j in [1,3,6] else .065)
			color.a = 1.
			low.a = 1.
			var a := rings[j][i]
			var b := rings[j][n]
			var c := rings[j+1][i]
			var d := rings[j+1][n]
			_tri(surface,a,b,c,color,color,low)
			_tri(surface,b,d,c,color,low,low)
		var end := rings[-1]
		var tip := Vector3(center.x,top_y-depth-4.,center.y)
		var dark := rock.darkened(.38).srgb_to_linear()
		_tri(surface,end[i],end[n],tip,dark,dark,dark)
	surface.generate_normals()
	var cliff_mesh := MeshInstance3D.new()
	cliff_mesh.name = "IslandCliff"
	cliff_mesh.mesh = surface.commit()
	var painted := ShaderMaterial.new()
	painted.shader = GARDEN.PAINT
	cliff_mesh.material_override = painted
	cliff_mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(cliff_mesh)
	# Two overhangs are visible almost at eye level from the neighbouring
	# archive and tree. Break the lip with ice clusters and garden rockeries.
	if kind == "snow" or kind == "workshop":
		_dress_ledge(root, kind, rim, top_y)

static func _dress_ledge(root: Node3D, kind: String, rim: PackedVector2Array, top_y: float) -> void:
	var rockery := []
	var tufts := []
	var flowers := []
	for i in rim.size():
		var a := rim[i]
		var edge := rim[(i+1)%rim.size()] - a
		if edge.x > -.01: continue
		var out := Vector2(edge.y,-edge.x).normalized()
		var u := float(_hash2(i,34)%101)*.01
		var t := float(_hash2(i,17)%101)*.01
		if kind == "snow" and a.y > -176. and a.x < 59.:
			var p := a + edge*(.25+.5*u) + out*(.2+t)
			# The bases stay embedded in the painted cliff, below the ski trail.
			rockery.append([p.x,top_y-4.8-t*2.6,p.y,1.65+u*1.54,t*TAU])
			if t > .45:
				var b := a+edge*.08+out*.22
				tufts.append([b.x,top_y-.31,b.y,.91+t*.42,u*TAU])
		if kind == "workshop" and a.y>136. and a.y<167. and a.x>120. and a.x<216.:
			var p := a + edge*t + out*.44
			rockery.append([p.x,top_y-1.4,p.y,.89+u*.5,t*TAU])
			var b := a - out*.5
			tufts.append([b.x,top_y-.14,b.y,.63+t*.88,u*TAU])
			if u > .26:
				var f := a+edge*(1.-t)-out*.23
				flowers.append([f.x,top_y-.09,f.y,1.04+u*.48,t*TAU])
	if kind == "snow":
		if not rockery.is_empty(): HIGHLANDS._group(root,"ice",rockery)
		if not tufts.is_empty(): HIGHLANDS._group(root,"floe",tufts)
	else:
		GARDEN._plant(root,"rock",rockery)
		GARDEN._plant(root,"shrub",tufts)
		GARDEN._plant(root,"lupines",flowers)

# ——————————————————————————————————————————————
# 边缘护栏（桥头留缺口）
# ——————————————————————————————————————————————

static func _build_parapet(root: Node3D, island: Dictionary, polygon: PackedVector2Array, center: Vector2, top_y: float, palette: Dictionary, shell: Dictionary) -> void:
	var crossings := []
	var gaps: Array = []
	for bridge_value in shell.get("bridges", []):
		if typeof(bridge_value) != TYPE_DICTIONARY:
			continue
		var points: Array = bridge_value.get("points", [])
		if points.size() < 2:
			continue
		if island.islandId in [bridge_value.islandA,bridge_value.islandB]:
			for n in range(1,points.size()):
				var start: Array = points[n-1]
				var end: Array = points[n]
				crossings.append([Vector2(start[0],start[2]),Vector2(end[0],end[2]),bridge_value.width*.5+1.])
		for point_index in [0, points.size() - 1]:
			var p: Array = points[point_index]
			gaps.append(Vector2(float(p[0]), float(p[2])))
	for path_value in shell.get("paths", []):
		if typeof(path_value) != TYPE_DICTIONARY:
			continue
		var path: Dictionary = path_value
		if str(path.get("islandId", "")) != str(island.get("islandId", "")):
			continue
		for point_value in path.get("points", []):
			if typeof(point_value) != TYPE_ARRAY or point_value.size() < 2:
				continue
			gaps.append(Vector2(float(point_value[0]), float(point_value[1])))
	var stone := _color(palette.get("path", "#C9B58E"), Color("#C9B58E")).darkened(0.22)
	var dark := _color(palette.get("rock", "#6F5C49"), Color("#6F5C49")).darkened(0.20)
	for index in polygon.size():
		var a := polygon[index]
		var b := polygon[(index + 1) % polygon.size()]
		var mid := (a + b) * 0.5
		var skip := false
		for segment in crossings:
			var closest := Geometry2D.get_closest_points_between_segments(a,b,segment[0],segment[1])
			if closest[0].distance_to(closest[1]) < segment[2]:
				skip = true
				break
		for gap in gaps:
			if mid.distance_to(gap) < 4.0:
				skip = true
				break
		if not skip:
			for path_value in shell.get("paths", []):
				if typeof(path_value) != TYPE_DICTIONARY:
					continue
				var path: Dictionary = path_value
				if str(path.get("islandId", "")) != str(island.get("islandId", "")):
					continue
				var path_points: Array = path.get("points", [])
				for point_index in path_points.size() - 1:
					var c: Array = path_points[point_index]
					var d: Array = path_points[point_index + 1]
					if Geometry2D.segment_intersects_segment(a, b, Vector2(float(c[0]), float(c[1])), Vector2(float(d[0]), float(d[1]))) != null:
						skip = true
						break
				if skip:
					break
		if skip:
			continue
		var delta := b - a
		var length := delta.length()
		if length < 1.0:
			continue
		var yaw := atan2(delta.x, delta.y)
		var wall_mid := Vector3(mid.x, top_y + 0.38, mid.y)
		_add_box(root, Vector3(0.55, 0.72, length * 0.94), wall_mid, Vector3(0, yaw, 0), stone, "Parapet", true)
		# 压顶与立柱
		_add_box(root, Vector3(0.72, 0.10, length * 0.96), wall_mid + Vector3(0, 0.40, 0), Vector3(0, yaw, 0), Palette.stone_dark(), "ParapetCap", false)
		var posts := int(maxf(1.0, floor(length / 4.0)))
		for post_index in posts:
			var t := (float(post_index) + 0.5) / float(posts)
			var point := a.lerp(b, t)
			Geo.cylinder(root, 0.11, 0.15, 0.95, Vector3(point.x, top_y + 0.48, point.y), dark, "ParapetPost", 6, false)

# ——————————————————————————————————————————————
# 湖泊 / 瀑布 / 藤蔓
# ——————————————————————————————————————————————

static func _build_pond(root: Node3D, island: Dictionary, top_y: float, palette: Dictionary) -> void:
	var decor: Dictionary = island.get("decor", {})
	if not decor.has("pond"):
		return
	var pond: Dictionary = decor.get("pond", {})
	var center_value: Array = pond.get("center", [0, 0])
	var center := Vector2(float(center_value[0]), float(center_value[1]))
	var radius := float(pond.get("radius", 5.0))
	var water := MeshInstance3D.new()
	water.name = "IslandPond"
	var cylinder := CylinderMesh.new()
	cylinder.top_radius = radius
	cylinder.bottom_radius = radius
	cylinder.height = 0.06
	cylinder.radial_segments = 28
	water.mesh = cylinder
	water.position = Vector3(center.x, top_y + 0.04, center.y)
	var material := ShaderMaterial.new()
	material.shader = load(WATER_SHADER)
	if material.shader != null:
		water.material_override = material
	else:
		water.material_override = Palette.material(Palette.water())
	root.add_child(water)
	var rim := MeshInstance3D.new()
	rim.name = "PondRim"
	var torus := TorusMesh.new()
	torus.inner_radius = radius + 0.05
	torus.outer_radius = radius + 0.42
	torus.rings = 28
	torus.ring_segments = 6
	rim.mesh = torus
	rim.position = Vector3(center.x, top_y + 0.12, center.y)
	rim.rotation_degrees.x = 90.0
	rim.material_override = Palette.material(Palette.stone())
	root.add_child(rim)
	# 睡莲与芦苇
	var pads: Array = []
	var reeds: Array = []
	for index in 18:
		var angle := float(_hash2(index, 23) % 360) * PI / 180.0
		var r := radius * (0.25 + float(_hash2(index, 29) % 60) / 100.0)
		var point := center + Vector2(cos(angle), sin(angle)) * r
		if index % 3 == 0:
			reeds.append(_xform(Vector3(point.x, top_y + 0.05, point.y), angle, Vector3(0.7, 1.4, 0.7)))
		else:
			pads.append(_xform(Vector3(point.x, top_y + 0.09, point.y), angle, Vector3(0.5, 0.15, 0.5)))
	var pad_mesh := CylinderMesh.new()
	pad_mesh.top_radius = 0.45
	pad_mesh.bottom_radius = 0.45
	pad_mesh.height = 0.05
	pad_mesh.radial_segments = 8
	_multimesh(root, pad_mesh, pads, Color("#5E9B58"), "LilyPads")
	var reed_mesh := CylinderMesh.new()
	reed_mesh.top_radius = 0.03
	reed_mesh.bottom_radius = 0.05
	reed_mesh.height = 1.1
	reed_mesh.radial_segments = 5
	_multimesh(root, reed_mesh, reeds, Color("#7A9A52"), "PondReeds")

static func _build_waterfall(root: Node3D, island: Dictionary, polygon: PackedVector2Array, top_y: float) -> void:
	var fall: Variant = island.get("waterfall")
	if typeof(fall) != TYPE_DICTIONARY:
		return
	var data: Dictionary = fall
	var from_value: Array = data.get("from", [0, 0])
	var from := Vector2(float(from_value[0]), float(from_value[1]))
	var height := float(data.get("height", 16.0))
	var width := float(data.get("width", 4.0))
	var nearest := _nearest_edge(from, polygon)
	var outward := (from - nearest).normalized()
	if outward.length() < 0.01:
		outward = Vector2(0, 1)
	var center_point := nearest + outward * 0.45
	var yaw := atan2(outward.x, outward.y)
	var water := MeshInstance3D.new()
	water.name = "Waterfall"
	var quad := QuadMesh.new()
	quad.size = Vector2(width, height)
	water.mesh = quad
	water.position = Vector3(center_point.x, top_y - height * 0.5 + 0.2, center_point.y)
	water.rotation.y = yaw
	var material := ShaderMaterial.new()
	material.shader = load(FALL_SHADER)
	if material.shader != null:
		water.material_override = material
	else:
		water.material_override = Palette.material(Palette.water_light())
	root.add_child(water)
	var foam := MeshInstance3D.new()
	foam.name = "WaterfallFoam"
	var foam_mesh := SphereMesh.new()
	foam_mesh.radius = width * 0.45
	foam_mesh.height = width * 0.22
	foam_mesh.radial_segments = 10
	foam_mesh.rings = 4
	foam.mesh = foam_mesh
	foam.position = Vector3(center_point.x, top_y + 0.1, center_point.y)
	foam.material_override = Palette.material(Palette.ivory_light())
	root.add_child(foam)
	for index in 3:
		var mist := MeshInstance3D.new()
		var mist_mesh := SphereMesh.new()
		mist_mesh.radius = width * (0.55 + float(index) * 0.2)
		mist_mesh.height = mist_mesh.radius * 1.2
		mist_mesh.radial_segments = 10
		mist_mesh.rings = 5
		mist.mesh = mist_mesh
		mist.position = Vector3(center_point.x + outward.x * (1.2 + index * 0.8), top_y - height + 1.0 + index * 0.7, center_point.y + outward.y * (1.2 + index * 0.8))
		mist.material_override = _mist_material()
		root.add_child(mist)

static func _build_edge_vines(root: Node3D, island: Dictionary, polygon: PackedVector2Array, top_y: float, palette: Dictionary) -> void:
	if str(island.get("kind", "")) == "snow" or str(island.get("kind", "")) == "volcano":
		return
	var vine_color := _color(palette.get("grassDeep", "#4D7F47"), Color("#4D7F47")).darkened(0.15)
	var meshes: Array = []
	for index in 14:
		var edge_index := int(_hash2(index, 41) % polygon.size())
		var a := polygon[edge_index]
		var b := polygon[(edge_index + 1) % polygon.size()]
		var t := float(_hash2(index, 43) % 100) / 100.0
		var point := a.lerp(b, t)
		var length := 2.0 + float(_hash2(index, 47) % 40) / 10.0
		meshes.append(_xform(Vector3(point.x, top_y - length * 0.5, point.y), 0.0, Vector3(1.0, length, 1.0)))
	var vine_mesh := CylinderMesh.new()
	vine_mesh.top_radius = 0.025
	vine_mesh.bottom_radius = 0.06
	vine_mesh.height = 1.0
	vine_mesh.radial_segments = 4
	_multimesh(root, vine_mesh, meshes, vine_color, "HangingVines")

# ——————————————————————————————————————————————
# 火山锥 / 熔岩口 / 烟柱
# ——————————————————————————————————————————————

static func _build_volcano_cone(root: Node3D, island: Dictionary, top_y: float) -> void:
	var center_value: Array = island.get("center", [0, 0, 0])
	var center := Vector2(float(center_value[0]), float(center_value[2]))
	var cone_height := 8.6
	var cone_radius := 8.0
	# 不规则火山锥：3 圈岩层 + 顶点抖动，避免圆柱/油罐感。
	var cone_surface := SurfaceTool.new()
	cone_surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	var cone_rings: Array = [
		{"y": top_y, "r": cone_radius, "color": Color("#6C5748")},
		{"y": top_y + 3.4, "r": 5.8, "color": Color("#584741")},
		{"y": top_y + 6.6, "r": 3.6, "color": Color("#463A36")},
		{"y": top_y + cone_height, "r": 2.55, "color": Color("#3A3230")},
	]
	var cone_segments := 14
	var cone_ring_points: Array = []
	for ring_index in cone_rings.size():
		var ring: Dictionary = cone_rings[ring_index]
		var points: PackedVector3Array = PackedVector3Array()
		var radius := float(ring["r"])
		for index in cone_segments:
			var angle := TAU * float(index) / float(cone_segments)
			var jitter := 0.86 + float(_hash2(index + 7, ring_index + 13) % 100) / 360.0
			points.append(Vector3(center.x + cos(angle) * radius * jitter, float(ring["y"]), center.y + sin(angle) * radius * jitter))
		cone_ring_points.append(points)
	for ring_index in cone_ring_points.size() - 1:
		var upper: PackedVector3Array = cone_ring_points[ring_index]
		var lower: PackedVector3Array = cone_ring_points[ring_index + 1]
		var upper_color: Color = cone_rings[ring_index]["color"]
		var lower_color: Color = cone_rings[ring_index + 1]["color"]
		for index in cone_segments:
			var next := (index + 1) % cone_segments
			_tri(cone_surface, upper[index], upper[next], lower[index], upper_color, upper_color, lower_color)
			_tri(cone_surface, upper[next], lower[next], lower[index], upper_color, lower_color, lower_color)
	cone_surface.generate_normals()
	var cone := MeshInstance3D.new()
	cone.name = "VolcanoCone"
	cone.mesh = cone_surface.commit()
	cone.material_override = SURFACE.rock_material()
	root.add_child(cone)
	var body := StaticBody3D.new()
	body.name = "VolcanoConeCollision"
	body.position = Vector3(center.x, top_y + cone_height * 0.5, center.y)
	var shape_node := CollisionShape3D.new()
	var shape := CylinderShape3D.new()
	shape.radius = cone_radius
	shape.height = cone_height
	shape_node.shape = shape
	body.add_child(shape_node)
	root.add_child(body)
	var rim := MeshInstance3D.new()
	rim.name = "CraterRim"
	var torus := TorusMesh.new()
	torus.inner_radius = 2.25
	torus.outer_radius = 3.15
	torus.rings = 24
	torus.ring_segments = 6
	rim.mesh = torus
	rim.position = Vector3(center.x, top_y + cone_height + 0.02, center.y)
	rim.rotation_degrees.x = 90.0
	rim.material_override = Palette.material(Color("#3A302C"))
	root.add_child(rim)
	var lava := MeshInstance3D.new()
	lava.name = "CraterLava"
	var lava_mesh := CylinderMesh.new()
	lava_mesh.top_radius = 2.15
	lava_mesh.bottom_radius = 2.15
	lava_mesh.height = 0.10
	lava_mesh.radial_segments = 20
	lava.mesh = lava_mesh
	lava.position = Vector3(center.x, top_y + cone_height + 0.07, center.y)
	var lava_mat := StandardMaterial3D.new()
	lava_mat.albedo_color = Color("#D05B32")
	lava_mat.emission_enabled = true
	lava_mat.emission = Color("#E2561F")
	lava_mat.emission_energy_multiplier = 1.6
	lava_mat.roughness = 0.55
	lava.material_override = lava_mat
	root.add_child(lava)
	for index in 7:
		var angle := float(_hash2(index, 101) % 360) * PI / 180.0
		var r := 4.0 + float(_hash2(index, 103) % 30) / 10.0
		var y := top_y + cone_height * (1.0 - r / cone_radius) + 0.08
		var pool := MeshInstance3D.new()
		pool.name = "LavaPool"
		var pool_mesh := CylinderMesh.new()
		pool_mesh.top_radius = 0.55
		pool_mesh.bottom_radius = 0.65
		pool_mesh.height = 0.08
		pool_mesh.radial_segments = 8
		pool.mesh = pool_mesh
		pool.position = Vector3(center.x + cos(angle) * r, y, center.y + sin(angle) * r)
		pool.material_override = lava_mat
		root.add_child(pool)
	var smoke_mat := StandardMaterial3D.new()
	smoke_mat.albedo_color = Color(0.78, 0.76, 0.72, 0.38)
	smoke_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	smoke_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	smoke_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	for index in 6:
		var puff := MeshInstance3D.new()
		puff.name = "VolcanoSmoke"
		var puff_mesh := SphereMesh.new()
		puff_mesh.radius = 1.8 + float(index) * 1.0
		puff_mesh.height = puff_mesh.radius * 2.0
		puff_mesh.radial_segments = 9
		puff_mesh.rings = 5
		puff.mesh = puff_mesh
		puff.position = Vector3(center.x + float(index % 2) * 0.8, top_y + cone_height + 2.2 + float(index) * 2.3, center.y)
		puff.material_override = smoke_mat
		root.add_child(puff)
	# 熔岩喷柱：让火山口在远景中也有橙色识别点。
	var fountain := MeshInstance3D.new()
	fountain.name = "LavaFountain"
	var fountain_mesh := CylinderMesh.new()
	fountain_mesh.top_radius = 0.15
	fountain_mesh.bottom_radius = 1.1
	fountain_mesh.height = 2.2
	fountain_mesh.radial_segments = 8
	fountain.mesh = fountain_mesh
	fountain.position = Vector3(center.x, top_y + cone_height + 0.9, center.y)
	fountain.material_override = lava_mat
	root.add_child(fountain)
	for index in 6:
		var angle := float(_hash2(index, 107) % 360) * PI / 180.0
		var r := 7.0 + float(index % 2) * 0.5
		Geo.cylinder(root, 0.5, 0.9, 1.8 + float(index % 3) * 0.7, Vector3(center.x + cos(angle) * r, top_y + cone_height * (1.0 - r / cone_radius) + 0.8, center.y + sin(angle) * r), Color("#2A2523"), "BasaltPillar", 6, false)

# ——————————————————————————————————————————————
# 地下洞穴
# ——————————————————————————————————————————————

static func _build_cave(root: Node3D, island: Dictionary, polygon: PackedVector2Array, center: Vector2, top_y: float, palette: Dictionary) -> void:
	var rock := _color(palette.get("rock", "#322D3A"), Color("#322D3A"))
	var cliff := _color(palette.get("cliff", "#4A4250"), Color("#4A4250"))
	# 地面
	var indices := Geometry2D.triangulate_polygon(polygon)
	if indices.is_empty():
		indices = _fan_indices(polygon.size())
	var floor_surface := SurfaceTool.new()
	floor_surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	var floor_vertices := PackedVector3Array()
	for raw_index in indices:
		var point := polygon[int(raw_index)]
		floor_vertices.append(Vector3(point.x, top_y, point.y))
		floor_surface.set_color(rock.lightened(0.05))
		floor_surface.set_normal(Vector3.UP)
		floor_surface.add_vertex(Vector3(point.x, top_y, point.y))
	var floor_mesh := floor_surface.commit()
	var floor_instance := MeshInstance3D.new()
	floor_instance.name = "CaveFloor"
	floor_instance.mesh = floor_mesh
	floor_instance.material_override = SURFACE.rock_material()
	root.add_child(floor_instance)
	var body := StaticBody3D.new()
	body.name = "CaveFloorCollision"
	var shape := CollisionShape3D.new()
	var concave := ConcavePolygonShape3D.new()
	concave.set_faces(floor_vertices)
	shape.shape = concave
	body.add_child(shape)
	root.add_child(body)
	# 穹顶：从地面收束到 9m 高的岩顶，材质双面可见。
	var dome := SurfaceTool.new()
	dome.begin(Mesh.PRIMITIVE_TRIANGLES)
	var ring_count := 7
	var rings: Array = []
	for ring_index in ring_count + 1:
		var t := float(ring_index) / float(ring_count)
		var scale := 1.0 - t * 0.82
		var y := top_y + t * 9.0
		var points := PackedVector2Array()
		for index in polygon.size():
			var p := center + (polygon[index] - center) * scale
			var jitter := (float(_hash2(index + 9, ring_index + 21) % 100) / 100.0 - 0.5) * 0.5
			points.append(p + (p - center).normalized() * jitter)
		rings.append({"points": points, "y": y})
	for ring_index in rings.size() - 1:
		var upper: Dictionary = rings[ring_index]
		var lower: Dictionary = rings[ring_index + 1]
		var up: PackedVector2Array = upper["points"]
		var lp: PackedVector2Array = lower["points"]
		var uy := float(upper["y"])
		var ly := float(lower["y"])
		for index in up.size():
			var next := (index + 1) % up.size()
			var a := Vector3(up[index].x, uy, up[index].y)
			var b := Vector3(up[next].x, uy, up[next].y)
			var c := Vector3(lp[index].x, ly, lp[index].y)
			var d := Vector3(lp[next].x, ly, lp[next].y)
			_tri(dome, a, b, c, cliff, cliff, rock)
			_tri(dome, b, d, c, cliff, rock, rock)
	# 顶盖
	var top_ring: Dictionary = rings[rings.size() - 1]
	var top_points: PackedVector2Array = top_ring["points"]
	var top_y_cap := float(top_ring["y"])
	var cap_center := Vector3(center.x, top_y_cap + 0.6, center.y)
	for index in top_points.size():
		var next := (index + 1) % top_points.size()
		_tri(dome, Vector3(top_points[index].x, top_y_cap, top_points[index].y), Vector3(top_points[next].x, top_y_cap, top_points[next].y), cap_center, rock, rock, rock.darkened(0.2))
	dome.generate_normals()
	var dome_mesh := dome.commit()
	var dome_instance := MeshInstance3D.new()
	dome_instance.name = "CaveDome"
	dome_instance.mesh = dome_mesh
	var dome_material := _make_vertex_material()
	dome_material.cull_mode = BaseMaterial3D.CULL_DISABLED
	dome_instance.material_override = dome_material
	root.add_child(dome_instance)
	# 晶簇的碎片可延伸一米，绕开传送台和角色的起步空间。
	var landing: Array = island.get("arrival", [center.x, top_y, center.y])
	var arrival := Vector2(landing[0], landing[2])
	for index in 9:
		var angle := float(_hash2(index, 61) % 360) * PI / 180.0
		var r := 3.0 + float(_hash2(index, 67) % 50) / 10.0
		var p := center + Vector2(cos(angle), sin(angle)) * r
		if p.distance_to(arrival) < 3.5:
			p = center + (p - center).rotated(-PI / 4.0)
			if p.distance_to(arrival) < 3.5:
				continue
		_crystal_cluster(root, Vector3(p.x, top_y, p.y), 4 + index % 4, 1.4 + float(index % 3) * 0.6)
	var stalactites: Array = []
	for index in 20:
		var angle := float(_hash2(index, 71) % 360) * PI / 180.0
		var r := float(_hash2(index, 73) % 80) / 10.0
		var p := center + Vector2(cos(angle), sin(angle)) * r
		var length := 0.8 + float(_hash2(index, 79) % 30) / 10.0
		stalactites.append(_xform(Vector3(p.x, top_y + 8.4 - length * 0.5, p.y), 0.0, Vector3(1.0, length, 1.0), Vector3(PI, 0, 0)))
	var cone := CylinderMesh.new()
	cone.top_radius = 0.02
	cone.bottom_radius = 0.24
	cone.height = 1.0
	cone.radial_segments = 6
	_multimesh(root, cone, stalactites, rock.darkened(0.2), "Stalactites")
	var light := OmniLight3D.new()
	light.name = "CaveGlow"
	light.position = Vector3(center.x, top_y + 4.0, center.y)
	light.light_color = Color("#9A86E8")
	light.light_energy = 2.2
	light.omni_range = 26.0
	light.shadow_enabled = false
	root.add_child(light)

# ——————————————————————————————————————————————
# 岛名
# ——————————————————————————————————————————————

static func _build_label(root: Node3D, island: Dictionary, center: Vector2, top_y: float, enclosed: bool) -> void:
	var labels: Array = island.get("labels", [])
	var text := str(island.get("name", ""))
	var position := center
	if not labels.is_empty() and typeof(labels[0]) == TYPE_DICTIONARY:
		var data: Dictionary = labels[0]
		position = Vector2(float(data.get("position", [center.x, center.y])[0]), float(data.get("position", [center.x, center.y])[1]))
	if text == "":
		return
	var label := Geo.label(root, text, Vector3(position.x, top_y + (4.0 if enclosed else 2.4), position.y), Palette.ivory_light(), _get_font(), 64, 0.010, 0.0, true)
	label.outline_size = 12
	label.no_depth_test = false
	if island.get("kind") == "rest":
		# 岛名就在传送点正上方，近景时避免挡住视线。
		label.visibility_range_begin = 17.0
		label.visibility_range_begin_margin = 1.0

# ——————————————————————————————————————————————
# 远景云海 / 远处浮岩
# ——————————————————————————————————————————————

static func build_sky(parent: Node3D, shell: Dictionary) -> void:
	var cloud_root := Node3D.new()
	cloud_root.name = "ShellSky"
	parent.add_child(cloud_root)
	var rng := RandomNumberGenerator.new()
	rng.seed = 20261206
	var max_extent := 120.0
	for island_value in shell.get("islands", []):
		if typeof(island_value) != TYPE_DICTIONARY:
			continue
		var island: Dictionary = island_value
		var polygon_value: Variant = island.get("polygon", [])
		if typeof(polygon_value) != TYPE_ARRAY:
			continue
		for point_value in polygon_value:
			if typeof(point_value) == TYPE_ARRAY and (point_value as Array).size() >= 2:
				max_extent = maxf(max_extent, Vector2(float(point_value[0]), float(point_value[1])).length())
	var sky_min := max_extent + 40.0
	var sky_max := max_extent + 190.0
	var cloud_mesh := _cloud()
	var transforms: Array = []
	for index in 78:
		var angle := rng.randf_range(0.0, TAU)
		var radius := rng.randf_range(sky_min, sky_max)
		var x := cos(angle) * radius * 1.25
		var z := sin(angle) * radius
		var y := rng.randf_range(4.0, 48.0)
		var s := rng.randf_range(4.0, 13.0)
		transforms.append(_xform(Vector3(x, y, z), rng.randf_range(0.0, TAU), Vector3(s, s * 0.38, s * 0.78)))
	var cloud_mat := StandardMaterial3D.new()
	cloud_mat.albedo_color = Color(0.97, 0.98, 0.95, 0.92)
	cloud_mat.roughness = 1.0
	cloud_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	cloud_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	cloud_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	var multim := MultiMeshInstance3D.new()
	multim.name = "CloudSea"
	var multi := MultiMesh.new()
	multi.transform_format = MultiMesh.TRANSFORM_3D
	multi.mesh = cloud_mesh
	multi.instance_count = transforms.size()
	for index in transforms.size():
		multi.set_instance_transform(index, transforms[index])
	multim.multimesh = multi
	multim.material_override = cloud_mat
	multim.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	cloud_root.add_child(multim)
	# 远景浮空群岛：不可达，只负责把地平线撑大，形成“世界之外还有世界”的纵深。
	var far_rock_mat := StandardMaterial3D.new()
	far_rock_mat.albedo_color = Color("#5E6B66")
	far_rock_mat.roughness = 1.0
	var far_grass_mat := StandardMaterial3D.new()
	far_grass_mat.albedo_color = Color("#6FA35D")
	far_grass_mat.roughness = 1.0
	var far_tree_mat := StandardMaterial3D.new()
	far_tree_mat.albedo_color = Color("#4D7F47")
	far_tree_mat.roughness = 1.0
	for index in 14:
		var angle := rng.randf_range(0.0, TAU)
		var radius := rng.randf_range(sky_min + 20.0, sky_max + 40.0)
		var s := rng.randf_range(4.0, 9.0)
		var base := Vector3(cos(angle) * radius, rng.randf_range(6.0, 38.0), sin(angle) * radius)
		var far_root := Node3D.new()
		far_root.name = "FarIsle_%d" % index
		far_root.position = base
		cloud_root.add_child(far_root)
		var rock := MeshInstance3D.new()
		var rock_mesh_far := CylinderMesh.new()
		rock_mesh_far.top_radius = s * 0.92
		rock_mesh_far.bottom_radius = s * 0.42
		rock_mesh_far.height = s * 1.55
		rock_mesh_far.radial_segments = 9
		rock.mesh = rock_mesh_far
		rock.position = Vector3(0, -s * 0.78, 0)
		rock.material_override = far_rock_mat
		rock.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		far_root.add_child(rock)
		var grass := MeshInstance3D.new()
		var grass_mesh := CylinderMesh.new()
		grass_mesh.top_radius = s * 0.95
		grass_mesh.bottom_radius = s * 0.95
		grass_mesh.height = 0.28
		grass_mesh.radial_segments = 11
		grass.mesh = grass_mesh
		grass.material_override = far_grass_mat
		grass.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		far_root.add_child(grass)
		for tree_index in 2:
			var tree := MeshInstance3D.new()
			var tree_mesh := CylinderMesh.new()
			tree_mesh.top_radius = 0.08
			tree_mesh.bottom_radius = s * 0.26
			tree_mesh.height = s * (0.8 + float(tree_index) * 0.25)
			tree_mesh.radial_segments = 6
			tree.mesh = tree_mesh
			tree.position = Vector3((float(tree_index) - 0.5) * s * 0.45, s * 0.35, (float(index % 2) - 0.5) * s * 0.25)
			tree.material_override = far_tree_mat
			tree.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			far_root.add_child(tree)
		if index % 3 == 0:
			var fall := MeshInstance3D.new()
			var fall_mesh := BoxMesh.new()
			fall_mesh.size = Vector3(s * 0.12, s * 1.8, s * 0.12)
			fall.mesh = fall_mesh
			fall.position = Vector3(s * 0.7, -s * 1.0, s * 0.2)
			fall.material_override = Palette.material(Color(0.62, 0.86, 0.84, 0.7))
			fall.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			far_root.add_child(fall)
	# 远处浮岩剪影
	var rock_mesh := _boulder()
	var rock_transforms: Array = []
	for index in 18:
		var angle := rng.randf_range(0.0, TAU)
		var radius := rng.randf_range(sky_min + 30.0, sky_max + 60.0)
		var x := cos(angle) * radius
		var z := sin(angle) * radius
		var y := rng.randf_range(0.0, 36.0)
		var s := rng.randf_range(3.0, 9.0)
		rock_transforms.append(_xform(Vector3(x, y, z), rng.randf_range(0.0, TAU), Vector3(s, s * rng.randf_range(0.8, 1.6), s)))
	var rock_multi := MultiMeshInstance3D.new()
	rock_multi.name = "DistantRocks"
	var multi_rock := MultiMesh.new()
	multi_rock.transform_format = MultiMesh.TRANSFORM_3D
	multi_rock.mesh = rock_mesh
	multi_rock.instance_count = rock_transforms.size()
	for index in rock_transforms.size():
		multi_rock.set_instance_transform(index, rock_transforms[index])
	rock_multi.multimesh = multi_rock
	rock_multi.material_override = Palette.material(Color("#6C7F80"))
	rock_multi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	cloud_root.add_child(rock_multi)

# ——————————————————————————————————————————————
# 工具
# ——————————————————————————————————————————————

static func _make_vertex_material() -> StandardMaterial3D:
	if _vertex_material == null:
		_vertex_material = StandardMaterial3D.new()
		_vertex_material.vertex_color_use_as_albedo = true
		_vertex_material.roughness = 0.92
		_vertex_material.metallic = 0.0
	return _vertex_material

static func _make_rim_mesh(polygon: PackedVector2Array, y: float, width: float, color: Color) -> ArrayMesh:
	var surface := SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	var inner := PackedVector2Array()
	var center := _polygon_center(polygon)
	for index in polygon.size():
		var p := polygon[index]
		var dir := (p - center).normalized()
		inner.append(p - dir * width)
	for index in polygon.size():
		var next := (index + 1) % polygon.size()
		var a := Vector3(polygon[index].x, y, polygon[index].y)
		var b := Vector3(polygon[next].x, y, polygon[next].y)
		var c := Vector3(inner[index].x, y, inner[index].y)
		var d := Vector3(inner[next].x, y, inner[next].y)
		_tri(surface, a, b, c, color, color, color.darkened(0.08))
		_tri(surface, b, d, c, color, color.darkened(0.08), color.darkened(0.08))
	return surface.commit()

static func _tri(surface: SurfaceTool, a: Vector3, b: Vector3, c: Vector3, ca: Color, cb: Color, cc: Color) -> void:
	surface.set_color(ca)
	surface.add_vertex(a)
	surface.set_color(cb)
	surface.add_vertex(b)
	surface.set_color(cc)
	surface.add_vertex(c)

static func _add_box(root: Node3D, size: Vector3, pos: Vector3, rotation_euler: Vector3, color: Color, node_name: String, collide: bool) -> MeshInstance3D:
	var instance := MeshInstance3D.new()
	instance.name = node_name
	var mesh := BoxMesh.new()
	mesh.size = size
	instance.mesh = mesh
	instance.position = pos
	instance.rotation = rotation_euler
	instance.material_override = Palette.material(color)
	root.add_child(instance)
	if collide:
		var body := StaticBody3D.new()
		body.name = node_name + "_Collision"
		body.position = pos
		body.rotation = rotation_euler
		var shape_node := CollisionShape3D.new()
		var shape := BoxShape3D.new()
		shape.size = size
		shape_node.shape = shape
		body.add_child(shape_node)
		root.add_child(body)
	return instance

static func _xform(pos: Vector3, yaw: float = 0.0, scale_v: Vector3 = Vector3.ONE, tilt: Vector3 = Vector3.ZERO) -> Transform3D:
	var basis := Basis.from_euler(Vector3(tilt.x, yaw, tilt.z)).scaled(scale_v)
	return Transform3D(basis, pos)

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
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(node)
	return node

static func _boulder() -> Mesh:
	if _boulder_mesh == null:
		var sphere := SphereMesh.new()
		sphere.radius = 1.0
		sphere.height = 1.6
		sphere.radial_segments = 7
		sphere.rings = 4
		_boulder_mesh = sphere
	return _boulder_mesh

static func _cloud() -> Mesh:
	if _cloud_mesh == null:
		var sphere := SphereMesh.new()
		sphere.radius = 1.0
		sphere.height = 1.1
		sphere.radial_segments = 9
		sphere.rings = 5
		_cloud_mesh = sphere
	return _cloud_mesh

static func _crystal_cluster(root: Node3D, base: Vector3, count: int, height: float) -> void:
	for index in count:
		var angle := float(_hash2(index, 83) % 360) * PI / 180.0
		var offset := Vector3(cos(angle), 0, sin(angle)) * (0.3 + float(index % 3) * 0.35)
		var shard_height := height * (0.5 + float(_hash2(index, 89) % 100) / 120.0)
		var shard := MeshInstance3D.new()
		shard.name = "CaveCrystal"
		var prism := CylinderMesh.new()
		prism.top_radius = 0.02
		prism.bottom_radius = 0.16 + float(index % 3) * 0.05
		prism.height = shard_height
		prism.radial_segments = 5
		shard.mesh = prism
		shard.position = base + offset + Vector3(0, shard_height * 0.45, 0)
		shard.material_override = _crystal_material()
		root.add_child(shard, true)

static func _crystal_material() -> StandardMaterial3D:
	if _crystal_mat == null:
		_crystal_mat = StandardMaterial3D.new()
		_crystal_mat.albedo_color = Color(0.56, 0.47, 0.88, 1.0)
		_crystal_mat.emission_enabled = true
		_crystal_mat.emission = Color(0.36, 0.28, 0.75)
		_crystal_mat.emission_energy_multiplier = 1.1
		_crystal_mat.roughness = 0.25
	return _crystal_mat

static func _mist_material() -> StandardMaterial3D:
	if _mist_mat == null:
		_mist_mat = StandardMaterial3D.new()
		_mist_mat.albedo_color = Color(0.84, 0.94, 0.95, 0.22)
		_mist_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		_mist_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		_mist_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	return _mist_mat

static func _get_font() -> Font:
	if _font == null:
		_font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
		if _font == null:
			_font = ThemeDB.fallback_font
	return _font

static func _polygon(value: Variant) -> PackedVector2Array:
	var result := PackedVector2Array()
	if typeof(value) != TYPE_ARRAY:
		return result
	for point_value in value:
		if typeof(point_value) == TYPE_ARRAY and (point_value as Array).size() >= 2:
			result.append(Vector2(float(point_value[0]), float(point_value[1])))
	return result

static func _polygon_center(polygon: PackedVector2Array) -> Vector2:
	var sum := Vector2.ZERO
	for point in polygon:
		sum += point
	return sum / float(maxi(polygon.size(), 1))

static func _polygon_radius(polygon: PackedVector2Array, center: Vector2) -> float:
	var max_radius := 0.0
	for point in polygon:
		max_radius = maxf(max_radius, point.distance_to(center))
	return max_radius

static func _fan_indices(count: int) -> PackedInt32Array:
	var result := PackedInt32Array()
	for index in range(1, count - 1):
		result.append(0)
		result.append(index)
		result.append(index + 1)
	return result

static func _hash2(a: int, b: int) -> int:
	var h := int(a) * 374761393 + int(b) * 668265263
	h = (h ^ (h >> 13)) * 1274126177
	return absi(h ^ (h >> 16))

static func _color(value: Variant, fallback: Color) -> Color:
	var text := str(value)
	if text.begins_with("#"):
		return Color(text)
	return fallback

static func _distance_to_polygon_edge(x: float, z: float, polygon: PackedVector2Array) -> float:
	var best := 9999.0
	for index in polygon.size():
		var a := polygon[index]
		var b := polygon[(index + 1) % polygon.size()]
		best = minf(best, _distance_point_segment(Vector2(x, z), a, b))
	return best

static func _distance_point_segment(point: Vector2, a: Vector2, b: Vector2) -> float:
	var ab := b - a
	var length_sq := ab.length_squared()
	if length_sq <= 0.0001:
		return point.distance_to(a)
	var t := clampf((point - a).dot(ab) / length_sq, 0.0, 1.0)
	return point.distance_to(a + ab * t)

static func _nearest_edge(point: Vector2, polygon: PackedVector2Array) -> Vector2:
	var best := point
	var best_distance := 9999.0
	for index in polygon.size():
		var a := polygon[index]
		var b := polygon[(index + 1) % polygon.size()]
		var ab := b - a
		var length_sq := ab.length_squared()
		var t := 0.0 if length_sq <= 0.0001 else clampf((point - a).dot(ab) / length_sq, 0.0, 1.0)
		var candidate := a + ab * t
		var distance := point.distance_to(candidate)
		if distance < best_distance:
			best_distance = distance
			best = candidate
	return best
