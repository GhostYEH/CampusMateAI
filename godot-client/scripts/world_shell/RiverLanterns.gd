extends Node
## 路面远处的光晕随地形加载。附近四个发光点保留方向与明暗，照亮角色、桥面和植被。
const GROUP := &"river_lanterns"
const SLOTS := [&"river_lamp_0", &"river_lamp_1", &"river_lamp_2", &"river_lamp_3"]
const REACH := 18.0
const SKIN := preload("res://shaders/river_character.gdshader")

var _sources: Array[Dictionary] = []
var _player: Node3D
var _last_position := Vector3.INF

func _ready() -> void:
	add_to_group(GROUP)

func _exit_tree() -> void:
	for slot in SLOTS:
		RenderingServer.global_shader_parameter_set(slot, Vector4.ZERO)

# Called once at placement time, after the fixture's parent has its transform.
static func mount(host: Node3D, offset: Vector3, energy: float) -> void:
	if not host.is_inside_tree(): return
	var rig := host.get_tree().get_first_node_in_group(GROUP)
	if rig != null:
		rig._sources.append({"point":host.to_global(offset), "energy":energy})

# Only override the simple opaque skin used by the academy's animated GLBs.
# Imported meshes and any special character materials remain shared and intact.
static func light_character(model: Node) -> void:
	for part: MeshInstance3D in model.find_children("*", "MeshInstance3D", true, false):
		if not part.mesh: continue
		for i in part.mesh.get_surface_count():
			var source := part.get_active_material(i) as StandardMaterial3D
			if source == null or source.resource_name != "skin" or source.albedo_texture == null: continue
			if source.transparency != BaseMaterial3D.TRANSPARENCY_DISABLED or source.vertex_color_use_as_albedo: continue
			if source.normal_enabled or source.emission_enabled or source.metallic > 0.0: continue
			var material := ShaderMaterial.new()
			material.shader = SKIN
			material.set_shader_parameter(&"skin", source.albedo_texture)
			material.set_shader_parameter(&"tint", source.albedo_color)
			material.set_shader_parameter(&"roughness", source.roughness)
			material.set_shader_parameter(&"specular", source.metallic_specular)
			part.set_surface_override_material(i, material)

func illuminate(strength: float) -> void:
	# The shader reads dusk intensity separately. Only update lamp positions
	# after a move, never every time the clock advances.
	if strength <= 0.0: return
	if not is_instance_valid(_player):
		_player = get_tree().get_first_node_in_group("player") as Node3D
		if _player == null: return
	var at := _player.global_position
	if _last_position.distance_squared_to(at) <= 0.25: return
	_last_position = at
	var nearby: Array[Dictionary] = []
	for source in _sources:
		var distance_sq := at.distance_squared_to(source.point)
		if distance_sq < REACH * REACH:
			source.distance = sqrt(distance_sq)
			nearby.append(source)
	nearby.sort_custom(func(a, b): return a.distance < b.distance)
	# Fade at the handoff between two fixtures as well as at the range limit.
	var limit: float = nearby[SLOTS.size()].distance if nearby.size() > SLOTS.size() else REACH
	for i in SLOTS.size():
		var lamp := Vector4.ZERO
		if i < nearby.size():
			var source := nearby[i]
			var p: Vector3 = source.point
			var power: float = source.energy * (1.0 - smoothstep(limit-4.0, limit, source.distance))
			lamp = Vector4(p.x,p.y,p.z,power)
		RenderingServer.global_shader_parameter_set(SLOTS[i],lamp)
