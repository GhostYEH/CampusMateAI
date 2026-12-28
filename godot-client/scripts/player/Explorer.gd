extends RefCounted
## River Academy player presentation. No physical or world state is owned here.
const PACK := "res://assets/garden/explorer_pack.glb"
const CLOTH := preload("res://shaders/garden_models.gdshader")
const FOOTING := preload("res://scripts/player/Footing.gdshader")
const LANDING_TIME := .085
const PROJECTION_DEPTH := 3.

var _player: CharacterBody3D
var _animator: AnimationPlayer
var _marker: MeshInstance3D
var _surface: ShaderMaterial
var _probe: PhysicsRayQueryParameters3D
var _airborne := false
var _landing := 0.
var _impact := 0.
var _stride := 1.
var _last_clip := ""

func _init(player: CharacterBody3D) -> void:
	_player = player
	_probe = PhysicsRayQueryParameters3D.new()
	_probe.collision_mask = player.collision_mask
	_probe.exclude = [player.get_rid()]
	_marker = MeshInstance3D.new()
	_marker.name = "Footing"
	_marker.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var plane := PlaneMesh.new()
	plane.size = Vector2(1.18,1.18)
	_marker.mesh = plane
	_surface = ShaderMaterial.new()
	_surface.shader = FOOTING
	_marker.material_override = _surface
	_marker.visible = false
	player.add_child(_marker)

func equip(model: Node, animator: AnimationPlayer) -> void:
	var skeleton := model.find_child("Skeleton3D",true,false) as Skeleton3D
	if skeleton and skeleton.find_bone("UpperChest") >= 0:
		var scene := ResourceLoader.load(PACK) as PackedScene
		if scene:
			var joint := BoneAttachment3D.new()
			joint.name = "FieldPackAnchor"
			skeleton.add_child(joint)
			joint.bone_name = &"UpperChest"
			var bag := scene.instantiate()
			var cloth := ShaderMaterial.new()
			cloth.shader = CLOTH
			for part in bag.find_children("*", "MeshInstance3D", true, false):
				part.material_override = cloth
			joint.add_child(bag)

	# Godot imports these GLB clips as one-shots. Duplicate only the three
	# cycles so editing loop modes never changes shared NPC resources.
	_animator = animator
	var cycles := AnimationLibrary.new()
	for clip in ["idle", "walk", "run"]:
		if not animator.has_animation(clip): continue
		var cycle := animator.get_animation(clip).duplicate() as Animation
		cycle.loop_mode = Animation.LOOP_LINEAR
		cycles.add_animation(clip,cycle)
	animator.add_animation_library(&"explorer",cycles)
	_play("explorer/idle",0.)

func _play(clip: String, blend: float) -> void:
	if clip == _last_clip or not _animator.has_animation(clip): return
	_last_clip = clip
	_animator.play(clip, blend)

func reset() -> void:
	_marker.visible = false
	_airborne = false
	_stride = 1.
	_landing = 0.
	_impact = 0.
	if _animator:
		_animator.speed_scale = 1.
		_play("explorer/idle",.08)

func advance(delta: float, pace: float, running: bool) -> void:
	var grounded := _player.is_on_floor()
	_impact = maxf(0., _impact - delta*4.8)
	_landing = maxf(0., _landing - delta)
	if grounded and _airborne:
		_landing = LANDING_TIME
		_impact = 1.
	_airborne = not grounded and (_airborne or absf(_player.velocity.y) > 2.)
	_project_marker()
	if not _animator: return
	if _airborne:
		_landing = 0.
		# Match the 0.5 s clip to a full-height jump. Longer falls hold its final pose.
		_animator.speed_scale = .92
		_play("jump", .105)
	elif _landing > 0.:
		# Play only the shallow knee bend, then blend back to the new gait.
		_animator.speed_scale = 1.72
		_play("crouch", .065)
	else:
		var clip := "idle"
		var rate := 1.
		if pace > .24:
			clip = "run" if running else "walk"
			rate = clampf(.64 + .83 * pace, .70, 1.5)
		_stride = lerpf(_stride,rate,1. - exp(-17.*delta))
		_animator.speed_scale = _stride
		_play("explorer/"+clip,.127)

func _project_marker() -> void:
	# Cast through the foot to the ground, even mid-jump. The marker
	# follows the landing surface, not the capsule's vertical movement.
	var foot := _player.global_position
	_probe.from = foot + Vector3.UP * .18
	_probe.to = foot + Vector3.DOWN * PROJECTION_DEPTH
	var hit := _player.get_world_3d().direct_space_state.intersect_ray(_probe)
	_marker.visible = not hit.is_empty() and hit.normal.y > .52
	if not _marker.visible: return
	var normal: Vector3 = hit.normal
	var point: Vector3 = hit.position
	_marker.global_transform = Transform3D(Basis(Quaternion(Vector3.UP,normal)), point+normal*.021)
	_surface.set_shader_parameter("clearance",clampf((foot.y-point.y)/PROJECTION_DEPTH,0.,1.))
	_surface.set_shader_parameter("impact",_impact)
