class_name TeachingDirector
extends Node
## TeachingDirector — 教学玩法总编排（MainAgent 所有，跨模块唯一写入口）。
## 职责：课程包 → LessonRuntime → 课堂 UI；理解检查与场景活动的判定/证据/任务/知识点写入；
## 教学设备绑定、世界指引、NPC 阶段查询、存档进度恢复。
## 不包含任何具体课程文案：全部来自 data/lessons/*.json。

signal lesson_started(lesson)
signal step_changed(step_index: int, step: Dictionary)
signal check_result(result: Dictionary)
signal hint_granted(hint: Dictionary)
signal application_started(binding: Dictionary)
signal lesson_finished(lesson, summary: Dictionary)
signal activity_result(result: Dictionary)
signal activity_hint(hint: Dictionary)
signal world_changed()

const GROUP := "teaching_director"

var _hud: Node
var _lessons: Array = []
var _active: LessonSpec
var _runtime: LessonRuntime

var _open_activity: Dictionary = {}
var _open_context: Dictionary = {}
var _attempts := 0
var _hints_used := 0
var _opened_at := 0
var _last_result: Dictionary = {}

var _waypoint: Node3D
var _waypoint_key := ""


func _ready() -> void:
    add_to_group(GROUP)
    _lessons = LessonLibrary.for_world(WorldAdapter.get_world_id())
    _register_quests()
    var save_client := get_node_or_null("/root/SaveClient")
    if save_client != null:
        if not save_client.restore_completed.is_connected(_on_save_restored):
            save_client.restore_completed.connect(_on_save_restored)
        if bool(save_client.restore_finished):
            restore_progress()
    else:
        restore_progress()


func _on_save_restored() -> void:
    restore_progress()


func setup(hud: Node) -> void:
    _hud = hud


# —— 查询 ——

func lessons() -> Array:
    return _lessons.duplicate()


func active_lesson() -> LessonSpec:
    return _active


func runtime() -> LessonRuntime:
    return _runtime


func is_teaching() -> bool:
    return _active != null


func lesson_for_npc(npc_id: String) -> LessonSpec:
    var lesson := LessonLibrary.for_npc(WorldAdapter.get_world_id(), npc_id)
    if lesson != null or WorldAdapter.is_shell():
        return lesson
    # 数据缺口回退：AI 输出尚未带教学包时，用编译器从 NPC/任务/知识点槽确定性组装一节可上的课。
    return _compile_fallback(npc_id)


func _compile_fallback(npc_id: String) -> LessonSpec:
    if not ResourceLoader.exists("res://scripts/teaching/LessonCompiler.gd"):
        return null
    var script: GDScript = load("res://scripts/teaching/LessonCompiler.gd")
    if script == null:
        return null
    var compiled: Variant = script.call("for_npc", npc_id)
    if compiled is Dictionary and not (compiled as Dictionary).is_empty():
        return LessonSpec.from_data(compiled)
    if compiled is LessonSpec:
        return compiled
    return null


func npc_state(npc_id: String) -> Dictionary:
    var lesson := lesson_for_npc(npc_id)
    if lesson == null:
        return {}
    if _active != null and _active.lesson_id == lesson.lesson_id and _runtime != null:
        if _runtime.completed_flag:
            return {"mode": "review", "label": "E 回顾发现", "stage": "completed", "step": "复习"}
        if _runtime.application_done:
            return {"mode": "summary", "label": "E 分享发现", "stage": "summary", "step": "总结"}
        if _runtime.current_kind() == TeachingContract.STEP_APPLICATION:
            return {"mode": "waiting", "label": "E 再听听线索", "stage": "application", "step": "实践"}
        return {
            "mode": "continue",
            "label": "E 接着聊" if WorldAdapter.is_shell() else "E 接着聊 · " + TeachingContract.stage_label(_runtime.current_kind()),
            "stage": _runtime.current_kind(),
            "step": str(_runtime.current_step().get("title", ""))
        }
    var progress := GameState.get_lesson_progress(lesson.lesson_id)
    if not progress.is_empty() and not bool(progress.get("completed", false)):
        return {"mode": "resume", "label": "E 接着聊", "stage": str(progress.get("stage", "")), "step": ""}
    if bool(progress.get("completed", false)):
        return {"mode": "review", "label": "E 回顾发现", "stage": "completed", "step": "复习"}
    var invite := "E 与%s交谈" % str(WorldAdapter.get_npc(npc_id).get("name","导师")) if WorldAdapter.is_shell() else "E 开始上课 · " + lesson.title
    return {"mode": "start", "label": invite, "stage": "", "step": ""}


# —— 开课 / 推进 ——

func try_open_npc(npc_id: String) -> bool:
    var lesson := lesson_for_npc(npc_id)
    if lesson == null:
        return false
    if _active == null or _active.lesson_id != lesson.lesson_id:
        var progress := GameState.get_lesson_progress(lesson.lesson_id)
        _runtime = LessonRuntime.new()
        _runtime.setup(lesson, progress)
        _active = lesson
        _wire_runtime()
        GameState.set_flag(TeachingContract.ACTIVE_FLAG, lesson.lesson_id)
        if lesson.quest_id != "":
            _quest_runtime().accept_quest(lesson.quest_id)
        _clear_waypoint()
        if _runtime.application_done and not _runtime.completed_flag:
            _show_return_waypoint()
        elif _runtime.current_kind() == TeachingContract.STEP_APPLICATION and not _runtime.completed_flag:
            _activate_station(_active)
        # Save the switch even if the visitor leaves before the first page turn.
        _save_progress()
        _request_save()
        print("[Teaching] open lesson %s stage=%s step=%d" % [lesson.lesson_id, _runtime.stage, _runtime.step_index])
    lesson_started.emit(lesson)
    if _runtime.completed_flag:
        step_changed.emit(_runtime.step_index, _current_step_with_results())
        return true
    if _runtime.application_done:
        _runtime.go_to_kind(TeachingContract.STEP_SUMMARY)
    step_changed.emit(_runtime.step_index, _current_step_with_results())
    return true

func _current_step_with_results() -> Dictionary:
    var step := _runtime.current_step()
    if _runtime.current_kind() != TeachingContract.STEP_SUMMARY:
        return step
    var application := _active.get_activity(_active.application_activity_id())
    var evidence_id := str(application.get("evidence", {}).get("evidenceId", ""))
    var records: Dictionary = GameState.evidence.get(evidence_id, {})
    var detail: Dictionary = records.get("detail", {})
    var reading_summary := str(detail.get("readingSummary", ""))
    var table: Array = detail.get("observations", [])
    if reading_summary.is_empty() and table.is_empty():
        return step
    var values: PackedStringArray = []
    for sample in table:
        values.append("%d cm → %.2f s" % [int(sample.get("lengthCm", 0)), float(sample.get("periodSeconds", 0))])
    var reviewed := step.duplicate(true)
    var points: Array = reviewed.get("points", [])
    points.push_front(reading_summary if not reading_summary.is_empty() else "你的实测周期：" + "，".join(values))
    reviewed["points"] = points
    return reviewed


func _wire_runtime() -> void:
    if _runtime == null:
        return
    if not _runtime.stage_changed.is_connected(_on_runtime_stage_changed):
        _runtime.stage_changed.connect(_on_runtime_stage_changed)


func _on_runtime_stage_changed(step_index: int, step: Dictionary) -> void:
    step_changed.emit(step_index, step)
    _save_progress()
    _request_save()
    world_changed.emit()


## Exploration can skip optional exposition, never the check or field activity.
func try_challenge() -> void:
    if _runtime == null or _active == null or _runtime.completed_flag: return
    if not _active.data.has("encounter") or _runtime.current_kind() not in ["introduction","concept"]: return
    if _active.has_kind(TeachingContract.STEP_CHECK):
        _runtime.go_to_kind(TeachingContract.STEP_CHECK)
    elif _runtime.go_to_kind(TeachingContract.STEP_APPLICATION):
        begin_application()

func advance() -> void:
    if _runtime == null:
        return
    if _runtime.advance_page():
        step_changed.emit(_runtime.step_index, _runtime.current_step())
        _save_progress()
        _request_save()
        return
    var kind := _runtime.current_kind()
    if kind == TeachingContract.STEP_APPLICATION and not _runtime.application_done:
        if _hud != null and _hud.has_method("show_toast"):
            _hud.show_toast("实践环节尚未完成：请前往标记的实验台，按 E 完成操作。")
        return
    if kind == TeachingContract.STEP_CHECK and not _runtime.check_passed:
        check_result.emit({
            "ok": false,
            "code": "check-required",
            "feedback": "先完成理解检查，才能进入实践环节。",
            "diagnosis": "",
            "remedy": "选择一个答案并提交。"
        })
        return
    if kind == TeachingContract.STEP_SUMMARY:
        if _runtime.can_finish():
            finish_lesson()
        return
    var moved := _runtime.advance()
    if not moved:
        if _runtime.can_finish():
            finish_lesson()
        return
    if _runtime.current_kind() == TeachingContract.STEP_APPLICATION:
        begin_application()
    step_changed.emit(_runtime.step_index, _runtime.current_step())


func submit_check(option_id: String) -> Dictionary:
    if _runtime == null or _runtime.current_kind() != TeachingContract.STEP_CHECK or _runtime.check_passed:
        return {}
    var result := _runtime.submit_check({"optionId": option_id})
    var step := _runtime.current_step()
    var activity := _active.get_activity(str(step.get("activityId", "")))
    if bool(result.get("ok", false)):
        var evidence_id := _record_evidence(activity, result, {
            "attempts": _runtime.check_attempts,
            "hintsUsed": _runtime.hints_used,
            "lessonId": _active.lesson_id
        })
        _runtime.add_evidence_id(evidence_id)
        var quest_runtime := _quest_runtime()
        quest_runtime.complete_activity(str(activity.get("activityId", "")))
        _update_knowledge_point(activity, result, evidence_id)
    else:
        _note_activity_attempt(activity)
    check_result.emit(result)
    _save_progress()
    _request_save()
    return result


func request_hint() -> Dictionary:
    if _runtime == null:
        return {}
    var hint := _runtime.request_hint()
    _save_progress()
    hint_granted.emit(hint)
    return hint


func begin_application() -> void:
    if _active == null:
        return
    _activate_station(_active)
    application_started.emit(_active.station)
    _save_progress()
    _request_save()
    world_changed.emit()


func _activate_station(lesson: LessonSpec) -> void:
    var binding := station_binding_for(lesson)
    if binding.is_empty():
        return
    var interactable := WorldAdapter.get_interactable(str(binding.get("interactableId", "")))
    var target: Dictionary = interactable.get("location", {})
    var portal := _portal_towards(str(target.get("scene", "")))
    var position_value: Variant = portal.get("from", target).get("position", [])
    if typeof(position_value) != TYPE_ARRAY or position_value.size() < 3:
        return
    var pos := WorldAdapter.vec3(position_value)
    var destination := lesson.station_name() if portal.is_empty() else str(portal.get("name", "实践入口"))
    # Mark the walkable entrance, not the middle of the instrument.
    if portal.is_empty() and binding.has("facilityId"):
        for facility in WorldAdapter.spec.get("extensions",{}).get("shell",{}).get("facilities",[]):
            if facility.get("facilityId") == binding.facilityId and facility.get("approach",[]).size() >= 2:
                pos.x = facility.approach[0]
                pos.z = facility.approach[1]
                break
    _show_waypoint("station:" + lesson.lesson_id, pos + Vector3(0, 2.4, 0), destination, Palette.gold_light())
    if _hud != null and _hud.has_method("show_toast"):
        _hud.show_toast("沿指引前往「%s」，按 E %s。" % [destination, "操作" if portal.is_empty() else "进入"])
    print("[Teaching] station activated %s at %s" % [lesson.station_name(), str(pos)])


func finish_lesson() -> void:
    if _runtime == null or _active == null:
        return
    if _runtime.completed_flag or not _runtime.can_finish():
        return
    var summary := _runtime.finish()
    var evidence_id := "ev.lesson." + _active.lesson_id
    GameState.add_evidence(evidence_id, {
        "kind": "lesson.summary",
        "lessonId": _active.lesson_id,
        "knowledgePointId": _active.kp_id(),
        "checkPassed": summary.get("checkPassed", false),
        "checkAttempts": summary.get("checkAttempts", 0),
        "hintsUsed": summary.get("hintsUsed", 0),
        "applicationDone": summary.get("applicationDone", false),
        "durationSec": summary.get("durationSec", 0),
        "completed": true,
        "timestamp": _iso_now()
    })
    _runtime.add_evidence_id(evidence_id)
    _save_progress()
    _clear_waypoint()
    _request_save()
    lesson_finished.emit(_active, summary)
    print("[Teaching] lesson completed %s" % _active.lesson_id)


# —— 场景活动 ——

func station_binding_for(lesson: LessonSpec) -> Dictionary:
    if lesson == null:
        return {}
    return lesson.station


func station_state(interactable_id: String) -> Dictionary:
    if _active == null or _runtime == null:
        return {"mode": "world"}
    var binding := station_binding_for(_active)
    if str(binding.get("interactableId", "")) != interactable_id:
        return {"mode": "world"}
    if _runtime.completed_flag:
        if WorldAdapter.is_shell():
            return {"mode":"world"}
        return {"mode": "review", "label": str(binding.get("promptReview", "E 复习教学设备")), "lessonId": _active.lesson_id}
    if _runtime.application_done:
        return {"mode": "done", "label": str(binding.get("promptDone", "实验已完成 · 回教师处听总结")), "lessonId": _active.lesson_id}
    if _runtime.current_kind() == TeachingContract.STEP_APPLICATION:
        return {"mode": "ready", "label": str(binding.get("promptReady", "E 进入实验台")), "lessonId": _active.lesson_id}
    if WorldAdapter.is_shell():
        # 普通到访走设施原有逻辑。只有 ready 状态可以领取导师活动。
        return {"mode":"world"}
    return {"mode": "locked", "label": str(binding.get("promptLocked", "实验台待机 · 先完成课堂理解检查")), "lessonId": _active.lesson_id}


## HUD → 教学设备交互的总入口。返回 {blocked, reason, is_lesson, activity, context}
func resolve_station(activity_id: String, station: Node = null) -> Dictionary:
    if WorldAdapter.is_legacy() or _active == null:
        return {"blocked": false, "is_lesson": false}
    var binding := station_binding_for(_active)
    if binding.is_empty():
        return {"blocked": false, "is_lesson": false}
    var interactable_id := str(binding.get("interactableId", ""))
    if station != null and str(station.get("interaction_id")) != "":
        interactable_id = str(station.get("interaction_id"))
    if str(binding.get("interactableId", "")) != interactable_id:
        return {"blocked": false, "is_lesson": false}
    var state := station_state(interactable_id)
    match str(state.get("mode", "")):
        "world":
            return {"blocked": false, "is_lesson": false}
        "locked":
            return {"blocked": true, "reason": str(state.get("label", "")), "is_lesson": true}
        "done":
            return {"blocked": true, "reason": str(state.get("label", "")), "is_lesson": true}
        "review":
            return {"blocked": true, "reason": str(state.get("label", "")), "is_lesson": true, "review": true}
    var lesson_activity := _active.get_activity(_active.station_activity_id())
    if lesson_activity.is_empty():
        return {"blocked": false, "is_lesson": false}
    _open_activity = lesson_activity
    _open_context = {
        "stationName": _active.station_name(),
        "knowledgePointTitle": _active.kp_title(),
        "prompt": str(lesson_activity.get("interaction", {}).get("params", {}).get("prompt", "")),
        "lessonId": _active.lesson_id,
        "isLesson": true,
        "hintsTotal": (lesson_activity.get("hints", []) as Array).size()
    }
    _attempts = 0
    _hints_used = 0
    _opened_at = int(Time.get_unix_time_from_system())
    _last_result = {}
    return {"blocked": false, "is_lesson": true, "activity": lesson_activity, "context": _open_context}


func open_activity_context() -> Dictionary:
    return _open_context.duplicate(true)


func submit_activity(payload: Dictionary) -> Dictionary:
    if _open_activity.is_empty():
        return {}
    var activity := _open_activity
    var ctx := {
        "attempts": _attempts + 1,
        "hintsUsed": _hints_used,
        "durationSec": int(Time.get_unix_time_from_system()) - _opened_at,
        "lessonId": _active.lesson_id if _active != null else "",
        "provider": _active.provenance_text() if _active != null else ""
    }
    var result := ActivityEvaluation.evaluate(activity, payload, ctx)
    _attempts += 1
    _last_result = result
    var activity_id := str(activity.get("activityId", ""))
    if bool(result.get("ok", false)):
        var evidence_id := _record_evidence(activity, result, ctx)
        var quest_runtime := _quest_runtime()
        quest_runtime.complete_activity(activity_id)
        if _active != null:
            var world_activity_id := _active.world_activity_id()
            if world_activity_id != "":
                quest_runtime.complete_activity(world_activity_id)
            _runtime.add_evidence_id(evidence_id)
            if activity_id == _active.application_activity_id():
                _runtime.mark_application_done(evidence_id)
                _show_return_waypoint()
        _update_knowledge_point(activity, result, evidence_id)
        _save_progress()
        _request_save()
        if _hud != null and _hud.has_method("show_toast"):
            _hud.show_toast("活动完成：%s（证据已记录）" % str(activity.get("title", activity_id)))
        world_changed.emit()
    else:
        _note_activity_attempt(activity)
        GameState.set_activity_state(activity_id, {
            "status": "available",
            "attempts": _attempts,
            "completed": false,
            "lastCode": str(result.get("code", "")),
            "lastAt": _iso_now()
        })
        _save_progress()
        _request_save()
    activity_result.emit(result)
    return result


func request_activity_hint() -> Dictionary:
    if _open_activity.is_empty():
        return {}
    var hint := ActivityEvaluation.hint_for(_open_activity, _hints_used)
    if not bool(hint.get("exhausted", false)):
        _hints_used += 1
    activity_hint.emit(hint)
    return hint


func close_activity() -> void:
    _open_activity = {}
    _open_context = {}
    _last_result = {}
    _save_progress()


func _note_activity_attempt(activity: Dictionary) -> void:
    var activity_id := str(activity.get("activityId", ""))
    if activity_id == "":
        return
    var state := GameState.get_activity_state(activity_id)
    state["attempts"] = int(state.get("attempts", 0)) + 1
    state["status"] = str(state.get("status", "available"))
    state["completed"] = bool(state.get("completed", false))
    GameState.set_activity_state(activity_id, state)


func _show_return_waypoint() -> void:
    if _active == null:
        return
    var npc := WorldAdapter.get_npc(_active.npc_id)
    var target: Dictionary = npc.get("location", {})
    var portal := _portal_towards(str(target.get("scene", npc.get("sceneId", ""))))
    var pos := WorldAdapter.vec3(portal.get("from", {}).get("position", npc.get("position", target.get("position", [0, 0, 0]))))
    var name_tag := str(WorldAdapter.get_npc(_active.npc_id).get("name","导师"))
    _show_waypoint("npc:" + _active.lesson_id, pos + Vector3(0, 2.2, 0), "出口" if not portal.is_empty() else "回去找"+name_tag, Palette.teal_light())
    if _hud != null and _hud.has_method("show_toast"):
        _hud.show_toast("实践完成。返回导师处听本节总结。")

func _portal_towards(scene_id: String) -> Dictionary:
    var current := GameState.current_scene_id
    if current == scene_id:
        return {}
    if current.begins_with("interior."):
        return WorldAdapter.get_portal(str(WorldAdapter.get_interior(current).get("exitPortal", "")))
    if scene_id.begins_with("interior."):
        for portal: Dictionary in WorldAdapter.get_portals():
            if str(portal.get("to", {}).get("scene", "")) == scene_id:
                return portal
    return {}


# —— 证据 / 知识点 / 任务 ——

func _record_evidence(activity: Dictionary, result: Dictionary, ctx: Dictionary) -> String:
    var activity_id := str(activity.get("activityId", ""))
    var config: Dictionary = activity.get("evidence", {})
    var evidence_id := str(config.get("evidenceId", "ev.activity." + activity_id))
    var rubric: Dictionary = result.get("rubric", {})
    var payload := {
        "kind": "activity.evidence",
        "activityId": activity_id,
        "lessonId": str(ctx.get("lessonId", _active.lesson_id if _active != null else "")),
        "knowledgePointId": str(activity.get("knowledgePointId", _active.kp_id() if _active != null else "")),
        "evidenceId": evidence_id,
        "validator": str(result.get("validator", "")),
        "ok": bool(result.get("ok", false)),
        "code": str(result.get("code", "")),
        "attempts": int(ctx.get("attempts", 1)),
        "hintsUsed": int(ctx.get("hintsUsed", 0)),
        "durationSec": int(ctx.get("durationSec", 0)),
        "rubric": rubric,
        "level": str(rubric.get("level", "")),
        "detail": result.get("evidence", {}),
        "provider": str(ctx.get("provider", "")),
        "timestamp": _iso_now()
    }
    GameState.add_evidence(evidence_id, payload)
    var state := GameState.get_activity_state(activity_id)
    state["status"] = "completed"
    state["completed"] = true
    state["attempts"] = int(ctx.get("attempts", 1))
    state["evidence"] = payload
    GameState.set_activity_state(activity_id, state)
    return evidence_id


func _update_knowledge_point(activity: Dictionary, result: Dictionary, evidence_id: String) -> void:
    var kp_id := str(activity.get("knowledgePointId", _active.kp_id() if _active != null else ""))
    if kp_id == "":
        return
    var rubric: Dictionary = result.get("rubric", {})
    var ratio := float(rubric.get("ratio", 0.0))
    var status := "mastered" if ratio >= 0.6 else "practicing"
    var previous := GameState.get_knowledge_point(kp_id)
    var lessons: Array = previous.get("lessons", [])
    if _active != null and not lessons.has(_active.lesson_id):
        lessons.append(_active.lesson_id)
    GameState.set_knowledge_point(kp_id, {
        "id": kp_id,
        "title": str(previous.get("title", _active.kp_title() if _active != null else kp_id)),
        "status": status,
        "mastery": ratio,
        "level": str(rubric.get("level", "")),
        "lastEvidenceId": evidence_id,
        "updatedAt": _iso_now(),
        "lessons": lessons
    })


func _quest_runtime() -> QuestRuntime:
    return QuestRuntime.new()


func _register_quests() -> void:
    var count := 0
    for lesson in _lessons:
        for value in lesson.quests:
            if typeof(value) != TYPE_DICTIONARY:
                continue
            var quest: Dictionary = value
            if str(quest.get("questId", "")) == "":
                continue
            WorldAdapter.register_virtual_quest(quest)
            count += 1
    if count > 0:
        print("[Teaching] registered teaching quests=%d" % count)


# —— 存档 ——

func _save_progress() -> void:
    if _active == null or _runtime == null:
        return
    var progress := _runtime.progress_dict().duplicate(true)
    GameState.set_lesson_progress(_active.lesson_id, progress)
    GameState.set_flag(TeachingContract.ACTIVE_FLAG, _active.lesson_id)


func _request_save() -> void:
    var save_client := get_node_or_null("/root/SaveClient")
    if save_client != null:
        save_client.request_save()


func restore_progress() -> void:
    if _runtime != null:
        return
    var active_id := str(GameState.flags.get(TeachingContract.ACTIVE_FLAG, ""))
    if active_id == "":
        for lesson_id in GameState.lesson_progress:
            var entry: Variant = GameState.lesson_progress[lesson_id]
            if typeof(entry) == TYPE_DICTIONARY and not bool(entry.get("completed", false)):
                active_id = str(lesson_id)
                break
    if active_id == "":
        return
    var lesson := LessonLibrary.by_id(active_id)
    if lesson == null and active_id.begins_with("lesson.compiled."):
        lesson = _compile_fallback(active_id.trim_prefix("lesson.compiled."))
    if lesson == null:
        push_warning("[Teaching] 存档指向未知课程包: " + active_id)
        return
    var progress := GameState.get_lesson_progress(active_id)
    if progress.is_empty():
        return
    _active = lesson
    _runtime = LessonRuntime.new()
    _runtime.setup(lesson, progress)
    _wire_runtime()
    if lesson.quest_id != "" and not _runtime.completed_flag:
        _quest_runtime().accept_quest(lesson.quest_id)
    if not _runtime.completed_flag:
        if _runtime.application_done:
            _show_return_waypoint()
        elif _runtime.current_kind() == TeachingContract.STEP_APPLICATION:
            _activate_station(lesson)
    print("[Teaching] restored lesson=%s stage=%s step=%d completed=%s" % [
        active_id, _runtime.stage, _runtime.step_index, str(_runtime.completed_flag)
    ])


# —— 世界指引 ——

func _show_waypoint(key: String, position_value: Vector3, text: String, color: Color) -> void:
    if _waypoint_key == key and _waypoint != null and is_instance_valid(_waypoint):
        _waypoint.global_position = position_value
        return
    _clear_waypoint()
    if not ResourceLoader.exists("res://scripts/teaching/TeachingWaypoint.gd"):
        return
    var script: GDScript = load("res://scripts/teaching/TeachingWaypoint.gd")
    if script == null:
        return
    var scene := get_tree().current_scene
    if scene == null:
        return
    var node = script.new()
    if node == null or not (node is Node3D):
        return
    node.name = "TeachingWaypoint"
    if node.has_method("setup"):
        node.call("setup", text, color)
    scene.add_child(node)
    node.global_position = position_value
    _waypoint = node
    _waypoint_key = key


func _clear_waypoint() -> void:
    if _waypoint != null and is_instance_valid(_waypoint):
        _waypoint.queue_free()
    _waypoint = null
    _waypoint_key = ""


var _probe_timer := 0.0

func _process(delta: float) -> void:
    _probe_timer += delta
    if _probe_timer >= 0.4:
        _probe_timer = 0.0
        publish_probe()

## 只读诊断探针：把教学状态暴露给浏览器 QA（不提供任何判定/提交捷径）。
func publish_probe() -> void:
    if not OS.has_feature("web"):
        return
    var dialogue_open := false
    var workspace_open := false
    if _hud != null:
        var dlg = _hud.get("teaching_dialogue")
        if dlg is Control:
            dialogue_open = (dlg as Control).visible
        var ws = _hud.get("activity_workspace")
        if ws is Control:
            workspace_open = (ws as Control).visible
    var state := {
        "worldId": WorldAdapter.get_world_id(),
        "lessonId": _active.lesson_id if _active != null else "",
        "stage": _runtime.stage if _runtime != null else "",
        "stepIndex": _runtime.step_index if _runtime != null else -1,
        "stepKind": _runtime.current_kind() if _runtime != null else "",
        "stepTitle": str(_runtime.current_step().get("title", "")) if _runtime != null else "",
        "pageIndex": _runtime.page_index if _runtime != null else 0,
        "pages": _runtime.page_count() if _runtime != null else 0,
        "checkPassed": _runtime.check_passed if _runtime != null else false,
        "checkAttempts": _runtime.check_attempts if _runtime != null else 0,
        "hintsUsed": _runtime.hints_used if _runtime != null else 0,
        "applicationDone": _runtime.application_done if _runtime != null else false,
        "lessonCompleted": _runtime.completed_flag if _runtime != null else false,
        "stationMode": str(station_state(_active.station_interactable_id()).get("mode", "")) if _active != null else "",
        "questId": _active.quest_id if _active != null else "",
        "questStatus": _quest_runtime().get_status(_active.quest_id) if _active != null and _active.quest_id != "" else "",
        "knowledgePoints": GameState.knowledge_points,
        "evidenceCount": GameState.evidence.size(),
        "dialogueOpen": dialogue_open,
        "conversation": str(_hud.get("teaching_dialogue").get("_mode")) if WorldAdapter.is_shell() and dialogue_open else "",
        "workspaceOpen": workspace_open,
        "activityId": str(_open_activity.get("activityId", "")),
        "activityAttempts": _attempts,
        "lastActivityCode": str(_last_result.get("code", "")),
        "lastActivityOk": bool(_last_result.get("ok", false)),
        "playerPos": _vec_probe(_player_pos()),
        "stationPos": _vec_probe(_station_probe_pos())
    }
    JavaScriptBridge.eval("window.__teachingState = " + JSON.stringify(state) + ";", true)


func _player_pos() -> Vector3:
    var player := get_tree().get_first_node_in_group("player") as Node3D
    if player == null:
        return Vector3.ZERO
    return player.global_position


func _station_probe_pos() -> Vector3:
    if _active == null:
        return Vector3.ZERO
    var binding := station_binding_for(_active)
    if binding.is_empty():
        return Vector3.ZERO
    var interactable := WorldAdapter.get_interactable(str(binding.get("interactableId", "")))
    var value: Variant = interactable.get("location", {}).get("position", [])
    if typeof(value) != TYPE_ARRAY or (value as Array).size() < 3:
        return Vector3.ZERO
    return WorldAdapter.vec3(value)


func _vec_probe(value: Vector3) -> Array:
    return [snappedf(value.x, 0.1), snappedf(value.y, 0.1), snappedf(value.z, 0.1)]

func _iso_now() -> String:
    var d := Time.get_datetime_dict_from_system()
    return "%04d-%02d-%02dT%02d:%02d:%02d+08:00" % [
        d["year"], d["month"], d["day"], d["hour"], d["minute"], d["second"]
    ]
