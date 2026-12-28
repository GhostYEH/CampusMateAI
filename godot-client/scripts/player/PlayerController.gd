extends CharacterBody3D
## PlayerController — CharacterBody3D + 相机相对移动 + 碰撞。
## 固定等距视角下，W/S 沿屏幕纵深，A/D 沿屏幕横向。

@export var walk_speed := 4.5
@export var run_speed := 6.2
@export var acceleration := 18.0
@export var gravity := 24.0

var input_enabled := true
var facing := Vector3(0, 0, -1)
var _visual_root: Node3D
var _body_mesh: MeshInstance3D
var _step_phase := 0.0
var stick := Vector2.ZERO
var force_run := false
var _jump_buffer := 0.0
var _grace := 0.0
var _character_animation: AnimationPlayer
var _character_anim := ""
const EXPLORER := preload("res://scripts/player/Explorer.gd")
var _explorer: EXPLORER

func _ready() -> void:
	add_to_group("player")
	collision_layer = 1
	collision_mask = 1
	floor_snap_length = 0.45
	floor_max_angle = deg_to_rad(55.0)
	_build_collision()
	_build_visual()
	walk_speed = WorldAdapter.get_move_speed()
	run_speed = WorldAdapter.get_run_speed()

func _build_collision() -> void:
	var shape_node := CollisionShape3D.new()
	shape_node.name = "PlayerCollision"
	var capsule := CapsuleShape3D.new()
	capsule.radius = 0.34
	capsule.height = 1.7
	shape_node.shape = capsule
	shape_node.position.y = 0.85
	add_child(shape_node)

func _build_visual() -> void:
	_visual_root = Node3D.new()
	_visual_root.name = "Visual"
	add_child(_visual_root)

	_body_mesh = MeshInstance3D.new()
	_body_mesh.name = "Body"
	var body_capsule := CapsuleMesh.new()
	body_capsule.radius = 0.30
	body_capsule.height = 0.95
	_body_mesh.mesh = body_capsule
	_body_mesh.position.y = 0.62
	_body_mesh.material_override = Palette.material(Palette.teal())
	_visual_root.add_child(_body_mesh)

	var head := MeshInstance3D.new()
	var head_sphere := SphereMesh.new()
	head_sphere.radius = 0.24
	head_sphere.height = 0.48
	head.mesh = head_sphere
	head.position.y = 1.36
	head.material_override = Palette.material(Palette.ivory_light())
	_visual_root.add_child(head)

	var visor := MeshInstance3D.new()
	var visor_mesh := BoxMesh.new()
	visor_mesh.size = Vector3(0.32, 0.10, 0.08)
	visor.mesh = visor_mesh
	visor.position = Vector3(0, 1.39, -0.20)
	visor.material_override = Palette.material(Palette.gold())
	_visual_root.add_child(visor)

	var pack := MeshInstance3D.new()
	var pack_mesh := BoxMesh.new()
	pack_mesh.size = Vector3(0.26, 0.38, 0.16)
	pack.mesh = pack_mesh
	pack.position = Vector3(0, 0.72, 0.25)
	pack.material_override = Palette.material(Palette.gold())
	_visual_root.add_child(pack)

	# 巡检帽与围巾，让玩家在等距视角下有明确的角色剪影。
	var hat_brim := MeshInstance3D.new()
	var brim_mesh := CylinderMesh.new()
	brim_mesh.top_radius = 0.34
	brim_mesh.bottom_radius = 0.36
	brim_mesh.height = 0.06
	brim_mesh.radial_segments = 16
	hat_brim.mesh = brim_mesh
	hat_brim.position.y = 1.54
	hat_brim.material_override = Palette.material(Palette.teal_dark())
	_visual_root.add_child(hat_brim)

	var hat_crown := MeshInstance3D.new()
	var crown_mesh := CylinderMesh.new()
	crown_mesh.top_radius = 0.19
	crown_mesh.bottom_radius = 0.23
	crown_mesh.height = 0.18
	crown_mesh.radial_segments = 12
	hat_crown.mesh = crown_mesh
	hat_crown.position.y = 1.64
	hat_crown.material_override = Palette.material(Palette.teal())
	_visual_root.add_child(hat_crown)

	var scarf := MeshInstance3D.new()
	var scarf_mesh := TorusMesh.new()
	scarf_mesh.inner_radius = 0.20
	scarf_mesh.outer_radius = 0.31
	scarf_mesh.rings = 12
	scarf_mesh.ring_segments = 6
	scarf.mesh = scarf_mesh
	scarf.position.y = 1.12
	scarf.rotation_degrees.x = 90.0
	scarf.material_override = Palette.material(Palette.gold())
	_visual_root.add_child(scarf)

	if WorldAdapter.is_shell() and WorldAdapter.get_world_id() == "world.shell.hewang":
		_explorer = EXPLORER.new(self)
	else:
		_build_default_marker()
	_try_spawn_character()

func _build_default_marker() -> void:
	# 柔和的落地阴影，帮助判断角色与地面的距离。
	var shadow := MeshInstance3D.new()
	shadow.name = "BlobShadow"
	var shadow_mesh := PlaneMesh.new()
	shadow_mesh.size = Vector2(0.82, 0.82)
	shadow.mesh = shadow_mesh
	shadow.position.y = 0.015
	var shadow_material := StandardMaterial3D.new()
	shadow_material.albedo_color = Color(0.04, 0.07, 0.06, 0.24)
	shadow_material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	shadow_material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	shadow_material.cull_mode = BaseMaterial3D.CULL_DISABLED
	shadow.material_override = shadow_material
	add_child(shadow)

	# 脚下圆环，帮助在等距视角里判断落点。
	var ring := MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = 0.40
	torus.outer_radius = 0.47
	torus.rings = 20
	torus.ring_segments = 8
	ring.mesh = torus
	ring.position.y = 0.03
	if not WorldAdapter.is_shell():
		ring.rotation_degrees.x = 90.0
	ring.material_override = Palette.material(Palette.gold_light(), Palette.gold(), 1.0, true)
	add_child(ring)

## 优先使用资产库中的学生角色 GLB；加载失败才保留程序化占位体。
func _try_spawn_character() -> void:
	var path := "res://assets/models/char-student-01.glb"
	if not ResourceLoader.exists(path):
		return
	var packed: PackedScene = load(path)
	if packed == null:
		return
	var instance := packed.instantiate()
	if instance == null:
		return
	var model_root := Node3D.new()
	model_root.name = "CharacterModel"
	_visual_root.add_child(model_root)
	model_root.add_child(instance)
	if WorldAdapter.is_shell():
		preload("res://scripts/world_shell/RiverLanterns.gd").light_character(instance)
	model_root.scale = Vector3.ONE
	for child in _visual_root.get_children():
		if child is MeshInstance3D and child != model_root:
			(child as MeshInstance3D).visible = false
	var players := instance.find_children("*", "AnimationPlayer", true, false)
	if not players.is_empty():
		_character_animation = players[0] as AnimationPlayer
		if _explorer != null:
			_explorer.equip(instance, _character_animation)
		else:
			_play_character_anim("idle")
	print("[Player] character model char-student-01 anim=%s" % str(_character_animation != null))

func _play_character_anim(anim: String) -> void:
	if _character_animation == null or _character_anim == anim:
		return
	if not _character_animation.has_animation(anim):
		var names := _character_animation.get_animation_list()
		if names.is_empty():
			return
		anim = str(names[0])
	_character_animation.play(anim)
	_character_anim = anim

func _update_character_anim(speed: float, running: bool) -> void:
	if _character_animation == null:
		return
	if speed < 0.25:
		_play_character_anim("idle")
	elif running:
		_play_character_anim("run")
	else:
		_play_character_anim("walk")

func hop() -> void:
	if WorldAdapter.is_shell() and input_enabled:
		_jump_buffer = .13

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_SPACE:
		hop()

func _physics_process(delta: float) -> void:
	if not is_on_floor():
		velocity.y -= gravity * delta
	else:
		velocity.y = -0.1

	if not input_enabled:
		velocity.x = move_toward(velocity.x, 0.0, acceleration * 4.0 * delta)
		velocity.z = move_toward(velocity.z, 0.0, acceleration * 4.0 * delta)
		move_and_slide()
		if _explorer != null:
			_explorer.advance(delta, 0., false)
		return

	if WorldAdapter.is_shell():
		_grace = .095 if is_on_floor() else maxf(0.,_grace-delta)
		if _jump_buffer > 0. and _grace > 0.:
			velocity.y = 6.35
			_grace = 0.
			_jump_buffer = 0.
		_jump_buffer = maxf(0.,_jump_buffer-delta)
	var input_vector := stick
	var running := force_run or Input.is_action_pressed("run") or Input.is_key_pressed(KEY_SHIFT) or stick.length() > .92
	if Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP):
		input_vector.y -= 1.0
	if Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN):
		input_vector.y += 1.0
	if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT):
		input_vector.x -= 1.0
	if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT):
		input_vector.x += 1.0
	if input_vector.length() > 1.0:
		input_vector = input_vector.normalized()

	var camera := get_viewport().get_camera_3d()
	var forward := Vector3(0, 0, -1)
	var right := Vector3(1, 0, 0)
	if camera != null:
		forward = -camera.global_transform.basis.z
		forward.y = 0.0
		forward = forward.normalized()
		right = camera.global_transform.basis.x
		right.y = 0.0
		right = right.normalized()

	var direction := right * input_vector.x - forward * input_vector.y
	if direction.length() > 0.01:
		direction = direction.normalized()
		facing = direction
		_visual_root.rotation.y = lerp_angle(_visual_root.rotation.y,atan2(facing.x,facing.z),1.-exp(-23.*delta)) if WorldAdapter.is_shell() else atan2(facing.x,facing.z)
		var speed := (run_speed if running else walk_speed)*minf(1.,input_vector.length()*1.3)
		velocity.x = move_toward(velocity.x, direction.x * speed, acceleration * delta)
		velocity.z = move_toward(velocity.z, direction.z * speed, acceleration * delta)
		_step_phase += delta * (speed * 1.3)
		if _body_mesh != null and _body_mesh.visible:
			_body_mesh.position.y = 0.62 + sin(_step_phase) * 0.025
	else:
		velocity.x = move_toward(velocity.x, 0.0, acceleration * 2.0 * delta)
		velocity.z = move_toward(velocity.z, 0.0, acceleration * 2.0 * delta)
		if _body_mesh != null and _body_mesh.visible:
			_body_mesh.position.y = 0.62
	if _explorer == null:
		_update_character_anim(Vector2(velocity.x, velocity.z).length(), running)

	move_and_slide()
	if _explorer != null:
		var movement := get_real_velocity()
		var pace := Vector2(movement.x, movement.z).length() / maxf(.01, run_speed if running else walk_speed)
		_explorer.advance(delta, pace, running)

func set_input_enabled(value: bool) -> void:
	input_enabled = value
	if not value:
		stick = Vector2.ZERO
		_jump_buffer = 0.
		if _explorer == null:
			_update_character_anim(0., false)
		velocity.x = 0.0
		velocity.z = 0.0

func teleport(position_value: Vector3) -> void:
	# 固定世界有不同高度的岛屿/洞穴；保留目标 y，而不是一律贴到 y=0。
	global_position = Vector3(position_value.x, position_value.y + 0.08, position_value.z)
	velocity = Vector3.ZERO
	stick = Vector2.ZERO
	_grace = 0.
	_jump_buffer = 0.
	if _explorer != null:
		_explorer.reset()
	if WorldAdapter.is_shell():
		GameState.player_outdoor_position = global_position
		var cam := get_viewport().get_camera_3d()
		if cam != null and cam.has_method("snap_to_target"):
			cam.snap_to_target()
		SaveClient.mark_dirty()

func get_facing() -> Vector3:
	return facing

func set_facing(value: Vector3) -> void:
	if value.length() > 0.01:
		facing = value.normalized()
		if _visual_root != null:
			_visual_root.rotation.y = atan2(facing.x, facing.z)
