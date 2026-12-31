extends "res://tools/world-shell-check.gd"
## Test against the actual mentors, terrain and camera blockers. No Web player
## or model service is needed. Use -- --out=... as for world-shell-check.gd.

func _run() -> void:
	await process_frame
	await process_frame
	_wa = root.get_node("WorldAdapter")
	_gs = root.get_node("GameState")
	_wa.select_world(WORLD_ID)
	_gs.reset_session()
	var saves := root.get_node("SaveClient")
	saves.world_id = WORLD_ID
	saves._save_id = "test-course-arrival"
	var world = load("res://scenes/Main.tscn").instantiate()
	root.add_child(world)
	current_scene = world
	for i in 15: await physics_frame
	var intro = load("res://scripts/camera/CourseArrival.gd")
	var ui = world.shell_ui
	if ui == null or intro == null:
		_check("Arrival scripts load", false)
		_finish()
		return
	_check("Unknown mentor leaves the walker alone",not ui.visit_mentor("npc.missing"))
	for mentor in ui.shell.npcAnchors:
		var name: String = mentor.anchorId
		var unlocked: bool = ui._is_unlocked(ui._facility(mentor.linkedFacilityId))
		_check(name + " respects the station lock",ui.visit_mentor(name) == unlocked)
		# Also check the route a returning explorer will take after unlocking it.
		if not unlocked: ui._visit_teacher(mentor)
		var cam: Camera3D = world.camera
		var landing := cam.global_transform
		var fov := cam.fov
		var actor: Node3D = world.player
		var facing: Vector3 = actor.get_facing()
		var view := Vector2(landing.basis.z.x,landing.basis.z.z)
		var angle := absf(rad_to_deg(view.angle_to(Vector2(-facing.x,-facing.z))))
		_check(name + " frames both characters",angle >= 15.,str(angle))
		var state := {"phase":"", "ready":false, "skip":false}
		var shot = intro.new()
		world.add_child(shot)
		shot.begin(cam,actor,world.hud,ui,state)
		_check(name + " has a clear path",state.phase == "paper",str(landing.origin))
		if state.phase != "paper": continue
		shot._process(.1)
		_check(name + " starts over the destination",cam.global_position.y - actor.position.y > 35. and not actor.input_enabled and not ui.visible and not world.hud.visible)
		state.ready = true
		var phases := [state.phase]
		var previous := cam.global_transform
		var continuous := true
		for i in 400:
			shot._process(1./60.)
			if state.phase != phases.back(): phases.append(state.phase)
			continuous = continuous and cam.global_transform.is_finite() \
				and previous.origin.distance_to(cam.global_position) < 1.6 \
				and previous.basis.z.angle_to(cam.global_basis.z) < deg_to_rad(4.)
			previous = cam.global_transform
			if state.phase == "done": break
		_check(name + " gets ink, colour and flight",phases == ["paper","paint","fly","done"],str(phases))
		_check(name + " lands without a cut",continuous and cam.global_transform.is_equal_approx(landing) and is_equal_approx(cam.fov,fov))
		_check(name + " returns control",actor.input_enabled and ui.visible and world.hud.visible and cam.is_processing())
		if state.phase != "done": break
		shot = intro.new()
		world.add_child(shot)
		shot.begin(cam,actor,world.hud,ui,state)
		for i in 43: shot._process(.1)
		state.skip = true
		shot._process(.1)
		_check(name + " skips to the same pose",state.phase == "done" and cam.global_transform.is_equal_approx(landing) and is_equal_approx(cam.fov,fov) and actor.input_enabled and ui.visible)
		var dialogue = world.hud.teaching_dialogue
		var heading: float = cam.get("heading")
		var distance: float = cam.get("distance")
		var pitch: float = cam.get("pitch")
		var pan: Vector2 = cam.get("conversation_pan")
		var direct := rad_to_deg(atan2(-facing.x,-facing.z))
		dialogue.open_encounter(name,"向导","从哪一站开始？",[])
		var shoulder := wrapf(float(cam.get("heading")) - direct,-180.,180.)
		# Check the final projection after collision avoidance. A fixed boom
		# length does not tell us whether the faces clear the response area.
		cam.call("_position_camera",0.)
		var person: Vector3 = _wa.vec3(_wa.get_npc(name).position)
		var student := cam.unproject_position(actor.global_position + Vector3.UP*1.5)
		var teacher := cam.unproject_position(person + Vector3.UP*1.5)
		var viewport := root.get_visible_rect()
		var safe := viewport.grow(-viewport.size.y*.065)
		var replies: Rect2 = dialogue._replies.get_global_rect()
		_check(name + " shows both faces clear of replies",safe.has_point(student) and safe.has_point(teacher)
			and absf(student.x - teacher.x) > viewport.size.y*.1 and not replies.has_point(teacher)
			and not replies.has_point(student),str([student,teacher,replies]))
		dialogue.close_panel()
		_check(name + " keeps the mentor on the planned shoulder",absf(shoulder) >= 25.9 and absf(shoulder) <= 35.1)
		_check(name + " restores the walking camera on close",is_equal_approx(cam.get("heading"),heading)
			and is_equal_approx(cam.get("distance"),distance) and is_equal_approx(cam.get("pitch"),pitch)
			and pan.is_equal_approx(cam.get("conversation_pan")))
		cam.call("_position_camera",0.)
		await physics_frame
	# A stalled browser animation must not strand the player in the sky.
	var waiting := {"phase":"", "ready":false, "skip":false}
	var stalled = intro.new()
	world.add_child(stalled)
	stalled.begin(world.camera,world.player,world.hud,ui,waiting)
	stalled._process(5.)
	_check("Missing cover signal releases all controls",waiting.phase == "done" and world.player.input_enabled and world.hud.visible and ui.visible)
	world.queue_free()
	await process_frame
	_finish()
