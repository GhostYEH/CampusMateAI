extends CanvasLayer
## One shot from the island skyline to the exact walking camera at the mentor.
## The screen shader draws the current view, including the real terrain and sky.
const PAPER := preload("res://shaders/course_arrival.gdshader")
const WASH_START := 1.65
const DOLLY_START := 2.8
const WASH_END := 3.55
const FINISH := 6.2

var _camera: Camera3D
var _actor: Node3D
var _hud: CanvasLayer
var _map: CanvasLayer
var _bridge: Variant
var _paper: ColorRect
var _ink: ShaderMaterial
var _landing: Transform3D
var _walk_fov: float
var _wide_fov: float
var _near_aim: Vector3
var _far_aim: Vector3
var _high: Vector3
var _middle: Vector3
var _lift: Vector3
var _clock := 0.0
var _waiting := 0.0
var _playing := false

func begin(camera: Camera3D, actor: Node3D, hud: CanvasLayer, map: CanvasLayer, bridge: Variant) -> void:
	_camera = camera
	_actor = actor
	_hud = hud
	_map = map
	_bridge = bridge
	_landing = camera.global_transform
	_walk_fov = camera.fov
	# On a narrow screen widen the view and follow the road more directly.
	var portrait := 1. - smoothstep(.46,1.08,get_viewport().get_visible_rect().size.aspect())
	_wide_fov = _walk_fov + 18. * portrait
	# Solve from the collision-corrected walk pose, never from a second spawn.
	if not _plan_path(portrait):
		queue_free()
		return
	_actor.set_input_enabled(false)
	_camera.set_process(false)
	_hud.hide()
	_map.hide()
	# Warm the approach under the notebook so newly visible details don't
	# have to compile shaders during the fastest part of the flight.
	if OS.has_feature("web"):
		_apply_pose(.19)
		await RenderingServer.frame_post_draw
		await get_tree().process_frame
	_apply_pose(1.)
	layer = 90
	_paper = ColorRect.new()
	_paper.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_ink = ShaderMaterial.new()
	_ink.shader = PAPER
	_paper.material = _ink
	add_child(_paper)
	_paper.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_playing = true
	_bridge.phase = "paper"

func _plan_path(portrait: float) -> bool:
	var feet := _actor.global_position
	var island := feet
	for data in WorldAdapter.spec.extensions.shell.islands:
		if data.islandId == GameState.current_scene_id:
			island = WorldAdapter.vec3(data.center)
			break
	var eye := _landing.origin
	var arm := _landing.basis.z
	var back := Vector3(arm.x,0.,arm.z).normalized()
	var approach: Vector3 = -_actor.get_facing()
	_near_aim = eye - arm * maxf(3.,eye.distance_to(feet + Vector3.UP))
	_far_aim = feet + (island - feet).limit_length(24.) + Vector3.UP * 3.
	# A short, rising arc near the walker avoids descending through the roof
	# behind them. Check the swept lens before committing to any camera move.
	var probe := PhysicsShapeQueryParameters3D.new()
	var shape := SphereShape3D.new()
	shape.radius = .21
	probe.shape = shape
	probe.exclude = [(_actor as CollisionObject3D).get_rid()]
	probe.collision_mask = 1 | 8
	for turn: float in [16., -16., 0., 30., -30.]:
		var orbit := approach.rotated(Vector3.UP,deg_to_rad(turn - 16. * portrait))
		_high = _far_aim + orbit * 74. + Vector3.UP * 58.
		_middle = eye + orbit * 24. + Vector3.UP * 48.
		for offset: Vector3 in [Vector3(0,15,7), Vector3(0,15,0), Vector3(0,15,-6),
				Vector3(0,8,-12), Vector3(14,8,-12), Vector3(-14,8,-12)]:
			_lift = eye + back * offset.z + _landing.basis.x * offset.x + Vector3.UP * offset.y
			if _clear_path(probe):
				return true
	return false

func _point(t: float) -> Vector3:
	return _landing.origin.bezier_interpolate(_lift,_middle,_high,t)

func _clear_path(probe: PhysicsShapeQueryParameters3D) -> bool:
	var space := _camera.get_world_3d().direct_space_state
	var previous := _landing.origin
	for i in range(1,17):
		var point := _point(i / 16.)
		probe.transform = Transform3D(Basis.IDENTITY,previous)
		probe.motion = point - previous
		var clearance := space.cast_motion(probe)
		if not clearance.is_empty() and clearance[0] < 1.:
			return false
		previous = point
	return true

func _apply_pose(t: float) -> void:
	_camera.global_position = _point(t)
	_camera.fov = lerpf(_walk_fov,_wide_fov,t)
	_camera.look_at(_near_aim.lerp(_far_aim, smoothstep(0.,1.,t)),Vector3.UP)

func _process(delta: float) -> void:
	if not _playing: return
	if _bridge.skip:
		_finish()
		return
	# The browser opens the paper only after it sees our first rendered frame.
	if not _bridge.ready:
		_waiting += delta
		if _waiting > 4.: _finish()
		return
	_clock += minf(delta,.15)
	if _clock >= FINISH:
		_finish()
		return
	if _clock >= DOLLY_START:
		var t := smoothstep(DOLLY_START,FINISH,_clock)
		_apply_pose(pow(1. - t,1.65))
	if _paper != null:
		if _clock >= WASH_END:
			_paper.queue_free()
			_paper = null
			_ink = null
			_bridge.phase = "fly"
		else:
			if _clock >= WASH_START and _bridge.phase != "paint":
				_bridge.phase = "paint"
			_ink.set_shader_parameter("draw_progress",clampf(_clock/WASH_START,0.,1.))
			_ink.set_shader_parameter("paint_progress",clampf((_clock-WASH_START)/(WASH_END-WASH_START),0.,1.))

func _finish() -> void:
	if not _playing: return
	_playing = false
	_camera.global_transform = _landing
	_camera.fov = _walk_fov
	_camera.set_process(true)
	_actor.set_input_enabled(true)
	for overlay in [_hud, _map]:
		overlay.show()
		if _clock >= FINISH:
			for item in overlay.get_children():
				if item is CanvasItem and item.visible:
					item.create_tween().tween_property(item,"modulate:a",item.modulate.a,.4).from(0.)
	_bridge.phase = "done"
	queue_free()
