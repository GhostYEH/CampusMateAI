extends SceneTree
## gameplay-drive.gd — headless 玩法闭环驱动器（真实代码路径，非 mock）。
## 复用 WorldAdapter / QuestRuntime / ActivityRegistry / SceneRouter：
##   1) select_world 加载真实 bundle；
##   2) 实例化真实 QuestRuntime，按活动 kind 调真实 validator；
##   3) 判定 ok 后写 GameState 活动态并 complete_activity 推进任务目标；
##   4) 逐 portal 走真实 SceneRouter.enter_interior / exit_interior 链路；
##   5) 输出 JSON 证据。
## 用法（项目根 仓库根目录）：
##   Godot_v4.7.2-stable_win64_console.exe --headless --path godot-client \
##       --script res://tools/gameplay-drive.gd -- --world=world.template.academy

var _world_id := ""
var _steps: Array = []
var _first_error := ""
var _evidence_path := ""

var _wa: Node
var _gs: Node
var _router: Node
var _registry: GDScript
var _runtime_script: GDScript

func _initialize() -> void:
	_parse_args()
	call_deferred("_boot")

func _parse_args() -> void:
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--world="):
			_world_id = arg.trim_prefix("--world=")
		elif arg.begins_with("--out="):
			_evidence_path = arg.trim_prefix("--out=")
	if _world_id == "":
		_world_id = "world.template.academy"

func _boot() -> void:
	await process_frame
	await process_frame
	_wa = root.get_node("/root/WorldAdapter")
	_gs = root.get_node("/root/GameState")
	_router = root.get_node("/root/SceneRouter")
	_registry = load("res://scripts/quest/ActivityRegistry.gd")
	_runtime_script = load("res://scripts/quest/QuestRuntime.gd")
	_run()

func _run() -> void:
	var load_ok := true
	_wa.select_world(_world_id)
	var actual_id: String = str(_wa.get_world_id())
	if actual_id == "":
		_first_error = "bundle 未加载：%s" % _world_id
		load_ok = false
	var spec: Dictionary = _wa.spec

	var runtime: Object = _runtime_script.new()

	# 两轮接取：前置任务完成后解锁后续任务。
	for _pass in range(2):
		for quest_value in _wa.get_quests():
			if typeof(quest_value) == TYPE_DICTIONARY:
				runtime.accept_quest(str(quest_value.get("questId", "")))

	var activities: Array = spec.get("activities", [])
	for act_value in activities:
		if typeof(act_value) != TYPE_DICTIONARY:
			continue
		_drive_activity(act_value, runtime)

	# 前置任务完成解锁后续任务后，把已完成活动回灌，确保新激活任务目标落账。
	for _sync in range(2):
		for quest_value in _wa.get_quests():
			if typeof(quest_value) == TYPE_DICTIONARY:
				runtime.accept_quest(str(quest_value.get("questId", "")))
		for step in _steps:
			if str(step.status) == "PASS":
				runtime.complete_activity(str(step.activityId))

	var portal_details: Array = []
	var portals: Array = spec.get("portals", [])
	for portal_value in portals:
		if typeof(portal_value) != TYPE_DICTIONARY:
			continue
		portal_details.append(await _drive_portal(portal_value))

	var total := activities.size()
	var completed := 0
	var skipped := 0
	var failed := 0
	var degraded := 0
	for step in _steps:
		match str(step.status):
			"PASS":
				completed += 1
			"SKIPPED":
				skipped += 1
			"FAIL":
				failed += 1
		if bool(step.degraded):
			degraded += 1

	var quests_total: int = _wa.get_quests().size()
	var quests_done := 0
	for quest_value in _wa.get_quests():
		if typeof(quest_value) == TYPE_DICTIONARY and runtime.is_completed(str(quest_value.get("questId", ""))):
			quests_done += 1

	var interiors_ok := 0
	var interiors_fail := 0
	var outdoor_roundtrips := 0
	for detail in portal_details:
		if str(detail.targetKind) == "outdoor":
			if bool(detail.entered) and bool(detail.returned):
				outdoor_roundtrips += 1
			continue
		if bool(detail.entered) and bool(detail.returned):
			interiors_ok += 1
		else:
			interiors_fail += 1

	var verdict := "PASS"
	if failed > 0 or not load_ok:
		verdict = "FAIL"
	elif skipped > 0 or degraded > 0 or completed < total or quests_done < quests_total:
		verdict = "PARTIAL"

	var result := {
		"worldId": actual_id,
		"requestedWorldId": _world_id,
		"bundlePath": _wa.get_selected_bundle_path(),
		"mode": _wa.get_runtime_mode(),
		"activitiesTotal": total,
		"activitiesCompleted": completed,
		"activitiesSkipped": skipped,
		"activitiesFailed": failed,
		"questsTotal": quests_total,
		"questsCompleted": quests_done,
		"interiorTransitions": {
			"attempted": portals.size(),
			"succeeded": interiors_ok,
			"failed": interiors_fail,
			"outdoorRoundTrips": outdoor_roundtrips,
			"details": portal_details,
		},
		"steps": _steps,
		"skippedValidators": _collect_skipped_validators(),
		"firstError": _first_error,
		"verdict": verdict,
	}

	_write_evidence(result)
	print("DRIVER_RESULT " + JSON.stringify(result, "  "))
	quit()

func _drive_activity(act: Dictionary, runtime: Object) -> void:
	var aid := str(act.get("activityId", ""))
	var validator: String = str(_registry.resolve_validator(act))
	var step := {
		"activityId": aid,
		"title": str(act.get("title", "")),
		"validator": validator,
		"status": "FAIL",
		"degraded": false,
		"feedback": "",
		"evidence": {},
	}
	_steps.append(step)

	if not _registry.is_known(validator):
		step.status = "SKIPPED"
		step.degraded = true
		step.feedback = "未注册 validator「%s」，按兼容层跳过，不计完成。" % validator
		if _first_error == "":
			_first_error = step.feedback
		return

	var payload := _build_payload(act, validator)
	# 同步真实会话 flags（交谈 / 看图 / 进建筑 / 扩展标记）。
	if payload.has("flags") and typeof(payload["flags"]) == TYPE_DICTIONARY:
		for flag_key in payload["flags"]:
			_gs.set_flag(str(flag_key), bool(payload["flags"][flag_key]))

	var result: Dictionary = _registry.validate(act, payload)
	step.feedback = str(result.get("feedback", ""))
	step.evidence = result.get("evidence", {})
	step.degraded = bool(result.get("degraded", false))

	if not bool(result.get("ok", false)):
		if _first_error == "":
			_first_error = "%s: %s" % [aid, step.feedback]
		return

	step.status = "PASS"
	runtime.complete_activity(aid)
	_gs.complete_activity_state(aid, result.get("evidence", {}))

func _build_payload(act: Dictionary, validator: String) -> Dictionary:
	var interaction: Dictionary = act.get("interaction", {})
	var params: Dictionary = interaction.get("params", {})
	match validator:
		"dialogue.flags":
			var flags := {"flag.talked": true}
			for flag_name in params.get("requiredFlags", []):
				flags[str(flag_name)] = true
			return {"flags": flags}
		"template.orientation":
			return {"flags": {
				_registry.FLAG_TALKED: true,
				_registry.FLAG_MAP_INSPECTED: true,
				_registry.FLAG_BUILDING_ENTERED: true,
			}}
		"template.extension-marker":
			return {"flags": {_registry.FLAG_EXTENSION_MARKER: true}}
		"template.slot-probe":
			var probe: Dictionary = _registry.resolve_slot_probe(act)
			var answer := int(probe.get("answer", 0))
			return {"choiceIndex": answer}
		"sort":
			return {"assignments": params.get("answer", {})}
		"numeric-input":
			return {"value": params.get("target", 0)}
		"choice":
			var options: Array = params.get("options", [])
			for option in options:
				if typeof(option) == TYPE_DICTIONARY and bool(option.get("correct", false)):
					return {"choiceId": str(option.get("id", ""))}
			if options.size() > 0 and typeof(options[0]) == TYPE_DICTIONARY:
				return {"choiceId": str(options[0].get("id", ""))}
			return {}
	return {}

func _drive_portal(portal: Dictionary) -> Dictionary:
	var portal_id := str(portal.get("portalId", ""))
	var to: Dictionary = portal.get("to", {})
	var from: Dictionary = portal.get("from", {})
	var interior_id := str(to.get("scene", ""))
	var spawn: Dictionary = {
		"scene": interior_id,
		"spawn": to.get("spawn", ""),
		"position": to.get("position", []),
	}
	var return_pos: Vector3 = _wa.vec3(from.get("position", [0, 0, 0]), Vector3.ZERO)

	var target_kind := "interior" if interior_id.begins_with("interior.") else "outdoor"
	var detail := {
		"portalId": portal_id,
		"interiorId": interior_id,
		"targetKind": target_kind,
		"entered": false,
		"returned": false,
		"feedback": "",
	}
	if interior_id == "":
		detail.feedback = "portal 缺少 to.scene"
		if _first_error == "":
			_first_error = detail.feedback
		return detail

	_router.enter_interior(portal_id, interior_id, return_pos, spawn)
	await create_timer(0.5).timeout
	detail.entered = _gs.current_interior_id == interior_id and not _router.transitioning
	if not detail.entered:
		detail.feedback = "进入室内后 current_interior_id=%s" % _gs.current_interior_id
		if _first_error == "":
			_first_error = detail.feedback
		return detail

	_router.exit_interior()
	await create_timer(0.5).timeout
	detail.returned = _gs.current_interior_id == "" and not _router.transitioning
	if not detail.returned:
		detail.feedback = "退出室内后 current_interior_id=%s" % _gs.current_interior_id
		if _first_error == "":
			_first_error = detail.feedback
	return detail

func _collect_skipped_validators() -> Array:
	var out: Array = []
	for step in _steps:
		if str(step.status) == "SKIPPED" and not out.has(str(step.validator)):
			out.append(str(step.validator))
	return out

func _write_evidence(result: Dictionary) -> void:
	var path := _evidence_path
	if path == "":
		var suffix := _world_id.trim_prefix("world.template.")
		if suffix == "":
			suffix = _world_id
		path = ProjectSettings.globalize_path("res://../integration/evidence/") + "gameplay-" + suffix + ".json"
	var file := FileAccess.open(path, FileAccess.WRITE)
	if file == null:
		push_error("[gameplay-drive] 无法写入证据文件: %s" % path)
		return
	file.store_string(JSON.stringify(result, "  "))
	file.close()
	print("[gameplay-drive] evidence -> %s" % path)
