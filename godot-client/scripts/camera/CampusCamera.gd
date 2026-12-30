extends "res://scripts/camera/IsometricCamera.gd"
## The shell has a perspective walking camera, plus the existing orthographic atlas.
const MAX_ORBIT := 35.
const NEAR_CLEARANCE := .21 # Covers the corners of the near plane, even on wide phones.
const CLOSE_ORBIT := 2.65
var heading := -36.0
var pitch := 22.0
var distance := 14.0
var reach := 14.0
var _view_heading := 0.
var _view_pitch := 0.
# Aim across the student's shoulder without moving the collision-tested boom.
var conversation_pan := Vector2.ZERO
var _pan := Vector2.ZERO
var _floor_y := 0.
var _recovery_delay := 0.
var _probe := PhysicsShapeQueryParameters3D.new()
# Pull back for tall silhouettes only on an explicit map jump. Movement blends
# back to the player's chosen zoom without overwriting that zoom or pitch.
var _arrival_extra := 0.
var _arrival_position := Vector3.ZERO
var _arrival_heading := 0.
var _focus := Vector3.ZERO
var _atlas: Environment
var _bench: Node3D
var _bench_pose := Transform3D.IDENTITY
var _bench_blend := 0.0

func setup(player: Node3D, atlas_size: float = 27.0) -> void:
	target = player
	base_size = atlas_size
	size = atlas_size
	fov = 52.0
	var lens := SphereShape3D.new()
	lens.radius = NEAR_CLEARANCE
	_probe.shape = lens
	_probe.collision_mask = 1 | 8 # Solid scenery and camera-only blockers.
	_probe.exclude = [(player as CollisionObject3D).get_rid()]
	_atlas = get_world_3d().environment.duplicate()
	_atlas.background_mode = Environment.BG_COLOR
	_atlas.background_color = Color("#96c9d9")
	_atlas.sky = null
	_atlas.fog_enabled = false
	snap_to_target()

func _unhandled_input(event: InputEvent) -> void:
	if overview_enabled or not target.get("input_enabled"):
		return
	if event is InputEventMouseButton and event.pressed:
		if event.button_index == MOUSE_BUTTON_WHEEL_UP:
			_zoom(-1.5)
		elif event.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			_zoom(1.5)
	if event is InputEventMouseMotion and (event.button_mask & (MOUSE_BUTTON_MASK_RIGHT | MOUSE_BUTTON_MASK_LEFT)) != 0:
		heading = wrapf(heading - event.relative.x * 0.235, -180., 180.)
		pitch = clampf(pitch + event.relative.y * 0.18, 10.0, 62.0)

func _zoom(step: float) -> void:
	# Apply only the wheel delta to the walking zoom. Counting the temporary
	# arrival pullback here would suddenly tilt the view down by up to 25°.
	var shown := _orbit_distance()
	var requested := clampf(shown + step,5.,MAX_ORBIT)
	if is_equal_approx(shown,requested):
		return
	distance = clampf(distance + (requested-shown),5.,31.)
	if _arrival_extra > 0.:
		_arrival_extra = maxf(0.,requested-distance)
		_arrival_position = target.global_position
		_arrival_heading = heading

func set_overview(enabled: bool, center: Vector3, overview_size: float = 78.0) -> void:
	projection = PROJECTION_ORTHOGONAL if enabled else PROJECTION_PERSPECTIVE
	environment = _atlas if enabled else null
	super.set_overview(enabled, center, overview_size)
	if enabled:
		_reset_garden()
	# 传送后按到达岛重新取景，否则会把上一个岛的机位带过来。
	if not enabled and target != null:
		snap_to_target()

func snap_to_target() -> void:
	if target == null:
		return
	_arrival_extra = 0.
	projection = PROJECTION_PERSPECTIVE
	far = 230.0
	_focus = target.global_position + Vector3.UP*1.0
	# Face the first landmark on arrival, including world-map jumps.
	var shell: Dictionary = WorldAdapter.spec.extensions.shell
	for island in shell.islands:
		if _focus.distance_to(WorldAdapter.vec3(island.arrival)) < 4.5:
			var center := WorldAdapter.vec3(island.center)
			heading = rad_to_deg(atan2(_focus.x-center.x, _focus.z-center.z))
			match island.islandId:
				"island.central": heading = -36.0
				"island.science": heading = -48.0
				# 自然岛到达点面向湖面与观察台，避免面向中央岛的空景。
				"island.nature": heading = 123.7
				# 工坊到达点面向装配车间，形成进岛第一视线。
				"island.workshop": heading = -138.0
				"island.volcano": heading = 70.0
				"island.snow": heading = 19.0
				"island.history": heading = -124.0
				# The rest island's arrival coincides with its centre. Look
				# along the clear bridge approach instead of into the trees.
				"island.rest": heading = -90.0
			print("[Camera] snap %s heading=%.1f focus=%s" % [str(island.islandId), heading, str(_focus)])
			break
	for anchor in shell.npcAnchors:
		if anchor.anchorId == "npc.anchor.chemistry.mentor" and _focus.distance_to(WorldAdapter.vec3(anchor.position)) < 5.0:
			heading = -48.0
	look_forward(heading)

func look_forward(angle: float) -> void:
	heading = angle
	if overview_enabled:
		set_overview(false,Vector3.ZERO)
		return
	_floor_y = target.global_position.y
	_focus = target.global_position + Vector3.UP
	target.call("set_facing",Vector3(-sin(deg_to_rad(angle)),0,-cos(deg_to_rad(angle))))
	_position_camera(0.0)

func face(point: Vector3, kind := "") -> void:
	var to := target.global_position - point
	var direct := rad_to_deg(atan2(to.x,to.z))
	var frame_distance := 0.
	# Leave room for the arrival banner above the finials and tree canopy.
	# Only the facility entrance uses these distances, never the island spawn.
	match kind:
		"lab": frame_distance = MAX_ORBIT
		"knowledge-tree": frame_distance = 33.
		"world-gate": frame_distance = 25.
		"lookout","airship": frame_distance = 24.5
		"observatory","workshop": frame_distance = 21.
		"library": frame_distance = 19.
		"mine","archive": frame_distance = 17.
		"museum": frame_distance = 16.
	_arrival_extra = maxf(0.,frame_distance-distance)
	_arrival_position = target.global_position
	_arrival_heading = direct
	# The boom may hit the side of a post or a low tree on arrival. Preserve
	# the landmark in frame by trying the smallest useful turn first.
	var best := direct
	var space := 0.
	# A slight angle keeps the student from standing in front of the mentor.
	var turns := [0., 12., -12., 23., -23., 32., -32.]
	if kind == "mentor": turns = [26., -26., 34., -34., 16., -16., 0.]
	for offset in turns:
		look_forward(direct + offset)
		if reach > space:
			space = reach
			best = heading
		if reach >= minf(maxf(8., _orbit_distance()*.91),_orbit_distance()-.01):
			return
	look_forward(best)

func _process(delta: float) -> void:
	if overview_enabled:
		# The atlas has no sky or fog. Keep its background in step with the
		# horizon and allow a little more light for reading the islands at night.
		var outdoor := get_world_3d().environment
		if outdoor != null and _atlas != null:
			_atlas.background_color = outdoor.fog_light_color.darkened(.13)
			_atlas.ambient_light_color = outdoor.ambient_light_color
			_atlas.ambient_light_energy = maxf(.46, outdoor.ambient_light_energy)
		return
	if not is_instance_valid(target):
		return
	if _focus.distance_to(target.global_position) > 8.0:
		snap_to_target()
	if target.get("input_enabled"):
		heading += (float(Input.is_key_pressed(KEY_Q))-float(Input.is_key_pressed(KEY_R))) * delta * 90.0
	# A hop should move the avatar within the frame. Keep most of its short
	# arc out of the camera, but follow real ledges, drops and uphill walks.
	var goal := target.global_position + Vector3.UP
	if (target as CharacterBody3D).is_on_floor():
		_floor_y = target.global_position.y
	else:
		goal.y -= clampf(target.global_position.y - _floor_y, 0., .85) * .8
	var height := lerpf(_focus.y,goal.y,1.-exp(-7.*delta))
	_focus = _focus.lerp(goal,1.-exp(-11.*delta))
	_focus.y = height
	_position_camera(delta)
	if is_instance_valid(_bench) or _bench_blend > 0.:
		# Compute the walking view as usual so closing the lesson recovers the
		# exact orbit, pitch and player zoom, even if the panel is closed early.
		var active := is_instance_valid(_bench) and target.global_position.distance_to(_bench.global_position) < 12.
		_bench_blend = move_toward(_bench_blend,1. if active else 0.,delta*3.1)
		global_transform = global_transform.interpolate_with(_bench_pose,smoothstep(0.,1.,_bench_blend))

func frame_bench(bench: Node3D, clear_width: float) -> void:
	_bench = null
	var view := get_viewport().get_visible_rect().size
	if bench == null or clear_width < 360. or overview_enabled or view.y <= 0.:
		return
	_bench = bench
	# Fit a 6.45 m desk in the left part of the same viewport. Keep the lens
	# parallel to the beam so its cm graduations can be compared directly.
	var height := maxf(7.4, 8.82 * view.y / clear_width)
	var depth := height / (2. * tan(deg_to_rad(fov * .5)))
	var shift := (view.x - clear_width) * .5 * height / view.y
	var lens := Basis(Vector3.RIGHT, deg_to_rad(-17.))
	_bench_pose = bench.global_transform.orthonormalized() * Transform3D(lens, Vector3(shift,1.94,0) + lens.z * depth)

func _orbit_distance() -> float:
	if _arrival_extra <= 0.: return distance
	var walk := target.global_position.distance_to(_arrival_position)
	var turn := absf(wrapf(heading-_arrival_heading,-180.,180.))
	var amount := (1.-smoothstep(.5,7.,walk))*(1.-smoothstep(8.,66.,turn))
	if amount <= 0.:
		_arrival_extra = 0.
	return distance+_arrival_extra*amount

func _position_camera(delta: float) -> void:
	var snap := delta <= 0.
	var turn := 1. if snap else 1.-exp(-30.*delta)
	_view_heading = lerp_angle(_view_heading,deg_to_rad(heading),turn)
	var trail := Vector2(_focus.x,_focus.z).distance_to(Vector2(-111.6,100.8))
	var landing_tilt := 7.*(1.-smoothstep(1.,9.,trail))
	var tilt := deg_to_rad(minf(73.,pitch + landing_tilt + maxf(0.,distance-14.)*1.2))
	_view_pitch = lerpf(_view_pitch,tilt,turn)
	var direction := Vector3(sin(_view_heading)*cos(_view_pitch),sin(_view_pitch),cos(_view_heading)*cos(_view_pitch))
	var orbit := _orbit_distance()
	if not snap and orbit < reach:
		orbit = lerpf(reach,orbit,1.-exp(-11.*delta))
	# Cast from the real body, not the lagged follow point. While rounding a
	# corner the latter can still be on the wrong side of the wall.
	var anchor := target.global_position + Vector3.UP
	_probe.transform = Transform3D(Basis.IDENTITY,anchor)
	var arm := _focus + direction*orbit - anchor
	var limit := orbit*_clearance(arm)
	if snap:
		reach = limit
		_recovery_delay = 0.
	elif limit < reach:
		reach = limit
		if limit < orbit:
			_recovery_delay = .1
	else:
		# Stay in front of successive columns rather than popping out between them.
		_recovery_delay = maxf(0.,_recovery_delay-delta)
		if _recovery_delay <= 0.:
			reach = lerpf(reach,limit,1.-exp(-6.*delta))
	arm *= reach/orbit
	var elevation := _view_pitch
	if reach < CLOSE_ORBIT:
		# A forced minimum radius puts the lens through walls. Instead swing
		# up along the wall, checking the short fallback arc for low ceilings.
		var raised := arm + Vector3.UP*(CLOSE_ORBIT-reach)
		raised *= _clearance(raised)
		if raised.length_squared() > arm.length_squared():
			elevation = atan2(raised.y,Vector2(raised.x,raised.z).length())
			arm = raised
	global_position = anchor + arm
	_update_garden(target.global_position)
	_pan = _pan.lerp(conversation_pan,1. if snap else 1.-exp(-9.*delta))
	rotation = Vector3(-elevation+deg_to_rad(13.)*smoothstep(1.,8.5,reach)-_pan.y,_view_heading-_pan.x,0.)

func _update_garden(feet: Vector3) -> void:
	# One uniform for the entire garden. No nodes or physics queries per bush.
	RenderingServer.global_shader_parameter_set(&"garden_player", Vector4(feet.x,feet.y,feet.z,1.))
	# The narrow, solid signpost already clips the camera boom. The two wider
	# arrow panels are decorative, so only hide them while they cover the actor.
	for marker: Node3D in get_tree().get_nodes_in_group(&"garden_wayfinders"):
		if marker.global_position.distance_squared_to(feet) > 40.0 * 40.0:
			marker.visible = true
			continue
		var panel := AABB(Vector3(-1.49,1.15,-.21),Vector3(2.98,1.31,.42))
		if not marker.visible:
			panel = panel.grow(.09)
		var eye := marker.to_local(global_position)
		var head := marker.to_local(feet + Vector3.UP * 1.48)
		var chest := marker.to_local(feet + Vector3.UP * .95)
		marker.visible = panel.intersects_segment(eye, head) == null and panel.intersects_segment(eye, chest) == null

func _reset_garden() -> void:
	RenderingServer.global_shader_parameter_set(&"garden_player", Vector4.ZERO)
	for marker: Node3D in get_tree().get_nodes_in_group(&"garden_wayfinders"):
		marker.visible = true

func _exit_tree() -> void:
	_reset_garden()

func _clearance(motion: Vector3) -> float:
	_probe.motion = motion
	var fractions := get_world_3d().direct_space_state.cast_motion(_probe)
	return fractions[0] if not fractions.is_empty() else 1.
