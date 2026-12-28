class_name Geo
extends RefCounted
## 程序化几何工具。WorldSpec 负责位置，Geo 只负责把设计意图落成 Primitive。

static func box(parent: Node3D, size: Vector3, pos: Vector3, color: Color, node_name: String = "Box", collide: bool = true, rotation_y: float = 0.0) -> MeshInstance3D:
	var mesh_instance := MeshInstance3D.new()
	mesh_instance.name = node_name
	var mesh := BoxMesh.new()
	mesh.size = size
	mesh_instance.mesh = mesh
	mesh_instance.position = pos
	mesh_instance.rotation.y = rotation_y
	mesh_instance.material_override = Palette.material(color)
	parent.add_child(mesh_instance)
	if collide and size.x > 0.01 and size.y > 0.01 and size.z > 0.01:
		add_box_collision(parent, size, pos, rotation_y, node_name + "_Collision")
	return mesh_instance


static func box_rot(parent: Node3D, size: Vector3, pos: Vector3, rotation_euler: Vector3, color: Color, node_name: String = "BoxRot", collide: bool = false) -> MeshInstance3D:
	var mesh_instance := MeshInstance3D.new()
	mesh_instance.name = node_name
	var mesh := BoxMesh.new()
	mesh.size = size
	mesh_instance.mesh = mesh
	mesh_instance.position = pos
	mesh_instance.rotation = rotation_euler
	mesh_instance.material_override = Palette.material(color)
	parent.add_child(mesh_instance)
	if collide and size.x > 0.01 and size.y > 0.01 and size.z > 0.01:
		var body := StaticBody3D.new()
		body.name = node_name + "_Collision"
		body.position = pos
		body.rotation = rotation_euler
		var shape_node := CollisionShape3D.new()
		var shape := BoxShape3D.new()
		shape.size = size
		shape_node.shape = shape
		body.add_child(shape_node)
		parent.add_child(body)
	return mesh_instance


## 双坡屋顶。ridge_axis="x" 表示屋脊沿 X 方向，坡面朝 ±Z；"z" 则相反。
## 只做建筑轮廓，不参与玩家碰撞；檐口与脊线单独加金色压边。
static func gable_roof(parent: Node3D, center: Vector3, width: float, depth: float, rise: float, eave_y: float,
		roof_color: Color, trim_color: Color, gable_color: Color, ridge_axis: String = "x",
		node_name: String = "GableRoof") -> void:
	var along_x := ridge_axis == "x"
	var half_span := (depth if along_x else width) * 0.5
	var span := depth if along_x else width
	var length := width if along_x else depth
	var angle := atan2(rise, maxf(half_span, 0.01))
	var slope_len := sqrt(half_span * half_span + rise * rise)
	var slope_size := Vector3(length + 1.4, 0.24, slope_len + 0.35) if along_x else Vector3(slope_len + 0.35, 0.24, length + 1.4)
	for side in [-1.0, 1.0]:
		var pos: Vector3 = center + Vector3(0.0, eave_y + rise * 0.5, side * half_span * 0.5) if along_x else center + Vector3(side * half_span * 0.5, eave_y + rise * 0.5, 0.0)
		var rot: Vector3 = Vector3(side * angle, 0.0, 0.0) if along_x else Vector3(0.0, 0.0, -side * angle)
		box_rot(parent, slope_size, pos, rot, roof_color, "%s_Slope_%s" % [node_name, str(side)], false)

	# 屋脊压顶。
	if along_x:
		box(parent, Vector3(length + 1.7, 0.18, 0.30), center + Vector3(0.0, eave_y + rise + 0.06, 0.0), trim_color, node_name + "_Ridge", false)
		box(parent, Vector3(length + 1.7, 0.16, 0.20), center + Vector3(0.0, eave_y - 0.02, -half_span - 0.18), trim_color, node_name + "_EaveN", false)
		box(parent, Vector3(length + 1.7, 0.16, 0.20), center + Vector3(0.0, eave_y - 0.02, half_span + 0.18), trim_color, node_name + "_EaveS", false)
		# 山墙三角面。
		for side in [-1.0, 1.0]:
			var x: float = center.x + side * (length * 0.5 + 0.24)
			_triangle(parent, Vector3(x, center.y + eave_y, center.z - half_span), Vector3(x, center.y + eave_y, center.z + half_span), Vector3(x, center.y + eave_y + rise, center.z), gable_color, node_name + "_Gable_" + str(side))
	else:
		box(parent, Vector3(0.30, 0.18, length + 1.7), center + Vector3(0.0, eave_y + rise + 0.06, 0.0), trim_color, node_name + "_Ridge", false)
		box(parent, Vector3(0.20, 0.16, length + 1.7), center + Vector3(-half_span - 0.18, eave_y - 0.02, 0.0), trim_color, node_name + "_EaveW", false)
		box(parent, Vector3(0.20, 0.16, length + 1.7), center + Vector3(half_span + 0.18, eave_y - 0.02, 0.0), trim_color, node_name + "_EaveE", false)
		for side in [-1.0, 1.0]:
			var z: float = center.z + side * (length * 0.5 + 0.24)
			_triangle(parent, Vector3(center.x - half_span, center.y + eave_y, z), Vector3(center.x + half_span, center.y + eave_y, z), Vector3(center.x, center.y + eave_y + rise, z), gable_color, node_name + "_Gable_" + str(side))


static func _triangle(parent: Node3D, a: Vector3, b: Vector3, c: Vector3, color: Color, node_name: String) -> MeshInstance3D:
	var surface := SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	var normal := (b - a).cross(c - a).normalized()
	for vertex in [a, b, c]:
		surface.set_normal(normal)
		surface.add_vertex(vertex)
	var mesh := surface.commit()
	var mesh_instance := MeshInstance3D.new()
	mesh_instance.name = node_name
	mesh_instance.mesh = mesh
	var material := Palette.material(color).duplicate() as StandardMaterial3D
	material.cull_mode = BaseMaterial3D.CULL_DISABLED
	mesh_instance.material_override = material
	parent.add_child(mesh_instance)
	return mesh_instance


static func torus(parent: Node3D, inner_radius: float, outer_radius: float, pos: Vector3, color: Color, node_name: String = "Torus", rings: int = 24) -> MeshInstance3D:
	var mesh_instance := MeshInstance3D.new()
	mesh_instance.name = node_name
	var mesh := TorusMesh.new()
	mesh.inner_radius = inner_radius
	mesh.outer_radius = outer_radius
	mesh.rings = rings
	mesh.ring_segments = 8
	mesh_instance.mesh = mesh
	mesh_instance.position = pos
	mesh_instance.rotation_degrees.x = 90.0
	mesh_instance.material_override = Palette.material(color)
	parent.add_child(mesh_instance)
	return mesh_instance


static func box_emissive(parent: Node3D, size: Vector3, pos: Vector3, color: Color, emission: Color, node_name: String = "Glow", rotation_y: float = 0.0) -> MeshInstance3D:
	var mesh_instance := MeshInstance3D.new()
	mesh_instance.name = node_name
	var mesh := BoxMesh.new()
	mesh.size = size
	mesh_instance.mesh = mesh
	mesh_instance.position = pos
	mesh_instance.rotation.y = rotation_y
	mesh_instance.material_override = Palette.material(color, emission)
	parent.add_child(mesh_instance)
	return mesh_instance


static func plane(parent: Node3D, size: Vector2, pos: Vector3, color: Color, node_name: String = "Plane", collide: bool = true) -> MeshInstance3D:
	var mesh_instance := MeshInstance3D.new()
	mesh_instance.name = node_name
	var mesh := PlaneMesh.new()
	mesh.size = size
	mesh_instance.mesh = mesh
	mesh_instance.position = pos
	mesh_instance.material_override = Palette.material(color)
	parent.add_child(mesh_instance)
	if collide:
		add_box_collision(parent, Vector3(size.x, 0.2, size.y), pos + Vector3(0, -0.1, 0), 0.0, node_name + "_Collision")
	return mesh_instance


static func cylinder(parent: Node3D, top_radius: float, bottom_radius: float, height: float, pos: Vector3, color: Color, node_name: String = "Cylinder", segments: int = 8, collide: bool = true) -> MeshInstance3D:
	var mesh_instance := MeshInstance3D.new()
	mesh_instance.name = node_name
	var mesh := CylinderMesh.new()
	mesh.top_radius = top_radius
	mesh.bottom_radius = bottom_radius
	mesh.height = height
	mesh.radial_segments = segments
	mesh_instance.mesh = mesh
	mesh_instance.position = pos
	mesh_instance.material_override = Palette.material(color)
	parent.add_child(mesh_instance)
	if collide:
		var body := StaticBody3D.new()
		body.name = node_name + "_Collision"
		var shape_node := CollisionShape3D.new()
		var shape := CylinderShape3D.new()
		shape.height = height
		shape.radius = maxf(top_radius, bottom_radius)
		shape_node.shape = shape
		body.add_child(shape_node)
		body.position = pos
		parent.add_child(body)
	return mesh_instance


static func sphere(parent: Node3D, radius: float, pos: Vector3, color: Color, node_name: String = "Sphere", collide: bool = false) -> MeshInstance3D:
	var mesh_instance := MeshInstance3D.new()
	mesh_instance.name = node_name
	var mesh := SphereMesh.new()
	mesh.radius = radius
	mesh.height = radius * 2.0
	mesh.radial_segments = 12
	mesh.rings = 6
	mesh_instance.mesh = mesh
	mesh_instance.position = pos
	mesh_instance.material_override = Palette.material(color)
	parent.add_child(mesh_instance)
	if collide:
		var body := StaticBody3D.new()
		body.name = node_name + "_Collision"
		var shape_node := CollisionShape3D.new()
		var shape := SphereShape3D.new()
		shape.radius = radius
		shape_node.shape = shape
		body.add_child(shape_node)
		body.position = pos
		parent.add_child(body)
	return mesh_instance


static func label(parent: Node3D, text: String, pos: Vector3, color: Color, font: Font, font_size: int = 48, pixel_size: float = 0.01, rotation_y: float = 0.0, billboard: bool = false) -> Label3D:
	var label_node := Label3D.new()
	label_node.name = "Label_" + text.left(8)
	label_node.text = text
	label_node.font = font
	label_node.font_size = font_size
	label_node.pixel_size = pixel_size
	label_node.modulate = color
	label_node.outline_size = 10
	label_node.outline_modulate = Color(0.08, 0.10, 0.09, 0.85)
	label_node.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label_node.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	label_node.double_sided = true
	label_node.no_depth_test = false
	if billboard:
		label_node.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	label_node.position = pos
	label_node.rotation.y = rotation_y
	parent.add_child(label_node)
	return label_node


static func path_segment(parent: Node3D, a: Vector2, b: Vector2, width: float, color: Color, y: float = 0.04, node_name: String = "PathSegment") -> MeshInstance3D:
	var dx := b.x - a.x
	var dz := b.y - a.y
	var length := sqrt(dx * dx + dz * dz)
	if length < 0.01:
		return null
	var mid := Vector3((a.x + b.x) * 0.5, y, (a.y + b.y) * 0.5)
	var angle := atan2(dx, dz)
	return box(parent, Vector3(width, 0.06, length), mid, color, node_name, false, angle)


## 连续路面带：沿折线做 miter join，避免逐段盒子在转角互相压住、露出黑色楔形缝。
static func path_ribbon(parent: Node3D, points: PackedVector2Array, width: float, color: Color, y: float = 0.04, node_name: String = "PathRibbon") -> MeshInstance3D:
	var pts := PackedVector2Array()
	for p in points:
		if pts.is_empty() or pts[pts.size() - 1].distance_to(p) > 0.01:
			pts.append(p)
	if pts.size() < 2:
		return null
	var closed := pts.size() > 2 and pts[0].distance_to(pts[pts.size() - 1]) < 0.01
	if closed:
		pts.remove_at(pts.size() - 1)
	if pts.size() < 2:
		return null
	var count := pts.size()
	var offsets: Array[Vector2] = []
	for i in count:
		var prev_i := (i - 1 + count) % count if closed else maxi(i - 1, 0)
		var next_i := (i + 1) % count if closed else mini(i + 1, count - 1)
		var d_prev := pts[i] - pts[prev_i]
		var d_next := pts[next_i] - pts[i]
		if d_prev.length() < 0.001:
			d_prev = d_next
		if d_next.length() < 0.001:
			d_next = d_prev
		if d_prev.length() < 0.001 or d_next.length() < 0.001:
			offsets.append(Vector2.ZERO)
			continue
		d_prev = d_prev.normalized()
		d_next = d_next.normalized()
		var n_prev := Vector2(-d_prev.y, d_prev.x)
		var n_next := Vector2(-d_next.y, d_next.x)
		var miter := n_prev + n_next
		if miter.length() < 0.001:
			miter = n_prev
		else:
			miter = miter.normalized()
		var denom: float = maxf(0.30, miter.dot(n_prev))
		var miter_len: float = minf((width * 0.5) / denom, width * 1.15)
		offsets.append(miter * miter_len)
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var edge_count := count if closed else count - 1
	for i in edge_count:
		var j := (i + 1) % count
		var a := pts[i]
		var b := pts[j]
		var am := offsets[i]
		var bm := offsets[j]
		var a_left := a + am
		var a_right := a - am
		var b_left := b + bm
		var b_right := b - bm
		for v in [a_left, a_right, b_right, a_left, b_right, b_left]:
			st.set_normal(Vector3.UP)
			st.add_vertex(Vector3(v.x, y, v.y))
	var mesh := st.commit()
	if mesh == null:
		return null
	var mi := MeshInstance3D.new()
	mi.name = node_name
	mi.mesh = mesh
	mi.material_override = Palette.material(color)
	parent.add_child(mi)
	return mi


static func add_box_collision(parent: Node3D, size: Vector3, pos: Vector3, rotation_y: float = 0.0, node_name: String = "Collision") -> StaticBody3D:
	var body := StaticBody3D.new()
	body.name = node_name
	body.position = pos
	body.rotation.y = rotation_y
	var shape_node := CollisionShape3D.new()
	var shape := BoxShape3D.new()
	shape.size = size
	shape_node.shape = shape
	body.add_child(shape_node)
	parent.add_child(body)
	return body


static func add_area(parent: Node3D, radius: float, pos: Vector3, node_name: String = "Area") -> Area3D:
	var area := Area3D.new()
	area.name = node_name
	area.position = pos
	var shape_node := CollisionShape3D.new()
	var shape := SphereShape3D.new()
	shape.radius = radius
	shape_node.shape = shape
	area.add_child(shape_node)
	parent.add_child(area)
	return area
