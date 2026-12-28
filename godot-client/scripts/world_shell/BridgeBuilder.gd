class_name ShellBridgeBuilder
extends RefCounted
## ShellBridgeBuilder — 固定世界桥梁/栈道/阶梯。
## 木桥、石桥、绳索桥、折返石阶、知识树根梯；每段都有连续可走碰撞。

# Group repeated pieces per bridge. Physics stays on the original graded segments.
class BridgeGeometry extends Node3D:
	var transforms: Array[Transform3D] = []
	var colors := PackedColorArray()

	func flush_boxes(kind: String) -> void:
		if transforms.is_empty():
			return
		var material := ShaderMaterial.new()
		material.shader = preload("res://shaders/bridge.gdshader")
		material.set_shader_parameter("masonry",kind.begins_with("stone"))
		var unit := BoxMesh.new()
		unit.size = Vector3.ONE
		unit.material = material
		var pieces := MultiMesh.new()
		pieces.transform_format = MultiMesh.TRANSFORM_3D
		pieces.use_colors = true
		pieces.mesh = unit
		pieces.instance_count = transforms.size()
		for i in transforms.size():
			pieces.set_instance_transform(i, transforms[i])
			pieces.set_instance_color(i, colors[i])
		var draw := MultiMeshInstance3D.new()
		draw.name = "DeckAndRailings"
		draw.multimesh = pieces
		draw.visibility_range_end = 230.0
		add_child(draw)
		transforms.clear()
		colors.clear()

static func build(parent: Node3D, bridge: Dictionary) -> void:
	var points := _points(bridge.get("points", []))
	if points.size() < 2:
		return
	var kind := str(bridge.get("kind", "wood"))
	var width := float(bridge.get("width", 3.2))
	var bridge_id := str(bridge.get("bridgeId", "bridge"))
	# Both coasts can extend well past the logical arrivals. Finish each ramp
	# before the upper bank and keep switchbacks level across the entire landing.
	_grade(points, bridge_id)
	var root := BridgeGeometry.new()
	root.name = "Bridge_" + bridge_id.replace(".", "_")
	parent.add_child(root)
	for index in points.size() - 1:
		_build_segment(root, points[index], points[index + 1], kind, width, bridge_id, index)
	for index in range(1, points.size() - 1):
		var entry := points[index]-points[index-1]
		var exit := points[index+1]-points[index]
		if absf(entry.x*exit.z-entry.z*exit.x)<.02:
			continue
		_build_landing(root, points[index], points[index - 1], points[index + 1], kind, width, bridge_id, index)
	_build_end_pad(root, points[0], points[1], kind, width, bridge_id + "_start")
	_build_end_pad(root, points[points.size() - 1], points[points.size() - 2], kind, width, bridge_id + "_end")
	# 长桥加桥塔/吊索
	var total := 0.0
	for index in points.size() - 1:
		total += points[index].distance_to(points[index + 1])
	if total > 14.0 and (kind == "rope" or kind == "wood"):
		_build_towers(root, points[0], points[points.size() - 1], kind, width, bridge_id)
	root.flush_boxes(kind)
	print("[ShellBridge] %s kind=%s points=%d width=%.1f" % [bridge_id, kind, points.size(), width])

static func _grade(points: Array[Vector3], bridge_id: String) -> void:
	var a := points.front() as Vector3
	var b := points.back() as Vector3
	if points.size() == 2:
		var span: Vector2 = {
			"bridge.central.volcano":Vector2(.09,.46),
			"bridge.central.workshop":Vector2(.1,.36),
			"bridge.central.history":Vector2(.12,.59),
			"bridge.central.airship":Vector2(.12,.45),
			"bridge.central.nature":Vector2(.60,.92),
			"bridge.nature.rest":Vector2(.20,.78),
			"bridge.rest.history":Vector2(.07,.59),
		}.get(bridge_id,Vector2(.17,.83))
		var base := a.lerp(b,span.x)
		var summit := a.lerp(b,span.y)
		base.y = a.y
		summit.y = b.y
		points.insert(1,base)
		points.insert(2,summit)
	elif bridge_id in ["bridge.central.knowledge","bridge.central.science"] and points.size()==4:
		var bend := points[1]
		var turn := points[2]
		turn.y = b.y
		bend.y = b.y*.61 if bridge_id.ends_with("science") else b.y*.41
		var near := a.lerp(bend,.18)
		near.y = a.y
		var far := a.lerp(bend,.74)
		far.y = bend.y
		var lower := bend.lerp(turn,.18)
		lower.y = bend.y
		var upper := bend.lerp(turn,.36 if bridge_id.ends_with("science") else .53)
		upper.y = b.y
		points.assign([a,near,far,bend,lower,upper,turn,b])

static func _build_segment(root: Node3D, a: Vector3, b: Vector3, kind: String, width: float, bridge_id: String, index: int) -> void:
	var delta := b - a
	var horizontal := Vector2(delta.x, delta.z).length()
	var length := delta.length()
	if length < 0.05:
		return
	var yaw := atan2(delta.x, delta.z)
	var pitch := atan2(delta.y, maxf(horizontal, 0.01))
	var mid := (a + b) * 0.5
	var segment := Node3D.new()
	segment.name = "Segment_%d" % index
	segment.position = mid
	segment.rotation = Vector3(-pitch, yaw, 0.0)
	root.add_child(segment)
	var deck_color := _deck_color(kind)
	var rail_color := _rail_color(kind)
	# 桥面：视觉顶面略高于碰撞面，碰撞顶面与两端岛面齐平。
	_add_box(segment, Vector3(width, 0.18, length), Vector3(0, 0.02, 0), deck_color)
	_add_collision(segment, Vector3(width, 0.32, length), Vector3(0, -0.16, 0), "DeckCollision")
	# 横梁
	var beams := int(maxf(1.0, floor(length / 2.2)))
	for beam_index in beams:
		var t := (float(beam_index) + 0.5) / float(beams)
		_add_box(segment, Vector3(width + 0.22, 0.14, 0.22), Vector3(0, -0.12, -length * 0.5 + length * t), deck_color.darkened(0.18))
	# 栏杆/绳索
	match kind:
		"rope":
			for side in [-1.0, 1.0]:
				_add_box(segment, Vector3(0.10, 0.10, length), Vector3(side * (width * 0.5 + 0.08), 0.92, 0), rail_color)
				_add_box(segment, Vector3(0.08, 0.08, length), Vector3(side * (width * 0.5 + 0.08), 0.52, 0), rail_color.darkened(0.12))
			var posts := int(maxf(2.0, floor(length / 3.0)))
			for post_index in posts + 1:
				var t := float(post_index) / float(posts)
				var z := -length * 0.5 + length * t
				for side in [-1.0, 1.0]:
					_add_cylinder(segment, 0.06, 0.08, 1.05, Vector3(side * (width * 0.5 + 0.08), 0.52, z), rail_color.darkened(0.15), "RopePost", 5)
		"stone-arch", "stone-stairs":
			for side in [-1.0, 1.0]:
				_add_box(segment, Vector3(0.36, 0.62, length), Vector3(side * (width * 0.5 + 0.10), 0.31, 0), rail_color)
				_add_box(segment, Vector3(0.48, 0.10, length), Vector3(side * (width * 0.5 + 0.10), 0.67, 0), Palette.stone_dark())
		_:
			for side in [-1.0, 1.0]:
				_add_box(segment, Vector3(0.12, 0.12, length), Vector3(side * (width * 0.5 + 0.05), 0.95, 0), rail_color)
				_add_box(segment, Vector3(0.10, 0.10, length), Vector3(side * (width * 0.5 + 0.05), 0.55, 0), rail_color.darkened(0.12))
			var posts := int(maxf(2.0, floor(length / 2.5)))
			for post_index in posts + 1:
				var t := float(post_index) / float(posts)
				var z := -length * 0.5 + length * t
				for side in [-1.0, 1.0]:
					_add_box(segment, Vector3(0.14, 1.05, 0.14), Vector3(side * (width * 0.5 + 0.05), 0.52, z), rail_color.darkened(0.18))
	# 阶梯视觉：水平踏板沿坡面排列；碰撞仍是连续坡道。
	if (kind == "stone-stairs" or kind == "root-stairs") and absf(delta.y)>.06:
		var steps := int(maxf(3.0, floor(horizontal / 0.72)))
		var step_color := rail_color if kind == "stone-stairs" else deck_color
		for step_index in steps:
			var t := (float(step_index) + 0.5) / float(steps)
			var world_point := a.lerp(b, t)
			var tint := step_color.darkened(0.04 if step_index % 2 == 0 else 0.10)
			_add_box(root, Vector3(width, 0.12, 0.60), world_point + Vector3.UP * 0.02, tint, Basis(Vector3.UP, yaw))
	# 石桥拱
	if kind == "stone-arch" and horizontal > 8.0:
		var arches := 2
		for arch_index in arches:
			var t := (float(arch_index) + 1.0) / float(arches + 1.0)
			var p := a.lerp(b, t)
			_build_arch(root, p, yaw, width, rail_color)

static func _build_arch(root: Node3D, center: Vector3, yaw: float, width: float, color: Color) -> void:
	var yaw_basis := Basis(Vector3.UP, yaw)
	for index in 5:
		var angle := PI + float(index) * PI / 4.0
		var local := Vector3(0, sin(angle) * 2.2 - 0.2, cos(angle) * 2.2)
		var world := center + yaw_basis * local
		_add_box(root, Vector3(width * 0.92, 0.34, 0.55), world, color.darkened(0.12))

static func _build_landing(root: Node3D, point: Vector3, prev: Vector3, next: Vector3, kind: String, width: float, bridge_id: String, index: int) -> void:
	var direction := (next - prev)
	direction.y = 0.0
	if direction.length() < 0.01:
		direction = Vector3(0, 0, 1)
	var yaw := atan2(direction.x, direction.z)
	var landing := Node3D.new()
	landing.name = "Landing_%d" % index
	landing.position = point
	landing.rotation.y = yaw
	root.add_child(landing)
	var pad := clampf(width, 4.2, 5.4)
	_add_box(landing, Vector3(pad, 0.18, pad), Vector3(0, 0.036, 0), _deck_color(kind))
	_add_collision(landing, Vector3(pad, 0.32, pad), Vector3(0, -0.16, 0), "LandingCollision")
	for side in [-1.0, 1.0]:
		_add_box(landing, Vector3(0.14, 0.95, pad), Vector3(side * pad * 0.5, 0.48, 0), _rail_color(kind).darkened(0.1))
	for corner in [Vector3(-1, 0, -1), Vector3(1, 0, -1), Vector3(-1, 0, 1), Vector3(1, 0, 1)]:
		_add_cylinder(landing, 0.10, 0.14, 1.0, corner * (pad * 0.5 - 0.15) + Vector3(0, 0.5, 0), _rail_color(kind), "LandingLampPost", 6)

static func _build_end_pad(root: Node3D, endpoint: Vector3, toward: Vector3, kind: String, width: float, pad_id: String) -> void:
	var direction := toward - endpoint
	direction.y = 0.0
	if direction.length() < 0.01:
		direction = Vector3(0, 0, 1)
	var yaw := atan2(direction.x, direction.z)
	var length := 4.2
	var pad := Node3D.new()
	pad.name = "EndPad_" + pad_id.replace(".", "_")
	pad.position = endpoint + direction.normalized() * (length * 0.5 - 1.2)
	pad.rotation.y = yaw
	root.add_child(pad)
	_add_box(pad, Vector3(width + 1.4, 0.18, length), Vector3(0, 0.046, 0), _deck_color(kind))
	# Brass-capped bollards mark the bank. Keep the centre and shoulders free.
	for side in [-1.,1.]:
		var x: float = side * (width*.5 + .34)
		var p := Vector3(x,0,-length*.39)
		_add_box(pad,Vector3(.51,.26,.51),p+Vector3.UP*.24,Palette.stone_dark())
		_add_box(pad,Vector3(.34,1.11,.34),p+Vector3.UP*.81,_rail_color(kind))
		_add_box(pad,Vector3(.43,.107,.43),p+Vector3.UP*1.31,Palette.gold_light())
		var lantern := p+Vector3.UP*1.54
		# Reserve the unused instance alpha for the lantern glass. The deck
		# and all posts still use one opaque draw per bridge.
		_add_box(pad,Vector3(.314,.39,.314),lantern,Color("#ffe18e",0.0))
		preload("res://scripts/world_shell/RiverLanterns.gd").mount(pad, lantern, 1.8)
		_add_box(pad,Vector3(.52,.108,.52),p+Vector3.UP*1.77,Palette.teal_dark())
		_add_box(pad,Vector3(.287,.12,.287),p+Vector3.UP*1.87,Palette.teal())
		_add_box(pad,Vector3(.124,.14,.124),p+Vector3.UP*1.99,Palette.gold_light())
	# Avoid a vertical lip where the ramp meets the pad.
	_add_collision(pad, Vector3(width + 1.4, 0.32, 2.4), Vector3(0, -0.16, -0.90), "EndPadCollision")

static func _build_towers(root: Node3D, a: Vector3, b: Vector3, kind: String, width: float, bridge_id: String) -> void:
	# Separate the masts from the landing cameras. The suspended ropes sag
	# from the crossheads towards the low rail instead of cutting through the view.
	var axis := Vector3(b.x-a.x,0,b.z-a.z)
	var length := axis.length()
	var tower := Node3D.new()
	tower.name = "BridgeTower_" + bridge_id.replace(".", "_")
	tower.position = a.lerp(b,.28 if length < 43. else .5)
	tower.rotation.y = atan2(axis.x,axis.z)
	root.add_child(tower)
	var span := minf(length*.21,14.)
	for side in [-1.,1.]:
		var x: float = side * (width * .5 + .18)
		_add_box(tower, Vector3(.32,6.5,.32),Vector3(x,2.63,0),Palette.wood_dark())
		for y in [1.,4.98,5.63]:
			_add_box(tower,Vector3(.42,.12,.42),Vector3(x,y,0),Palette.gold())
		_add_cylinder(tower,.06,.41,.63,Vector3(x,6.16,0),Color("#287174"),"CopperCap",8)
		for sign_value in [-1.,1.]:
			var prev := Vector3(x,5.47,0.)
			for n in range(1,7):
				var t := float(n)/6.
				var point := Vector3(x,1.03+4.44*(1.-t)*(1.-t),sign_value*t*span)
				var delta := point-prev
				_add_box(tower,Vector3(.085,.085,delta.length()+.02),(point+prev)*.5,_rail_color(kind),Basis(Vector3.RIGHT,atan2(-delta.y,delta.z)))
				prev = point

static func _deck_color(kind: String) -> Color:
	match kind:
		"stone-arch", "stone-stairs":
			return Palette.stone_dark()
		"rope":
			return Palette.wood()
		"root-stairs":
			return Palette.wood_dark().lightened(0.10)
		_:
			return Palette.wood()

static func _rail_color(kind: String) -> Color:
	match kind:
		"stone-arch", "stone-stairs":
			return Palette.stone_dark()
		"rope":
			return Color("#6E5A3A")
		"root-stairs":
			return Palette.wood_dark()
		_:
			return Palette.wood_dark()

static func _points(value: Variant) -> Array[Vector3]:
	var result: Array[Vector3] = []
	if typeof(value) != TYPE_ARRAY:
		return result
	for point_value in value:
		if typeof(point_value) == TYPE_ARRAY and (point_value as Array).size() >= 3:
			result.append(Vector3(float(point_value[0]), float(point_value[1]), float(point_value[2])))
	return result

static func _add_box(parent: Node3D, size: Vector3, pos: Vector3, color: Color, rotation := Basis.IDENTITY) -> void:
	var local := Transform3D(rotation * Basis.from_scale(size), pos)
	var node := parent
	while not node is BridgeGeometry:
		local = node.transform * local
		node = node.get_parent() as Node3D
	var bridge := node as BridgeGeometry
	bridge.transforms.append(local)
	bridge.colors.append(color)

static func _add_cylinder(parent: Node3D, top_radius: float, bottom_radius: float, height: float, pos: Vector3, color: Color, node_name: String, segments: int) -> MeshInstance3D:
	var instance := MeshInstance3D.new()
	instance.name = node_name
	var mesh := CylinderMesh.new()
	mesh.top_radius = top_radius
	mesh.bottom_radius = bottom_radius
	mesh.height = height
	mesh.radial_segments = segments
	instance.mesh = mesh
	instance.position = pos
	instance.material_override = Palette.material(color)
	parent.add_child(instance)
	return instance

static func _add_collision(parent: Node3D, size: Vector3, pos: Vector3, node_name: String) -> void:
	var body := StaticBody3D.new()
	body.name = node_name
	body.position = pos
	var shape_node := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = size
	shape_node.shape = shape
	body.add_child(shape_node)
	parent.add_child(body)
