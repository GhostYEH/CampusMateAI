extends RefCounted
## Garden meshes and their placement manifests are baked together by garden_landscape.py.
## One indexed surface supplies the visuals, walkable hills and shallow shores.
const DIR := "res://assets/garden/"
const GROUND := preload("res://shaders/garden_ground.gdshader")
const BUTTERFLY := preload("res://shaders/garden_butterfly.gdshader")
const BLOOM := preload("res://shaders/garden_flowers.gdshader")
const BORDERS := ["verge_coral","verge_gold","verge_blue","verge_frost","verge_ember","verge_fern"]
const LEAVES := preload("res://shaders/garden_grove.gdshader")
const SPRAYS := preload("res://assets/garden/leaf_sprays.svg")
const PAINT := preload("res://shaders/garden_models.gdshader")
const WATER := preload("res://shaders/garden_lake.gdshader")
const GARDENS := {"island.central":"central", "island.science":"science", "island.workshop":"mill_land", "island.crystal":"geode"}
const LANDMARKS := {
	"world-gate":"gate", "plaza":"fountain", "amphitheater":"forum", "world-map":"atlas",
	"resource-node":"forage", "maker-space":"atelier", "mine":"tunnel",
	"airship":"airboat", "crystal-mine":"prism", "knowledge-tree":"living_tree", "library":"library","archive":"scriptorium",
	"quest-board":"notice", "gallery":"rewards", "camp":"campfire", "shop":"bazaar",
	"lab":"observatory", "chemistry-bench":"pavilion", "workshop":"guild", "nature-deck":"hide",
	"assembly":"rig", "robot-track":"circuit", "harbor":"quay", "warehouse":"depot",
	"physics-bench":"pendulum", "biology-bench":"botany", "hydrology":"waterwheel",
	"weather-station":"weather", "model-sandbox":"relief", "greenhouse":"conservatory",
	"volcano-station":"thermal", "lookout":"beacon",
	"observatory":"summit", "cave-mouth":"quartz_grotto", "ruins":"sundial", "museum":"museum",
}
const FIELD_FLOWERS := ["lupine_sprig","poppy_sprig","daisy_sprig"]
const FIELD_PATCHES := ["meadow","lupines","daisies"]
const TREES := ["maple", "elm", "blossom", "spruce"]

# Keep a view through the foliage from the actual entrance back to the
# follow camera. Projecting the segment also handles a curved route on a hill.
static var _clearings: Array = []

static func reserve_views(shell: Dictionary) -> void:
	_clearings.clear()
	for f in shell.facilities:
		var start := Vector2(f.approach[0],f.approach[1])
		var center := Vector2(f.position[0],f.position[2])
		var dir := center.direction_to(start)
		if f.visual.kind == "lab": dir = Vector2(-.744,.668)
		if f.visual.kind == "workshop": dir = Vector2(-.629,-.777)
		if f.visual.kind == "world-gate": dir = Vector2(-.588,.809)
		if f.visual.kind == "archive":
			# Protect the sightline to the writing desk as well as the centre door.
			var desk := center + Vector2(dir.y, -dir.x) * 4.2
			_clearings.append([desk+dir*2.8, desk+dir*10.6])
		_clearings.append([center+dir*2.8,center+dir*(start.distance_to(center)+15.6)])

static func blocks_view(x: float,z: float, radius: float) -> bool:
	var p := Vector2(x,z)
	for line in _clearings:
		if p.distance_squared_to(line[0])>1250.: continue
		if Geometry2D.get_closest_point_to_segment(p,line[0],line[1]).distance_squared_to(p) < radius*radius:
			return true
	return false

static func manifest(id: String) -> Dictionary:
	return JSON.parse_string(FileAccess.get_file_as_string(DIR + GARDENS[id] + ".json"))

static func plant_paint(key: String) -> ShaderMaterial:
	var mat := ShaderMaterial.new()
	var shrub := key in ["shrub","verge_rose"]
	var grass := key in FIELD_PATCHES or key in FIELD_FLOWERS or key == "tuft"
	var far_leaves := key in ["far_elm","far_maple","far_blossom","far_amber"]
	if shrub or grass or far_leaves or key in TREES or key in ["fir","cypress","amber","archive_leaves"]:
		mat.shader = LEAVES
		mat.set_shader_parameter("sprays", SPRAYS)
		mat.set_shader_parameter("low_shrub", shrub)
		mat.set_shader_parameter("groundcover", grass)
		mat.set_shader_parameter("canopy", not shrub and not grass)
		mat.set_shader_parameter("rose", key == "verge_rose")
	elif key == "garden_butterfly":
		mat.shader = BUTTERFLY
	elif key in BORDERS:
		mat.shader = BLOOM
	else:
		mat.shader = PAINT
		mat.set_shader_parameter("post", key in ["lamp","waylight"])
		mat.set_shader_parameter("kerb", key.begins_with("trim_"))
		mat.set_shader_parameter("fixtures", key in ["lamp","waylight","chalet","kiln","foundry"] or key in LANDMARKS.values())
		mat.set_shader_parameter("foliage", key.begins_with("far_") or key in ["rushes","thyme"])
	return mat

static func _model(key: String) -> Node3D:
	var scene := load(DIR + key + ".glb") as PackedScene
	var model := scene.instantiate() as Node3D
	if key not in GARDENS.values():
		var mat := plant_paint(key)
		for child in model.find_children("*", "MeshInstance3D", true, false):
			child.mesh.surface_set_material(0,mat)
	return model

static var _meshes := {}

static func _mesh(key: String) -> Mesh:
	if _meshes.has(key):
		return _meshes[key]
	var model := _model(key)
	var mesh: Mesh
	if key in BORDERS:
		var close := model.find_child("Border",true,false) as MeshInstance3D
		var far := model.find_child("Distant",true,false) as MeshInstance3D
		mesh = _flower_levels(close.mesh, far.mesh)
	else:
		mesh = (model.find_children("*", "MeshInstance3D", true, false)[0] as MeshInstance3D).mesh
	model.free()
	_meshes[key] = mesh
	return mesh

# Keep a single surface and one draw per cell. A second index buffer reuses
# the same material and wind inputs when the small petal folds become subpixel.
static func _flower_levels(close: Mesh, far: Mesh) -> ArrayMesh:
	var arrays := close.surface_get_arrays(0)
	var low := far.surface_get_arrays(0)
	var offset: int = arrays[Mesh.ARRAY_VERTEX].size()
	var indices: PackedInt32Array = low[Mesh.ARRAY_INDEX]
	for i in indices.size():
		indices[i] += offset
	for channel in [Mesh.ARRAY_VERTEX,Mesh.ARRAY_NORMAL,Mesh.ARRAY_COLOR,Mesh.ARRAY_TEX_UV,Mesh.ARRAY_TEX_UV2]:
		arrays[channel].append_array(low[channel])
	arrays[Mesh.ARRAY_TANGENT] = null
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays, [], {.025: indices})
	mesh.surface_set_material(0, close.surface_get_material(0))
	mesh.custom_aabb = close.get_aabb().merge(far.get_aabb()).grow(.35)
	return mesh

static func _body(parent: Node3D, shape: Shape3D, offset: Vector3, layer := 1) -> void:
	var body := StaticBody3D.new()
	body.collision_layer = layer
	body.position = offset
	var hit := CollisionShape3D.new()
	hit.shape = shape
	body.add_child(hit)
	parent.add_child(body)

static func _box(parent: Node3D, offset: Vector3, size: Vector3, layer := 1) -> void:
	var box := BoxShape3D.new()
	box.size = size
	_body(parent, box, offset, layer)

static func _disc(parent: Node3D, radius: float, height: float, y: float) -> void:
	var floor_shape := CylinderShape3D.new()
	floor_shape.radius = radius
	floor_shape.height = height
	_body(parent, floor_shape, Vector3.UP*y)

# Each GLB carries the pivot of its moving part, so the same assembly can be turned
# to any entrance heading without the mechanism orbiting the centre of the building.
static func _motion(model: Node3D, part_name: String, axis: String, angle: float, seconds: float, swing := false) -> void:
	var part := model.find_child(part_name, true, false) as MeshInstance3D
	if part == null:
		push_error("Missing articulated mesh "+part_name)
		return
	var motion := part.create_tween().set_loops()
	var key := "rotation:" + axis
	if swing:
		motion.set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
		motion.tween_property(part, key, angle, seconds).from(-angle)
		motion.tween_property(part, key, -angle, seconds)
	else:
		motion.tween_property(part, key, angle, seconds).from(0.)

static func build_landmark(parent: Node3D, kind: String, course_activity: Dictionary = {}) -> void:
	const BENCH := preload("res://scripts/teaching/CourseBench.gd")
	var custom := kind == "physics-bench" and not course_activity.is_empty()
	var model: Node3D = BENCH.new() if custom else _model(LANDMARKS[kind])
	model.name = "FacilityVisual"
	parent.add_child(model)
	if custom:
		model.call("setup",course_activity)
	# Facades face the walking route. Keep the original logical node and interaction centre.
	match kind:
		"physics-bench", "biology-bench":
			_disc(model,3.85,.26,.05)
			_box(model,Vector3(0,.83,0),Vector3(6.36,1.42,2.4))
			if kind == "physics-bench" and not custom:
				_motion(model,"Bob","z",.4,1.25,true)
		"hydrology":
			_box(model,Vector3(0,.05,0),Vector3(8.4,.26,4.4))
			_box(model,Vector3(0,1.5,0),Vector3(7.8,2.65,2.7))
			_motion(model,"Wheel","z",-TAU,9.5)
		"weather-station":
			_disc(model,2.78,.26,.05)
			_box(model,Vector3(0,1.45,0),Vector3(4.14,2.54,1.78))
			_motion(model,"Cups","y",TAU,3.7)
		"model-sandbox":
			_box(model,Vector3(0,.05,0),Vector3(8.28,.26,5.32))
			_box(model,Vector3(0,.93,0),Vector3(7.5,1.54,4.57))
		"assembly":
			_disc(model,4.6,.2,.1)
			_box(model,Vector3(0,.86,1.3),Vector3(5.18,1.36,1.14))
			_box(model,Vector3(-3.05,2.8,-.45),Vector3(1,5.2,1))
			_box(model,Vector3(2.62,2.05,-.9),Vector3(2.45,3.7,1))
			_motion(model,"Rotor","z",TAU,11.)
		"robot-track":
			_box(model,Vector3(0,.1,0),Vector3(11.35,.2,7.7))
			_box(model,Vector3(0,1.56,.55),Vector3(3.4,2.75,2))
			for x in [-4.1,4.1]:
				_box(model,Vector3(x,2.24,.2),Vector3(.56,4.1,.6))
			_motion(model,"Head","y",.59,2.4,true)
		"harbor":
			_box(model,Vector3(0,.1,0),Vector3(8.6,.2,5.4))
			_box(model,Vector3(0,1.45,-.32),Vector3(7.9,2.5,3.4))
		"warehouse":
			_box(model,Vector3(0,.1,0),Vector3(9.5,.2,7.6))
			_box(model,Vector3(0,2.52,-.86),Vector3(8.98,4.76,5.64))
			for x in [-3.24,3.24]:
				_box(model,Vector3(x,.99,2.8),Vector3(2.15,1.6,1.5))
		"greenhouse":
			_box(model,Vector3(0,.08,0),Vector3(10.68,.37,8.2))
			for side in [-1.,1.]:
				_box(model,Vector3(side*3.11,1.54,0),Vector3(3.57,2.53,7.36))
			_box(model,Vector3(0,5.37,0),Vector3(8.21,1.77,7.42))
			var panes := model.find_child("Panes",true,false) as MeshInstance3D
			var glass := StandardMaterial3D.new()
			glass.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
			glass.cull_mode = BaseMaterial3D.CULL_DISABLED
			glass.albedo_color = Color(.48,.86,.91,.24)
			glass.roughness = .16
			glass.rim_enabled = true
			glass.rim = .49
			panes.material_override = glass
			panes.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		"lookout":
			_disc(model,3.65,.3,.03)
			_disc(model,3.32,.17,.265)
			_disc(model,2.48,4.14,2.35)
			_disc(model,1.98,5.03,6.95)
			_disc(model,3.18,.55,9.73)
		"volcano-station":
			_disc(model,5.08,.35,.005)
			_disc(model,4.83,.13,.245)
			_box(model,Vector3(0,1.45,1.85),Vector3(4.44,2.26,1.17))
			_box(model,Vector3(0,2.29,-.89),Vector3(3.82,3.95,2.95))
			for x in [-3.02,3.02]:
				_box(model,Vector3(x,2.21,-1.02),Vector3(1.59,3.82,1.59))
		"resource-node", "maker-space":
			if kind == "resource-node":
				model.rotation.y = deg_to_rad(-168.72)
			_box(model,Vector3(0,.088,-.41),Vector3(7.6,.256,6.12))
			_box(model,Vector3(0,.847,1.06),Vector3(5.16,1.54,1.43))
			_box(model,Vector3(0,4.88,-.41),Vector3(8.4,.93,6.37))
			for s in [-1.,1.]:
				_box(model,Vector3(s*3.38,2.31,1.87),Vector3(.31,4.44,.31))
				_box(model,Vector3(s*2.42,1.41,-2.77),Vector3(2.14,2.52,1.04))
		"crystal-mine":
			var pillar := CylinderShape3D.new()
			pillar.radius = 3.89
			pillar.height = 3.6
			_body(model,pillar,Vector3.UP*1.8)
		"airship":
			var berth := CylinderShape3D.new()
			berth.radius = 6.18
			berth.height = .24
			_body(model,berth,Vector3.UP*.12)
			_box(model,Vector3(0,3.26,0),Vector3(8.92,3.49,3.22))
			_box(model,Vector3(0,10.12,0),Vector3(15.11,6.95,6.91),8)
			for x in [-4.3,4.3]:
				for z in [-2.,2.]:
					_box(model,Vector3(x,1.4,z),Vector3(.45,2.74,.45))
			for part in model.find_children("*","MeshInstance3D",true,false):
				if part.name in ["Hull","Envelope"]:
					var bob := part.create_tween().set_loops().set_trans(Tween.TRANS_SINE)
					bob.tween_property(part,"position:y",.3,2.3)
					bob.tween_property(part,"position:y",0.,2.3)
		"archive":
			# Walk up the three shallow risers without snagging the player capsule.
			var stairs := Node3D.new()
			model.add_child(stairs)
			stairs.position = Vector3(0,.12,3.752)
			stairs.rotation.x = .35877
			_box(stairs,Vector3.ZERO,Vector3(11.96,.16,1.111))
			_box(model,Vector3(0,.16,-.645),Vector3(11.75,.46,7.81))
			_box(model,Vector3(0,2.52,-1.325),Vector3(10.58,4.28,5.43))
			_box(model,Vector3(0,1.65,1.565),Vector3(2.36,2.54,.39))
			_box(model,Vector3(-3.75,4.19,.85),Vector3(3.34,7.62,3.63))
			_box(model,Vector3(3.62,1.07,2.28),Vector3(3.04,1.43,1.4))
			_box(model,Vector3(0,4.58,2.245),Vector3(4.22,.97,1.94))
			for x in [-1.666,1.666]:
				_box(model,Vector3(x,2.235,2.64),Vector3(.435,3.7,.435))
			_motion(model,"Minute","z",-TAU,240.)
			_motion(model,"Hour","z",-TAU,2880.)
		"library":
			_box(model,Vector3(0,3.76,-1.94),Vector3(15.20,7.52,8.44))
			_box(model,Vector3(0,2.02,2.53),Vector3(3.07,4.12,.67))
			for s in [-1.,1.]:
				_box(model,Vector3(s*6.67,4.19,.24),Vector3(3.72,8.5,3.76))
				_box(model,Vector3(s*2.,2.6,3.37),Vector3(.4,4.5,.4))
			for step in 3:
				_box(model,Vector3(0,.01+.19*step,-.86-.12*step),Vector3(17.-.42*step,.24,12.-.87*step))
		"knowledge-tree":
			var leaves := MeshInstance3D.new()
			leaves.name = "ArchiveLeaves"
			leaves.mesh = _mesh("archive_leaves")
			leaves.visibility_range_end = 112.0
			leaves.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			model.add_child(leaves)
			var terrace := CylinderShape3D.new()
			terrace.radius = 8.39
			terrace.height = .21
			_body(model,terrace,Vector3.UP*.105)
			var trunk := CylinderShape3D.new()
			trunk.radius = 2.35
			trunk.height = 11.9
			_body(model,trunk,Vector3.UP*5.95)
			_box(model,Vector3(0,.83,3.),Vector3(1.56,1.67,1.09))
			for s in [-1.,1.]:
				_box(model,Vector3(s*4.27,1.56,1.32),Vector3(2.52,2.95,.72))
		"quest-board":
			_box(model,Vector3(0,1.95,-.2),Vector3(4.44,3.93,.54))
			_box(model,Vector3(0,4.12,-.12),Vector3(6.62,.59,2.23))
			for side in [-1.,1.]:
				_box(model,Vector3(side*2.24,.58,1.27),Vector3(1.18,1.25,1.18))
		"gallery":
			var hall := CylinderShape3D.new()
			hall.radius = 5.45
			hall.height = .18
			_body(model,hall,Vector3.UP*.09)
			for k in range(-3,4):
				_box(model,Vector3(sin(k*.57)*4.3,2.51,-cos(k*.57)*4.3),Vector3(.59,4.64,.59))
			for x in [-2.74,0.,2.74]:
				_box(model,Vector3(x,1.66,0 if x==0. else -.73),Vector3(1.46,3.32,1.46))
			var roof := CylinderShape3D.new()
			roof.radius = 5.39
			roof.height = 1.22
			_body(model,roof,Vector3.UP*5.72)
		"camp":
			_box(model,Vector3(-2.66,1.13,-1.71),Vector3(4.26,2.26,4.))
			_box(model,Vector3(2.25,.87,-2.74),Vector3(3.32,1.75,3.08))
			var hearth := CylinderShape3D.new()
			hearth.radius = 1.12
			hearth.height = .59
			_body(model,hearth,Vector3(0,.29,1.64))
			for side in [-1.,1.]:
				_box(model,Vector3(side*2.65,.31,2.34),Vector3(.57,.57,2.))
		"shop":
			_box(model,Vector3(0,.11,-.41),Vector3(8.12,.25,5.35))
			_box(model,Vector3(0,1.,1.23),Vector3(6.48,1.88,1.26))
			_box(model,Vector3(0,1.88,-2.14),Vector3(7.19,3.6,.94))
			_box(model,Vector3(0,4.38,-.3),Vector3(8.39,1.2,6.19))
			for side in [-1.,1.]:
				_box(model,Vector3(side*3.52,1.97,1.71),Vector3(.4,3.84,.4))
		"world-gate":
			model.rotation.y = deg_to_rad(-36.0) - parent.rotation.y
			for side in [-1,1]:
				_box(model, Vector3(side*5.3,4.5,0), Vector3(4.3,9,3.1))
			_box(model, Vector3(0,8,0), Vector3(6.4,1.4,2.4))
		"plaza":
			var fountain := CylinderShape3D.new()
			fountain.radius = 4.7
			fountain.height = 1.06
			_body(model,fountain,Vector3.UP*.53)
			var column := CylinderShape3D.new()
			column.radius = 1.76
			column.height = 5.89
			_body(model,column,Vector3.UP*3.84)
			for side in [-1.,1.]:
				_box(model,Vector3(5.9*side,.31,0),Vector3(.73,.63,2.94))
				for z in [-3.32,3.32]:
					_box(model,Vector3(5.9*side,.55,z),Vector3(1.24,1.1,1.24))
		"amphitheater":
			var stage := CylinderShape3D.new()
			stage.radius = 6.69
			stage.height = .16
			_body(model,stage,Vector3.UP*.08)
			_box(model,Vector3(0,.94,.61),Vector3(1.6,1.74,1.06))
			for row in 3:
				var radius := 3.76+row*1.2
				var height := .74+row*.53
				for j in range(-7,8):
					var arc := Node3D.new()
					model.add_child(arc)
					arc.rotation.y = -j*.209
					_box(arc,Vector3(0,height*.5,-radius),Vector3(radius*.215,height,1.17))
			for side in [-1.,1.]:
				_box(model,Vector3(side*4.98,2.9,-.84),Vector3(.47,5.8,.47))
		"world-map":
			var atlas := CylinderShape3D.new()
			atlas.radius = 2.81
			atlas.height = 1.68
			_body(model,atlas,Vector3.UP*.84)
			for side in [-1.,1.]:
				_box(model,Vector3(side*3.22,1.,-1.86),Vector3(.58,2.,.58))
		"museum":
			_box(model,Vector3(0,3.49,-2.82),Vector3(18.,6.98,8.36))
			# A shallow ramp under the portico matches the stone steps.
			var ramp := Node3D.new()
			model.add_child(ramp)
			ramp.position = Vector3(0,.313,3.31)
			ramp.rotation.x = .338
			_box(ramp,Vector3.ZERO,Vector3(18.5,.16,2.55))
			_box(model,Vector3(0,.414,-2.31),Vector3(18.5,.828,9.1))
			for x in [-3.81,-2.39,2.39,3.81]:
				_box(model,Vector3(x,3.65,2.13),Vector3(.76,6.4,.76))
		"nature-deck":
			_box(model,Vector3(0,.04,-.39),Vector3(8.1,.28,6.41))
			_box(model,Vector3(0,4.84,-.32),Vector3(9.34,.77,7.2))
			for side in [-1.,1.]:
				_box(model,Vector3(side*3.57,.6,-.42),Vector3(.33,1.27,5.34))
				for z in [-2.77,1.93]:
					_box(model,Vector3(side*3.44,2.44,z),Vector3(.42,4.5,.42))
				_box(model,Vector3(side*1.81,1.,1.03),Vector3(.84,2.,1.1))
		"lab":
			model.rotation.y = deg_to_rad(-48.0) - parent.rotation.y
			# Centre is just inside the entrance so E remains available outside.
			model.position = model.transform.basis.z * -4.6
			var drum := CylinderShape3D.new()
			drum.radius = 7.1
			drum.height = 14.0
			_body(model, drum, Vector3(0,7,0))
			_box(model, Vector3(0,3,0), Vector3(34,6.2,5.9))
		"observatory":
			model.rotation.y = deg_to_rad(36.)-parent.rotation.y
			var dome := CylinderShape3D.new()
			dome.radius = 4.76
			dome.height = 9.1
			_body(model,dome,Vector3(0,4.55,0))
		"ruins":
			var plinth := CylinderShape3D.new()
			plinth.radius = 5.
			plinth.height = .45
			_body(model,plinth,Vector3.UP*.225)
			_box(model,Vector3(0,1.88,0),Vector3(1.5,3.75,1.5))
			for j in range(1,12):
				var angle := j*TAU/12.
				var h: float = [0.,3.6,7.,7.,7.,4.09,1.38,7.,7.,7.,2.45,1.1][j]
				_box(model,Vector3(3.97*sin(angle),h*.5,3.97*cos(angle)),Vector3(1.14,h,1.14))
		"cave-mouth":
			# The outer arch frames a short, walkable recess before the seam.
			_box(model,Vector3(0,2.96,-3.445),Vector3(10.11,6.22,2.49))
			_box(model,Vector3(0,4.94,-.24),Vector3(4.12,2.02,4.06))
			for s in [-1.,1.]:
				_box(model,Vector3(s*1.54,.77,-1.58),Vector3(1.05,1.6,1.57))
				_box(model,Vector3(s*3.18,2.08,-.15),Vector3(2.42,4.32,3.92))
				_box(model,Vector3(s*5.12,1.53,-.68),Vector3(2.86,3.22,4.1))
				_box(model,Vector3(s*4.15,.84,2.02),Vector3(3.77,1.86,1.26))
				_box(model,Vector3(s*2.644,1.07,2.893),Vector3(.56,2.23,.56))
			_motion(model,"Keystone","y",TAU,8.)
		"mine":
			_box(model,Vector3(0,2.8,-2.4),Vector3(9.6,5.6,2.9))
			for side in [-1.,1.]:
				_box(model,Vector3(3.7*side,1.92,0),Vector3(3.6,3.84,2.8))
		"workshop":
			model.rotation.y = deg_to_rad(-141.) - parent.rotation.y
			_box(model,Vector3(0,2.32,-.89),Vector3(9.55,4.68,4.64))
			for s in [-1.,1.]:
				_box(model,Vector3(2.42*s,.65,2.26),Vector3(2.7,1.27,1.03))
				_box(model,Vector3(4.68*s,1.75,3.38),Vector3(.4,3.35,.48))
			var wheel := _model("sails")
			wheel.position = Vector3(0,7.54,2.75)
			model.add_child(wheel)
			wheel.create_tween().set_loops().tween_property(wheel,"rotation:z",-TAU,19.0).from(0.)
		"chemistry-bench":
			model.rotation.y = deg_to_rad(-54.0) - parent.rotation.y
			_box(model, Vector3(0,.9,0), Vector3(4.8,1.75,2.0))
			for step in 3:
				var disc := CylinderShape3D.new()
				disc.radius = 6.0 - step*.33
				disc.height = .15
				_body(model, disc, Vector3(0,.075+step*.15,0))

static func build_garden(parent: Node3D, id: String, elevation: float) -> void:
	var root := Node3D.new()
	root.name = "Garden"
	root.position.y = elevation
	parent.add_child(root)
	var data := manifest(id)
	var lawn := MeshInstance3D.new()
	lawn.name = "Meadow"
	lawn.mesh = _mesh(GARDENS[id])
	var ground := ShaderMaterial.new()
	ground.shader = GROUND
	ground.set_shader_parameter("science", id == "island.science")
	ground.set_shader_parameter("mill", id == "island.workshop")
	ground.set_shader_parameter("mineral", id == "island.crystal")
	lawn.material_override = ground
	lawn.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	lawn.lod_bias = 20.0
	root.add_child(lawn)
	var shape := lawn.mesh.create_trimesh_shape()
	shape.backface_collision = true
	_body(root, shape, Vector3.ZERO)
	var lake_mat := ShaderMaterial.new()
	lake_mat.shader = WATER
	lake_mat.set_shader_parameter("mineral", id == "island.crystal")
	for patch in data.lakes:
		var lake := MeshInstance3D.new()
		var plane := PlaneMesh.new()
		plane.size = Vector2(patch[2]*2.5, patch[3]*2.5)
		lake.mesh = plane
		lake.position = Vector3(patch[0], -.088, patch[1])
		lake.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		lake.material_override = lake_mat
		root.add_child(lake)
	# Building plots are level areas baked beside the streets, with a spur to each door.
	var plot_index := 0
	for plot in data.get("plots",[]):
		var foundry := _model("kiln" if plot_index%3==1 else "foundry")
		foundry.position = Vector3(plot[0],plot[1],plot[2])
		foundry.rotation.y = plot[3]
		root.add_child(foundry)
		_box(foundry,Vector3(0,3.42,0),Vector3(9.85,7.21,6.95))
		plot_index += 1
	var lighting := {}
	for kind in data.placements:
		_plant(root, kind, data.placements[kind], lighting)
	dress_walks(root, id, ground, lighting)

# Pair two meshes on exactly the same stand. Computing one bounds box is
# important: Godot measures visibility from the AABB centre, not the pivot.
static func tree_distance(near_group: MultiMeshInstance3D, kind: String) -> void:
	var near_batch := near_group.multimesh
	var far_batch := MultiMesh.new()
	far_batch.transform_format = MultiMesh.TRANSFORM_3D
	far_batch.use_colors = near_batch.use_colors
	far_batch.mesh = _mesh("far_" + kind)
	far_batch.instance_count = near_batch.instance_count
	var local := near_batch.mesh.get_aabb().merge(far_batch.mesh.get_aabb())
	var bounds := AABB()
	for i in near_batch.instance_count:
		var xf := near_batch.get_instance_transform(i)
		far_batch.set_instance_transform(i, xf)
		if near_batch.use_colors:
			far_batch.set_instance_color(i, near_batch.get_instance_color(i))
		var item := xf * local
		bounds = item if i == 0 else bounds.merge(item)
	# Larger cells need extra room to keep the nearest tree detailed.
	var distance := 118.0 + .5 * Vector2(bounds.size.x, bounds.size.z).length()
	var far_group := MultiMeshInstance3D.new()
	far_group.name = "Distant_" + kind
	far_group.multimesh = far_batch
	far_group.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	near_group.custom_aabb = bounds.grow(.2)
	far_group.custom_aabb = near_group.custom_aabb
	near_group.visibility_range_end = distance
	far_group.visibility_range_begin = distance
	far_group.visibility_range_end = 395.0
	near_group.add_child(far_group)

static func _plant(root: Node3D, kind: String, list: Array, lighting := {}) -> void:
	# IslandDecor also plants groves here, without a terrain texture.
	if kind in TREES:
		list = list.filter(func(t): return not blocks_view(t[0],t[2],4.81*t[3]+.56))
	if list.is_empty(): return
	if kind in TREES or kind in ["lamp","shrub"]:
		lighting[kind] = list
	var mesh := _mesh(kind)
	# The crystal ridge sits behind the arrival portal. Share one hull
	# per rock type across the same transforms as the visible instances.
	var camera_body: StaticBody3D
	var hull: ConvexPolygonShape3D
	if kind in ["seam", "geode_rock"]:
		camera_body = StaticBody3D.new()
		camera_body.name = "Camera_" + kind
		camera_body.collision_layer = 8
		camera_body.collision_mask = 0
		hull = ConvexPolygonShape3D.new()
		hull.points = mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX]
		root.add_child(camera_body)
	var batches := {}
	var groundcover := kind in FIELD_PATCHES
	var cell_size := 20.0 if groundcover else 34.0
	for i in list.size():
		var item: Array = list[i]
		var p := Vector3(item[0],item[1],item[2])
		var s := float(item[3])
		var transform := Transform3D(Basis(Vector3.UP,item[4]).scaled(Vector3.ONE*s),p)
		if camera_body != null:
			var slot := camera_body.create_shape_owner(camera_body)
			camera_body.shape_owner_set_transform(slot, transform)
			camera_body.shape_owner_add_shape(slot, hull)
		if kind in TREES:
			# Render by cell, retaining the two independent camera and trunk colliders.
			var trunk := CylinderShape3D.new()
			trunk.radius = .34*s
			trunk.height = 2.8*s
			_body(root,trunk,p + Vector3.UP*1.3*s)
			var crown := SphereShape3D.new()
			crown.radius = 3.45*s
			_body(root,crown,p + Vector3.UP*5.6*s,8)
		var key := Vector2i(floori(p.x/cell_size),floori(p.z/cell_size))
		if not batches.has(key):
			batches[key] = []
		batches[key].append(transform)
	for cell in batches.values():
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.mesh = mesh
		mm.instance_count = cell.size()
		for i in cell.size():
			mm.set_instance_transform(i,cell[i])
		var group := MultiMeshInstance3D.new()
		group.name = kind
		group.multimesh = mm
		if kind in TREES:
			tree_distance(group,kind)
		else:
			group.visibility_range_end = 54.0 if groundcover else 76.0
		if groundcover:
			group.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		root.add_child(group)


# The height field and the road contours share a local origin at island.topY.
# See integration/tools/bake_walks.py. A half-metre texel identifies through roads.
static func dress_walks(root: Node3D, id: String, ground: ShaderMaterial, lighting: Dictionary) -> void:
	var path := DIR + "walk_" + id.trim_prefix("island.") + ".json"
	var data: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(path))
	if data.paving is Dictionary:
		var m: Dictionary = data.paving
		var width := int(m.size[0])
		var height := int(m.size[1])
		var packed := Marshalls.base64_to_raw(m.bytes)
		var bytes := packed.decompress(2 * width * height, FileAccess.COMPRESSION_DEFLATE)
		var map := Image.create_from_data(width, height, false, Image.FORMAT_RG8, bytes)
		# Pack lamp falloff (B) and short-range trunk occlusion (A) into the
		# existing lookup. Only stamp actual placements after sightline culling.
		map.convert(Image.FORMAT_RGBA8)
		var origin := Vector2(m.lo[0], m.lo[1])
		for kind in lighting:
			var lamp: bool = kind in ["lamp","waylight"]
			for item: Array in lighting[kind]:
				if lamp:
					var height_at_glass := 3.10 if kind == "lamp" else 2.14
					var mount := Vector3(item[0],item[1],item[2]) + Vector3.UP * height_at_glass * float(item[3])
					preload("res://scripts/world_shell/RiverLanterns.gd").mount(root, mount, 0.86)
				var center := (Vector2(item[0],item[2])-origin)*2.0 - Vector2(0.5,0.5)
				var radius := (14.0 if lamp else (2.92 if kind == "shrub" else 5.4))*float(item[3])
				_stamp_light(map, center, radius, lamp)
		# Roadside roses have yaw at index 3 and scale at index 4.
		for row: Array in data.instances.get("verge_rose", []):
			var center := (Vector2(row[0],row[2]) - origin)*2.0 - Vector2(.5,.5)
			_stamp_light(map, center, 2.23*float(row[4]), false)
		ground.set_shader_parameter("boulevards", ImageTexture.create_from_image(map))
		ground.set_shader_parameter("map_rect", Vector4(m.lo[0], m.lo[1], width * .5, height * .5))
	var verge := Node3D.new()
	verge.name = "Roadside"
	root.add_child(verge)
	for point: Array in data.markers:
		_wayfinder(verge, point)
	var nectar := {}
	for key: String in data.instances:
		var trim := key.begins_with("trim_")
		var flowers := key.begins_with("verge_") and key != "verge_bench"
		var size := 48.0 if trim else (21.0 if flowers else 34.0)
		var batches := {}
		for row: Array in data.instances[key]:
			var pos := Vector3(row[0], row[1], row[2])
			var angle := float(row[3])
			var length_scale := float(row[4])
			var breadth := 1.0 if trim else length_scale
			# Orient the long axis along the contour, then follow the cross-slope.
			var tangent := Vector3(cos(angle), row[5], -sin(angle)).normalized()
			var side := Vector3(sin(angle), row[6], cos(angle))
			var up := side.cross(tangent).normalized()
			var axes := Basis(tangent * length_scale, up * breadth, tangent.cross(up) * breadth)
			var transform := Transform3D(axes, pos)
			var bucket := Vector2i(floori(pos.x / size), floori(pos.z / size))
			if not batches.has(bucket):
				batches[bucket] = []
			batches[bucket].append(transform)
			butterfly_home(nectar, key, transform)
			if key == "verge_bench":
				var seat := Node3D.new()
				seat.transform = transform
				verge.add_child(seat)
				_box(seat, Vector3(0,.24,0), Vector3(1.98,.5,.54))
				_box(seat, Vector3(0,.73,.254), Vector3(1.98,.53,.1))
		var mesh := _mesh(key)
		for items: Array in batches.values():
			var batch := MultiMesh.new()
			batch.transform_format = MultiMesh.TRANSFORM_3D
			batch.mesh = mesh
			batch.instance_count = items.size()
			for i in items.size():
				batch.set_instance_transform(i, items[i])
			var group := MultiMeshInstance3D.new()
			group.name = key
			group.multimesh = batch
			group.visibility_range_end = 93.0 if trim else (45.0 if flowers else 62.0)
			group.visibility_range_end_margin = 3.0
			if trim or flowers:
				group.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			verge.add_child(group)
	plant_butterflies(verge, nectar)

# A single butterfly is drawn to the tallest flowers in a patch. Skip the
# small rail planters, snowy slopes and volcanic beds. No gameplay colliders.
static func butterfly_home(homes: Dictionary, kind: String, pose: Transform3D) -> void:
	if kind not in ["verge_coral","verge_gold","verge_blue"]: return
	var scale := pose.basis.y.length()
	if scale < .85: return
	var cell := Vector2i(floori(pose.origin.x/9.),floori(pose.origin.z/9.))
	var height := .83 if kind == "verge_blue" else (.75 if kind == "verge_coral" else .68)
	var point := pose * Vector3(.075,height,0.)
	if not homes.has(cell) or homes[cell].basis.y.length() < scale:
		homes[cell] = Transform3D(pose.basis, point)

# Filter neighbours before splitting into batches so seams between cells
# cannot create a row of insects. A batch spans at most 3 x 3 flower patches.
static func butterfly_groups(homes: Dictionary) -> Dictionary:
	var taken := {}
	var batches := {}
	for cell: Vector2i in homes:
		var pose: Transform3D = homes[cell]
		var crowded := false
		for d in [Vector2i.UP,Vector2i.DOWN,Vector2i.LEFT,Vector2i.RIGHT,Vector2i(-1,1),Vector2i(1,1),Vector2i(-1,-1),Vector2i(1,-1)]:
			if taken.has(cell+d) and pose.origin.distance_squared_to(taken[cell+d]) < 20.:
				crowded = true
				break
		if crowded: continue
		taken[cell] = pose.origin
		var tile := Vector2i(floori(cell.x/3.),floori(cell.y/3.))
		if not batches.has(tile): batches[tile] = []
		batches[tile].append(pose)
	return batches

static func plant_butterflies(parent: Node3D, homes: Dictionary) -> void:
	for poses: Array in butterfly_groups(homes).values():
		var bounds := AABB(poses[0].origin,Vector3.ZERO)
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.mesh = _mesh("garden_butterfly")
		mm.instance_count = poses.size()
		for i in poses.size():
			mm.set_instance_transform(i, poses[i])
			bounds = bounds.expand(poses[i].origin)
		var group := MultiMeshInstance3D.new()
		group.name = "Butterflies"
		group.multimesh = mm
		group.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		group.custom_aabb = bounds.grow(2.0)
		group.visibility_range_end = bounds.size.length()*.5 + 27.
		parent.add_child(group)

static func _stamp_light(map: Image, center: Vector2, radius: float, lamp: bool) -> void:
	var radius_sq := radius * radius
	for y in range(maxi(0, ceili(center.y-radius)), mini(map.get_height(), floori(center.y+radius)+1)):
		for x in range(maxi(0, ceili(center.x-radius)), mini(map.get_width(), floori(center.x+radius)+1)):
			var t := 1.0 - center.distance_squared_to(Vector2(x,y)) / radius_sq
			if t <= 0.0: continue
			var pixel := map.get_pixel(x,y)
			if lamp:
				pixel.b = minf(1.0, pixel.b + t*t*t)
			else:
				pixel.a = minf(pixel.a, 1.0-0.39*t*t*t)
			map.set_pixel(x,y,pixel)

# Enamel arrows point in world space. Back plates have their own type so the
# lettering stays readable from both directions without rotating the post.
static func _wayfinder(root: Node3D, point: Array) -> void:
	var post := MeshInstance3D.new()
	post.name = "TrailDirections"
	post.mesh = _mesh("trail_marker")
	post.position = Vector3(point[0], point[1], point[2])
	post.rotation.y = point[3]
	post.visibility_range_end = 67.
	root.add_child(post)
	post.add_to_group(&"garden_wayfinders")
	_box(post, Vector3(0,1.16,0), Vector3(.37,2.4,.37))
	var font := load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
	for row in 2:
		var title := String(point[4 + row])
		var x := -.27 if row == 0 else .27
		var y := 2.134 if row == 0 else 1.478
		var scale := minf(.0069, 1.396 / (48. * title.length()))
		for face in [-1.,1.]:
			var pos := Vector3(x,y,.139 * face)
			var label := Geo.label(post,title,pos,Color("#fff0bf"),font,48,scale,PI if face < 0. else 0.)
			label.double_sided = false
			label.outline_size = 2
			label.visibility_range_end = 31.
