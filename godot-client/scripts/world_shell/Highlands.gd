extends RefCounted
## Alpine ridge, caldera and the old city. See integration/tools/highlands.py.
const DIR := "res://assets/highlands/"
const GROUND := preload("res://shaders/highlands.gdshader")
const GARDEN := preload("res://scripts/world_shell/GardenCampus.gd")
const BIOMES := {"island.snow": 0, "island.volcano": 1, "island.history": 2}

static func _data(id: String) -> Dictionary:
	return JSON.parse_string(FileAccess.get_file_as_string(DIR + id.trim_prefix("island.") + ".json"))

static func paths(id: String) -> Array[Dictionary]:
	var result: Array[Dictionary] = []
	if BIOMES.has(id):
		result.assign(_data(id).paths)
	return result

static func _mesh(key: String) -> Mesh:
	var model := (load(DIR + key + ".glb") as PackedScene).instantiate()
	var child := model.find_children("*","MeshInstance3D",true,false)[0] as MeshInstance3D
	var mesh := child.mesh
	model.free()
	return mesh

static func _shape(body: StaticBody3D, shape: Shape3D, offset: Vector3) -> void:
	var hit := CollisionShape3D.new()
	hit.shape = shape
	hit.position = offset
	body.add_child(hit)

static func build(parent: Node3D, island: Dictionary, _shell: Dictionary) -> void:
	var id := String(island.islandId)
	var data := _data(id)
	var base := Node3D.new()
	base.name = "Highlands"
	base.position.y = float(island.topY)
	parent.add_child(base)
	var ground := MeshInstance3D.new()
	ground.name = "Relief"
	ground.mesh = _mesh(String(island.kind))
	ground.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	ground.lod_bias = 18.0
	ground.visibility_range_end = 1500.
	var paint := ShaderMaterial.new()
	paint.shader = GROUND
	paint.set_shader_parameter("district",BIOMES[id])
	ground.material_override = paint
	base.add_child(ground)
	var floor_body := StaticBody3D.new()
	var shape := ground.mesh.create_trimesh_shape()
	shape.backface_collision = true
	_shape(floor_body,shape,Vector3.ZERO)
	base.add_child(floor_body)
	# Omit natural props that would protrude through the higher industrial quay.
	var quay := PackedVector2Array()
	var reserved := {}
	if id == "island.history":
		for district in _shell.islands:
			if district.islandId == "island.workshop":
				for q in district.polygon: quay.append(Vector2(q[0],q[1]))
	for kind in data.models:
		if kind not in ["cypress","amber","fir","spire","thyme","marble"]: continue
		for p in data.models[kind]:
			var point := Vector2(p[0],p[2])
			if not quay.is_empty() and Geometry2D.is_point_in_polygon(point,quay):
				reserved[point] = true
			elif kind in ["cypress","amber","fir","spire"] and GARDEN.blocks_view(p[0],p[2],p[3]*2.42):
				reserved[point] = true
	var solids := StaticBody3D.new()
	for item in data.bodies:
		if reserved.has(Vector2(item[0],item[2])): continue
		var collision := CylinderShape3D.new()
		collision.radius = item[3]
		collision.height = item[4] + 1.
		_shape(solids,collision,Vector3(item[0],item[1]+item[4]*.5-.5,item[2]))
	base.add_child(solids)
	var lighting := {}
	for kind in data.models:
		var visible_items: Array = data.models[kind].filter(func(p): return not reserved.has(Vector2(p[0],p[2])))
		if not visible_items.is_empty():
			if kind in ["waylight","fir","cypress","amber"]:
				lighting[kind] = visible_items
			_group(base, kind, visible_items)
	GARDEN.dress_walks(base, id, paint, lighting)

static func _group(base: Node3D, kind: String, placements: Array) -> void:
	var small := kind in ["floe","ore","thyme"]
	var tree := kind in ["amber","cypress","fir"]
	var cells := {}
	for p in placements:
		var cell := Vector2i(floori(p[0]/38.),floori(p[2]/38.)) if tree or placements.size() > 38 else Vector2i.ZERO
		if !cells.has(cell):
			cells[cell] = []
		cells[cell].append(p)
	var model := _mesh(kind)
	var paint := GARDEN.plant_paint(kind)
	for cell in cells:
		var batch := MultiMesh.new()
		batch.transform_format = MultiMesh.TRANSFORM_3D
		batch.mesh = model
		batch.instance_count = cells[cell].size()
		for i in batch.instance_count:
			var p: Array = cells[cell][i]
			var xf := Transform3D(Basis(Vector3.UP,p[4]).scaled(Vector3.ONE*p[3]),Vector3(p[0],p[1],p[2]))
			batch.set_instance_transform(i,xf)
		var cluster := MultiMeshInstance3D.new()
		cluster.name = kind.capitalize()
		cluster.multimesh = batch
		cluster.material_override = paint
		cluster.lod_bias = 1.35
		cluster.visibility_range_end = 60.0 if small else (176.0 if placements.size()>38 else 760.0)
		if tree:
			GARDEN.tree_distance(cluster,kind)
		elif small:
			cluster.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		base.add_child(cluster)
