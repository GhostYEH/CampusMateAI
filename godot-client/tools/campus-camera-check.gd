extends SceneTree
## Godot --headless --path godot-client --script res://tools/campus-camera-check.gd
## Exercise real collision queries without bringing up a lesson or a save slot.

class TestPlayer extends CharacterBody3D:
	var input_enabled := true
	func set_facing(_direction: Vector3) -> void:
		pass

var actor := TestPlayer.new()
var camera
var failures := 0

func _initialize() -> void:
	call_deferred("_run")

func _expect(ok: bool, label: String) -> void:
	if not ok:
		failures += 1
	print("[PASS] " if ok else "[FAIL] ",label)

func _box(at: Vector3, extent: Vector3, layer: int) -> StaticBody3D:
	var body := StaticBody3D.new()
	var collider := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = extent
	collider.shape = box
	body.add_child(collider)
	body.position = at
	body.collision_layer = layer
	root.add_child(body)
	return body

func _run() -> void:
	await process_frame
	root.get_node("WorldAdapter").select_world("world.shell.hewang")
	root.world_3d.environment = Environment.new()
	root.add_child(actor)
	camera = load("res://scripts/camera/CampusCamera.gd").new()
	root.add_child(camera)
	camera.set_process(false)
	camera.setup(actor)
	camera.look_forward(0.)
	_expect(is_equal_approx(camera.reach,14.) and camera.pitch == 22. and camera.fov == 52., "Default composition")
	var post := _box(Vector3(.19,3.,8.),Vector3(.14,10.,.2),8)
	await physics_frame
	var line := PhysicsRayQueryParameters3D.create(Vector3.UP,camera.global_position,9)
	_expect(root.world_3d.direct_space_state.intersect_ray(line).is_empty(),"Off-axis post misses a center ray")
	camera._process(1./60.)
	var short: float = camera.reach
	_expect(short > 8. and short < 8.6,"Camera-only obstacle protects near-plane corners")
	post.free()
	await physics_frame
	for i in 5:
		camera._process(1./60.)
	_expect(is_equal_approx(camera.reach,short),"No rebound in a brief gap")
	camera._process(.05)
	_expect(camera.reach > short and camera.reach < 12.,"Smooth recovery")

	var wall := _box(Vector3(0.,3.,.39),Vector3(10.,9.,.08),1)
	await physics_frame
	camera._process(1./60.)
	_expect(camera.position.z < .18 and camera.position.y > 2.6 and camera.is_position_in_frustum(Vector3.UP),"Back against wall keeps avatar visible")
	var roof := _box(Vector3(0.,2.5,0.),Vector3(6.,.1,6.),1)
	await physics_frame
	camera._process(1./60.)
	_expect(camera.position.z < .18 and camera.position.y < 2.27,"Lift stays below ceiling")
	wall.free()
	roof.free()
	await physics_frame
	camera.look_forward(0.)
	var base: float = camera.position.y
	var peak := 0.
	for i in range(1,61):
		var t := i/60.
		actor.position.y = maxf(0.,6.35*t-12.*t*t)
		camera._process(1./60.)
		peak = maxf(peak,camera.position.y-base)
	_expect(peak < .2 and absf(camera.position.y-base) < .02,"Damped jump and landing, camera rise %.3f m" % peak)

	var wheel := InputEventMouseButton.new()
	wheel.button_index = MOUSE_BUTTON_WHEEL_UP
	wheel.pressed = true
	# Highest visible vertices relative to the avatar standing at each entrance.
	for site in [["world-gate",3.1,Vector3(-5.2,15.13,-2.88)],["knowledge-tree",4.5,Vector3(0.,19.73,-4.5)],["lab",4.29,Vector3(.41,21.79,-7.4)]]:
		camera.face(Vector3.FORWARD*site[1],site[0])
		var top: float = camera.unproject_position(site[2]).y / root.get_visible_rect().size.y
		_expect(top > .09 and top < .21, "%s clears arrival banner, top %.3f" % [site[0],top])
	var arrival_pitch: float = camera.rotation.x
	camera._unhandled_input(wheel)
	camera._process(1./60.)
	_expect(camera.reach < 35. and camera.reach > 33.5 and is_equal_approx(camera.rotation.x,arrival_pitch),"Zoom at the dome without diving")
	camera.distance = 14.
	camera.snap_to_target()
	camera._unhandled_input(wheel)
	camera._process(1./60.)
	_expect(camera.reach < 14. and camera.reach > 12.5,"Wheel zoom eases inward")
	camera.look_forward(179.)
	camera.heading = -175.
	camera._process(1./60.)
	_expect(camera.position.z < -11.5 and camera.position.x < 0.,"Orbit crosses the yaw seam along the short arc")
	actor.input_enabled = false
	camera._unhandled_input(wheel)
	_expect(camera.distance == 12.5,"Modal locks zoom")
	camera.free()
	actor.free()
	quit(1 if failures else 0)
