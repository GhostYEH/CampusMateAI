extends "res://tools/world-shell-check.gd"
## Additional regression checks for interactive travel. This suite uses its own save name.
var world
var ui

func _run() -> void:
	await process_frame
	await process_frame
	_wa = root.get_node("/root/WorldAdapter")
	_gs = root.get_node("/root/GameState")
	_wa.select_world(WORLD_ID)
	_gs.reset_session()
	var saves := root.get_node("/root/SaveClient")
	saves.world_id = WORLD_ID
	saves._save_id = "test-voyage"
	world = load("res://scenes/Main.tscn").instantiate()
	root.add_child(world)
	current_scene = world
	await _settle(25)
	ui = world.shell_ui
	if ui == null or ui.journal == null:
		_check("World and journal initialized",false)
		_finish()
		return
	var journal = ui.journal
	ui.open_book()
	_check("Book captures input",journal.is_open() and not world.player.input_enabled)
	journal._choose(10)
	_check("Cave route starts with a bridge",ui.first_crossing("island.central",ui.guidance().island).dest=="island.volcano")
	ui.clear_target()
	for district in ui.shell.islands:
		var dest: String = district.islandId
		if dest != "island.central":
			_check("Route to "+dest,not ui.first_crossing("island.central",dest).is_empty())
	for i in journal.locations.size():
		var pos: Vector3 = journal.locations[i]
		world.player.teleport(pos)
		await _settle(31)
		_check("Collectible grounded "+str(journal.STOPS[i][0]),world.player.is_on_floor() and world.player.global_position.distance_to(pos)<1.2 and journal._owned(i),str(world.player.global_position)+" expected "+str(pos))
	_check("All journal rewards",_gs.has_item("河湾探险家") and journal._count==12)
	for index in [33,36]:
		ui._selected_facility_id = ui.shell.facilities[index-1].facilityId
		var old: Vector3 = world.player.position
		ui._on_travel_pressed()
		_check("Locked travel "+str(index),world.player.position.is_equal_approx(old))
	for f in ui.shell.facilities:
		if f.index in [33.,36.]: continue
		await _check_door(f)
	for index in [33,36]:
		await _check_door(ui.shell.facilities[index-1])
	_check("Orientation completed",_gs.get_quest(WORLD_QUEST_ID).status=="completed")
	_check("Unlock cave and airship",ui._is_unlocked(ui.shell.facilities[32]) and ui._is_unlocked(ui.shell.facilities[35]))
	await _walk_bridges()
	await _crafting()
	await _field_lab()
	await _observation_cards()
	await _teaching_loop()
	saves.request_save()
	var state: Dictionary = saves._read_local()
	_gs.reset_session()
	_gs.apply_snapshot(state)
	_check("Restore rewards and flags",_gs.has_item("河湾探险家") and _gs.has_flag("world.shell.stamp.central"))
	_check("Restore crafted light",_gs.has_item("item.shell.firefly") and _gs.has_flag("world.shell.firefly-resting"))
	_check("Restore completed lessons",_gs.lesson_progress.size() >= 2)
	_check("Restore lab records and badge",ui.FIELD_LAB.count_complete()==3 and _gs.inventory.count(ui.FIELD_LAB.BADGE)==1)
	_check("Restore observation records",ui.CARDS.count_complete()==17 and _gs.inventory.count(ui.CARDS.BADGE)==1)
	await _settle(8)
	world.queue_free()
	await process_frame
	await process_frame
	_finish()

const WORLD_QUEST_ID := "quest.shell.orientation"
func _settle(frames: int) -> void:
	for frame in frames:
		await physics_frame
	await process_frame

func _check_door(f: Dictionary) -> void:
	ui._selected_facility_id = f.facilityId
	ui._on_travel_pressed()
	await _settle(38)
	var here: Vector3 = world.player.position
	var ok: bool = world.player.is_on_floor() and world.interaction_manager.get_current_interaction_id() == f.interaction.interactableId
	_check("Camera clearance "+str(f.facilityId),world.camera.reach>=4.2,str(world.camera.reach)+" m")
	_check("Reach "+str(f.facilityId),ok,str(here)+" nearest="+world.interaction_manager.get_current_interaction_id())
	if ok and (str(f.activityId).begins_with("act.shell.orient") or f.index==34):
		world.interaction_manager.activate_current()
		if ui.is_modal_open(): ui.close_map()
		await _settle(12)

func _observation_cards() -> void:
	var count := 0
	for site in ui.CARDS.PAGES:
		var row: Array = ui.CARDS.PAGES[site]
		var answer := int(row[4])
		var facility: Dictionary = ui._site(site)
		ui._selected_facility_id = facility.facilityId
		ui._on_travel_pressed()
		await _settle(30)
		world.interaction_manager.activate_current()
		await _settle(3)
		var options: Array = ui._info_body.get_children().filter(func(c): return c is Button)
		_check("Observation at "+str(site),ui.is_modal_open() and options.size()==3 and answer in [0,1,2] and ui.CARDS.next_stop(0)==site)
		if options.size()!=3:
			ui.close_map()
			continue
		options[(answer+1)%3].pressed.emit()
		_check("Repeat after incorrect observation "+str(site),ui.CARDS.count_complete()==count and not _gs.has_flag(ui.CARDS.flag(site)))
		options = ui._info_body.get_children().filter(func(c): return c is Button)
		options[answer].pressed.emit()
		await _settle(3)
		count += 1
		_check("Record observation "+str(site),ui.CARDS.count_complete()==count and _gs.has_flag(ui.CARDS.flag(site)))
		ui.close_map()
	_check("All observations grant one badge",ui.CARDS.next_stop(0)==0 and ui.CARDS.respond(2,1) and _gs.inventory.count(ui.CARDS.BADGE)==1)

func _field_lab() -> void:
	await _check_door(ui._site(10))
	world.interaction_manager.activate_current()
	await _settle(4)
	_check("Pendulum takes input",ui.is_modal_open() and is_instance_valid(ui._lab) and not world.player.input_enabled)
	if not is_instance_valid(ui._lab): return
	var pendulum = ui._lab.puzzle
	pendulum._release()
	await _settle(130)
	_check("Wrong length does not pass",pendulum._round==0 and ui.FIELD_LAB.count_complete()==0)
	for step in 4: pendulum._adjust(1)
	pendulum._release()
	await _settle(130)
	_check("Clock requires a second calibration",pendulum._round==1 and not ui._lab._finished)
	for step in 3: pendulum._adjust(-1)
	pendulum._release()
	await _settle(111)
	_check("Calibrated twice",ui._lab._finished and ui.FIELD_LAB.count_complete()==1)
	ui._lab._advance()
	await _settle(32)
	_check("Next stop is the robot track",not ui.is_modal_open() and world.interaction_manager.get_current_interaction_id()==ui._site(15).interaction.interactableId)
	world.interaction_manager.activate_current()
	await _settle(4)
	if not is_instance_valid(ui._lab):
		_check("Robot challenge opened",false)
		return
	var robot = ui._lab.puzzle
	robot._append(Vector2i.LEFT)
	robot._toggle()
	await _settle(28)
	_check("Invalid command is reversible",robot._error_index==0 and not robot._finished)
	robot._undo()
	robot._append(Vector2i.RIGHT)
	robot._toggle()
	ui.close_map()
	await _settle(28)
	_check("Cancel running program",world.player.input_enabled and ui.FIELD_LAB.count_complete()==1 and not ui.is_modal_open())
	world.interaction_manager.activate_current()
	await _settle(4)
	robot = ui._lab.puzzle
	for code in "RRUURRURU":
		robot._append(Vector2i.RIGHT if code=="R" else Vector2i.UP)
	robot._toggle()
	await _settle(182)
	_check("Robot collects the battery and finishes",robot._charged and robot._finished and ui.FIELD_LAB.count_complete()==2)
	ui._lab._advance()
	await _settle(32)
	_check("Next stop is the waterwheel",not ui.is_modal_open() and world.interaction_manager.get_current_interaction_id()==ui._site(16).interaction.interactableId)
	world.interaction_manager.activate_current()
	await _settle(4)
	if not is_instance_valid(ui._lab):
		_check("Water experiment opened",false)
		return
	var water = ui._lab.puzzle
	water._press(1)
	await _settle(23)
	water._press(6)
	_check("Hint adapts to partially filled tanks",water._hint>=0 and water._moves==1 and not water._done)
	water._press(7)
	_check("Reset restores both tanks",water._moves==0 and water._water==Vector2i.ZERO)
	for run in 2:
		if run:
			ui.close_map()
			await _settle(4)
			world.interaction_manager.activate_current()
			await _settle(4)
			water = ui._lab.puzzle
		for action in [0,4,3,4,0,4]:
			water._press(action)
			await _settle(23)
		_check("Measure 4 litres in 6 steps, attempt "+str(run+1),water._done and water._moves==6 and water._water==Vector2i(4,3))
		_check("One badge only, attempt "+str(run+1),ui.FIELD_LAB.count_complete()==3 and _gs.inventory.count(ui.FIELD_LAB.BADGE)==1)
	ui._lab._advance()
	await _settle(4)
	_check("Return to exploration",not ui.is_modal_open() and world.player.input_enabled)

func _teaching_loop() -> void:
	var director := get_first_node_in_group("teaching_director")
	for lesson in director.lessons():
		var key: String = lesson.lesson_id
		var anchor: Dictionary
		for point in ui.shell.npcAnchors:
			if point.anchorId == lesson.npc_id: anchor = point
		if anchor.is_empty():
			_check("Teacher assigned "+key,false)
			continue
		ui._visit_teacher(anchor)
		await _settle(20)
		world.interaction_manager.activate_current()
		await _settle(3)
		var active: bool = director.is_teaching() and director.active_lesson()==lesson and world.hud.modal_open()
		_check("Teacher from course menu "+key,active)
		if not active: continue
		var before: Vector3 = world.player.position
		var jump := InputEventKey.new()
		jump.keycode = KEY_F10
		jump.pressed = true
		world._unhandled_input(jump)
		_check("Modal forbids teleport "+key,before.is_equal_approx(world.player.position))
		for i in 128:
			if director.runtime().current_kind()=="knowledge_check": break
			director.advance()
			await process_frame
		var check := lesson.get_activity(director.runtime().current_step().activityId) as Dictionary
		for opt in check.interaction.params.options:
			if opt.correct:
				director.submit_check(opt.id)
				break
		director.advance()
		_check("Lesson application "+key,director.runtime().current_kind()=="application")
		world.hud.close_modal()
		ui._selected_facility_id = ui._quest_facility_id()
		ui._on_travel_pressed()
		await _settle(25)
		world.interaction_manager.activate_current()
		await _settle(3)
		var opened: bool = world.hud.activity_workspace.visible
		_check("Station opens "+key,opened,world.interaction_manager.get_current_interaction_id())
		if not opened:
			world.hud.close_modal()
			continue
		var test := lesson.get_activity(lesson.application_activity_id()) as Dictionary
		var result: Dictionary = director.submit_activity({"assignments":test.interaction.params.answer})
		_check("Activity "+key,result.get("ok",false))
		world.hud.close_modal()
		ui._visit_teacher(anchor)
		await _settle(20)
		world.interaction_manager.activate_current()
		await _settle(3)
		director.finish_lesson()
		_check("Summary completed "+key,_gs.get_lesson_progress(key).get("completed",false))
		world.hud.close_modal()


# Start on the approach and use the same movement and collision code as the touch stick.
func _walk_bridges() -> void:
	var avatar = world.player
	for bridge in ui.shell.bridges:
		for backwards in [false,true]:
			var pts: Array = bridge.points.duplicate()
			if backwards: pts.reverse()
			var start: Vector3 = _wa.vec3(pts.front())
			avatar.teleport(start+Vector3.UP*.4)
			await _settle(22)
			var reached := true
			var goal := start
			for corner in pts.slice(1):
				goal = _wa.vec3(corner)
				var time_left := int(60.0*(2.+goal.distance_to(avatar.position)/avatar.run_speed))
				while time_left>0:
					var diff: Vector3 = goal-avatar.position
					diff.y = 0.
					if diff.length() < .72: break
					# Resolve desired heading in current camera space to avoid instant yaw changes.
					var forward: Vector3 = -world.camera.global_transform.basis.z
					forward.y = 0.
					avatar.stick = Vector2(diff.dot(world.camera.global_transform.basis.x),-diff.dot(forward.normalized())).normalized()
					await physics_frame
					time_left -= 1
				if time_left <= 0:
					for n in avatar.get_slide_collision_count():
						var hit: KinematicCollision3D = avatar.get_slide_collision(n)
						print("Blocked ",bridge.bridgeId," ",hit.get_collider().get_path()," at ",hit.get_position()," normal ",hit.get_normal())
					reached = false
					break
			avatar.stick = Vector2.ZERO
			await _settle(20)
			_check("Cross "+bridge.bridgeId+(" reverse" if backwards else " forward"),reached and avatar.is_on_floor() and avatar.position.distance_to(goal)<2.7,str(avatar.position)+" goal "+str(goal))

func _crafting() -> void:
	await _check_door(ui._site(26))
	world.interaction_manager.activate_current()
	await _settle(3)
	_check("Lookout captures controls",is_instance_valid(ui._scope) and ui._scope.current and not world.player.input_enabled)
	if is_instance_valid(ui._scope):
		var original: float = ui._scope.rotation.y
		ui._turn_scope(1)
		await _settle(12)
		_check("Lookout changes view",absf(ui._scope.rotation.y-original)>.25)
	ui.close_map()
	await _settle(3)
	_check("Leave lookout",world.camera.current and world.player.input_enabled)
	await _check_door(ui._site(30))
	ui._assemble()
	_check("No crafting without supplies",not _gs.has_item(ui.FIREFLY))
	ui.close_map()
	for n in [19,31,33]:
		await _check_door(ui._site(n))
		world.interaction_manager.activate_current()
		await _settle(5)
		var count: int = _gs.inventory.size()
		world.interaction_manager.activate_current()
		_check("One resource per site "+str(n),_gs.inventory.size()==count and _gs.has_item("item.shell."+ui._site(n).facilityId.get_slice(".",2)))
		ui.close_map()
	ui._assemble()
	_check("No crafting away from bench",not _gs.has_item(ui.FIREFLY))
	ui.close_map()
	await _check_door(ui._site(30))
	world.interaction_manager.activate_current()
	await _settle(4)
	_check("Workbench ready",ui.is_modal_open() and ui._missing_part()==0)
	ui._assemble()
	await _settle(5)
	var life = world.get_node("RiverLife")
	_check("Companion equipped",_gs.has_item(ui.FIREFLY) and life._pet.visible and life._wings.size()==2 and life._pet.position.distance_to(world.player.position)<3.)
	ui._toggle_firefly()
	await _settle(3)
	_check("Companion stored",not life._pet.visible and _gs.has_flag("world.shell.firefly-resting"))
