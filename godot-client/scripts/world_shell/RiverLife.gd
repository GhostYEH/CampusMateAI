extends Node3D
## Local effects stay bounded independently of the player’s route between islands.
const GARDEN := preload("res://scripts/world_shell/GardenCampus.gd")
const WHITE := Color("#fff4ce")
var _avatar: CharacterBody3D
var _balloons: Array[Node3D] = []
var _flights: Array[Vector3] = []
var _families: Array = []
var _motes: MultiMeshInstance3D
var _weather: ShaderMaterial
var _time := 0.
var _zone := ""
var _foot := 0.
var _previous := Vector3.ZERO
var _flock_home := Vector3.ZERO
var _birds: Node3D
var _pet: Node3D
var _wings: Array[Node3D] = []
var _duck_meshes := {}
var _pools := [Vector3(-5.2,-.086,92.4), Vector3(159.1,6.995,-9.2),Vector3(-158.4,-2.79,147.6)]

func _ready() -> void:
	_pet = GARDEN._model("firefly")
	_pet.name = "ClockworkFirefly"
	add_child(_pet)
	_pet.visible = false
	for part in _pet.find_children("*Wing","MeshInstance3D",true,false):
		_wings.append(part)
	_flights.assign([Vector3(17.,16.,26.),Vector3(77.,22.,77.),Vector3(135.,36.,-95.),Vector3(-165.,22.,189.),Vector3(171.,24.,204.),Vector3(257.,26.,112.)])
	for point in _flights:
		var balloon := GARDEN._model("balloon")
		balloon.position = point
		balloon.scale *= .83
		add_child(balloon)
		_balloons.append(balloon)
		for mesh in balloon.find_children("*","MeshInstance3D",true,false):
			mesh.visibility_range_end = 174.
	for pool in _pools:
		var ducks := Node3D.new()
		ducks.position = pool
		add_child(ducks)
		for j in 4:
			_make_duck(ducks,j==0)
		_families.append(ducks)
	_make_weather()
	_make_flock()

func _oval(surface: SurfaceTool, unit: Array, pos: Vector3, size: Vector3, swatch: int) -> void:
	var vertices: PackedVector3Array = unit[Mesh.ARRAY_VERTEX]
	var normals: PackedVector3Array = unit[Mesh.ARRAY_NORMAL]
	surface.set_uv(Vector2((swatch+.5)/5.0,.5))
	for i in unit[Mesh.ARRAY_INDEX]:
		surface.set_normal((normals[i] / size).normalized())
		surface.add_vertex(pos + size * vertices[i])

# Body, bill, eyes and wings always move together. Keep the exact oval surfaces
# in one indexed mesh per coat, shared across the three ponds.
func _duck_mesh(adult: bool) -> Mesh:
	if _duck_meshes.has(adult):
		return _duck_meshes[adult]
	var ball := SphereMesh.new()
	ball.radius = .5
	ball.height = 1.
	ball.radial_segments = 10
	ball.rings = 6
	var unit := ball.get_mesh_arrays()
	var surface := SurfaceTool.new()
	surface.begin(Mesh.PRIMITIVE_TRIANGLES)
	# A five-texel palette reuses the ordinary textured material shader on WebGL.
	var colors := Image.create_empty(5,1,false,Image.FORMAT_RGBA8)
	colors.set_pixel(0,0,WHITE if adult else Color("#ffcf43"))
	colors.set_pixel(1,0,Color("#136154"))
	colors.set_pixel(2,0,Color("#d98028"))
	colors.set_pixel(3,0,Color("#1d2530"))
	colors.set_pixel(4,0,Color("#9b6657") if adult else Color("#ed9d36"))
	_oval(surface,unit,Vector3(0,.12,0),Vector3(.51,.43,.81),0)
	_oval(surface,unit,Vector3(0,.44,.24),Vector3(.39,.42,.4),1 if adult else 0)
	_oval(surface,unit,Vector3(0,.395,.47),Vector3(.16,.07,.26),2)
	for side in [-1.,1.]:
		_oval(surface,unit,Vector3(.144*side,.49,.358),Vector3.ONE*.055,3)
		_oval(surface,unit,Vector3(.228*side,.18,-.13),Vector3(.114,.29,.5),4)
	surface.index()
	var paint := StandardMaterial3D.new()
	paint.albedo_texture = ImageTexture.create_from_image(colors)
	paint.roughness = .82
	surface.set_material(paint)
	var mesh := surface.commit()
	_duck_meshes[adult] = mesh
	return mesh

func _make_duck(family: Node3D, adult: bool) -> void:
	var duck := Node3D.new()
	family.add_child(duck)
	if not adult: duck.scale *= .59
	var body := MeshInstance3D.new()
	body.mesh = _duck_mesh(adult)
	body.visibility_range_end = 48.
	duck.add_child(body)
	var wake := Geo.torus(duck,.495,.52,Vector3(0,.016,0),Color("#96ddd1"),"Wake",18)
	wake.rotation.x = 0.
	wake.scale.z = 1.5
	wake.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	wake.visibility_range_end = 43.

func _make_weather() -> void:
	var particles := MultiMesh.new()
	particles.transform_format = MultiMesh.TRANSFORM_3D
	var flake := QuadMesh.new()
	flake.size = Vector2(1.,1.)
	particles.mesh = flake
	particles.instance_count = 220
	var rng := RandomNumberGenerator.new()
	rng.seed = 318
	for i in particles.instance_count:
		var p := Vector3(rng.randf_range(-19,19),rng.randf_range(-1.,17.),rng.randf_range(-19,19))
		particles.set_instance_transform(i,Transform3D(Basis.IDENTITY,p))
	_motes = MultiMeshInstance3D.new()
	_motes.multimesh = particles
	_motes.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_motes.custom_aabb = AABB(Vector3(-25,-6,-25),Vector3(50,30,50))
	_weather = ShaderMaterial.new()
	_weather.shader = preload("res://shaders/river_drifts.gdshader")
	_motes.material_override = _weather
	add_child(_motes)

func _make_flock() -> void:
	_birds = Node3D.new()
	add_child(_birds)
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for s in [-1.,1.]:
		for wing in [
			[Vector3(0,0,.28),Vector3(s*.56,.12,.04),Vector3(s*.26,.05,-.27)],
			[Vector3(0,0,.28),Vector3(s*.26,.05,-.27),Vector3(0,0,-.31)],
			[Vector3(s*.56,.12,.04),Vector3(s*1.07,.1,-.48),Vector3(s*.26,.05,-.27)],
			[Vector3(0,0,.25),Vector3(.21*s,0,-.58),Vector3(0,0,-.34)]
		]:
			for p in wing: st.add_vertex(p)
	var mesh := st.commit()
	var ink := ShaderMaterial.new()
	ink.shader = preload("res://shaders/river_swifts.gdshader")
	for j in 7:
		var bird := MeshInstance3D.new()
		bird.mesh = mesh
		bird.material_override = ink
		bird.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		bird.position = Vector3(-.24*j*j,.45*sin(j),3.6*(j-3))
		bird.scale *= .52+float(j%3)*.093
		_birds.add_child(bird)

func _process(delta: float) -> void:
	_time += delta
	if not is_instance_valid(_avatar):
		_avatar = get_tree().get_first_node_in_group("player")
		return
	var pos := _avatar.global_position
	for i in _balloons.size():
		var phase := _time*.13+i
		_balloons[i].position = _flights[i]+Vector3(7.*sin(phase*.49),1.3*sin(phase),4.*cos(phase*.46))
		_balloons[i].rotation = Vector3(.06*sin(phase),phase*.15,.054*cos(phase))
	for i in _families.size():
		var family: Node3D = _families[i]
		family.visible = pos.distance_squared_to(_pools[i])<2304.
		if not family.visible: continue
		for j in 4:
			var t := _time*.17-j*.363
			var duck := family.get_child(j) as Node3D
			duck.position = Vector3(3.9*sin(t)+.27*sin(2.*t+j),.021*sin(2.*_time+j),3.*cos(t))
			duck.rotation.y = t + PI*.5
	var district := GameState.current_scene_id
	if district != _zone:
		_zone = district
		_flock_home = pos
		_weather.set_shader_parameter("weather",int({"island.snow":1,"island.volcano":2,"island.history":3,"island.cave-chamber":4,"island.crystal":4}.get(_zone,0)))
		_motes.multimesh.visible_instance_count = 220 if _zone=="island.snow" else 70
		if OS.has_feature("web"):
			JavaScriptBridge.eval("window.riverSound?.area("+JSON.stringify(_zone)+")")
	var camera := get_viewport().get_camera_3d()
	var atlas := camera == null or camera.projection == Camera3D.PROJECTION_ORTHOGONAL
	_pet.visible = not atlas and GameState.has_item("item.shell.firefly") and not GameState.has_flag("world.shell.firefly-resting")
	if _pet.visible:
		var home := pos+camera.global_basis.x*.94+Vector3.UP*(1.65+.19*sin(_time*3.))
		_pet.global_position = home if _pet.global_position.distance_to(home)>5. else _pet.global_position.lerp(home,1.-exp(-4.8*delta))
		_pet.rotation = Vector3(.08*sin(_time*4.),camera.rotation.y+sin(_time*.94)*.71,.061*cos(_time*4.))
		for wing in _wings:
			wing.rotation.z = (.25+.43*sin(_time*27.))*(1. if wing.name=="RightWing" else -1.)
	_motes.visible = not atlas
	_motes.global_position = pos
	_birds.visible = not atlas and _zone != "island.cave-chamber"
	var angle := _time*.143
	_birds.position = _flock_home+Vector3(sin(angle)*51.,13.+2.*sin(_time*.6),-cos(angle)*51.)
	_birds.rotation.y = PI*.5-angle
	if _avatar.is_on_floor() and _avatar.input_enabled and _previous.distance_squared_to(pos)<1.:
		_foot += _previous.distance_to(pos)
		if _foot>2.18:
			_foot = 0.
			if OS.has_feature("web"):
				JavaScriptBridge.eval("window.riverSound?.play('step')")
	_previous = pos
