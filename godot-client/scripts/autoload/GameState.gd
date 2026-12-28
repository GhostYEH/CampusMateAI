extends Node
## GameState — 跨室内外 Scene 持久化的唯一会话状态（Autoload，场景切换不销毁）。
## legacy 模式保留《秩域》两条任务的初始种子；generic 模式任务状态由 QuestRuntime 写入。
## 存档快照由 SaveClient 读写；本类只负责内存态与快照投影。

signal state_changed
signal toast_requested(text: String)

const QUEST_00 := "quest.00.dock-briefing"
const QUEST_01 := "quest.01.pivot-record"
const EVIDENCE_RANK_RECORD := "ev.rank-record"

var session_started := false
var current_scene_id := ""
var current_interior_id := ""
var returning_from_interior := false
var outdoor_return_position := Vector3.ZERO
var player_outdoor_position := Vector3.ZERO
var player_outdoor_facing := Vector3.FORWARD
var quest_state: Dictionary = {}
var evidence: Dictionary = {}
var inventory: Array[String] = []
var flags: Dictionary = {}
var activities: Dictionary = {}
## 教学玩法：知识点状态与课程进度（由 TeachingDirector 写入；存档映射到 WorldState.learning）。
var knowledge_points: Dictionary = {}
var lesson_progress: Dictionary = {}
## 最近一次从存档恢复的玩家投影（position/facing/scene），由场景层消费。
var restored_player: Dictionary = {}
## 进入室内时由传送门写入的目标出生点（scene/spawn/position/facing）。
var pending_interior_spawn: Dictionary = {}

func _ready() -> void:
    _ensure_input_actions()
    reset_session(false)

func _ensure_input_actions() -> void:
    if not InputMap.has_action("interact"):
        InputMap.add_action("interact")
        var event := InputEventKey.new()
        event.physical_keycode = KEY_E
        InputMap.action_add_event("interact", event)
    if not InputMap.has_action("run"):
        InputMap.add_action("run")
        var shift := InputEventKey.new()
        shift.physical_keycode = KEY_SHIFT
        InputMap.action_add_event("run", shift)

func reset_session(start_now: bool = true) -> void:
    quest_state = {}
    if WorldAdapter.is_legacy():
        quest_state = {
            QUEST_00: {
                "status": "available",
                "objectives": {"talk_alan": false, "inspect_map": false}
            },
            QUEST_01: {
                "status": "locked",
                "objectives": {"rowop": false, "matrix": false, "submit": false}
            }
        }
    evidence = {}
    inventory = []
    flags = {}
    activities = {}
    knowledge_points = {}
    lesson_progress = {}
    restored_player = {}
    pending_interior_spawn = {}
    current_interior_id = ""
    returning_from_interior = false
    outdoor_return_position = Vector3.ZERO
    player_outdoor_position = Vector3.ZERO
    session_started = start_now
    state_changed.emit()

func get_quest(id: String) -> Dictionary:
    if not quest_state.has(id):
        quest_state[id] = {"status": "available", "objectives": {}}
    return quest_state[id]

func set_quest_status(id: String, status: String) -> void:
    var q := get_quest(id)
    q["status"] = status
    state_changed.emit()

func set_objective(id: String, key: String, value: bool = true) -> void:
    var q := get_quest(id)
    var objectives: Dictionary = q.get("objectives", {})
    objectives[key] = value
    q["objectives"] = objectives
    state_changed.emit()

func get_objective(id: String, key: String) -> bool:
    var q := get_quest(id)
    return bool(q.get("objectives", {}).get(key, false))

func add_evidence(id: String, payload: Dictionary) -> void:
    evidence[id] = payload
    state_changed.emit()

func add_item(id: String) -> void:
    if not inventory.has(id):
        inventory.append(id)
        state_changed.emit()

func has_item(id: String) -> bool:
    return inventory.has(id)

# —— 通用 flags / activities（generic 路径，legacy 也可安全使用） ——

func set_flag(key: String, value: Variant = true) -> void:
    flags[key] = value
    state_changed.emit()

func has_flag(key: String) -> bool:
    return bool(flags.get(key, false))

func get_activity_state(activity_id: String) -> Dictionary:
    if not activities.has(activity_id):
        activities[activity_id] = {"status": "available", "attempts": 0, "completed": false}
    return activities[activity_id]

func set_activity_state(activity_id: String, state: Dictionary) -> void:
    activities[activity_id] = state
    state_changed.emit()

func complete_activity_state(activity_id: String, evidence_payload: Dictionary = {}) -> void:
    var state := get_activity_state(activity_id)
    state["status"] = "completed"
    state["completed"] = true
    if not evidence_payload.is_empty():
        state["evidence"] = evidence_payload
    activities[activity_id] = state
    state_changed.emit()

# —— 教学：知识点与课程进度（WorldState.learning 的运行时投影） ——

func get_knowledge_point(kp_id: String) -> Dictionary:
    return knowledge_points.get(kp_id, {})

func set_knowledge_point(kp_id: String, payload: Dictionary) -> void:
    knowledge_points[kp_id] = payload
    state_changed.emit()

func get_lesson_progress(lesson_id: String) -> Dictionary:
    if lesson_progress.has(lesson_id):
        return lesson_progress[lesson_id]
    var fallback: Variant = flags.get("teach.progress." + lesson_id, {})
    return fallback if typeof(fallback) == TYPE_DICTIONARY else {}

func set_lesson_progress(lesson_id: String, payload: Dictionary) -> void:
    lesson_progress[lesson_id] = payload
    state_changed.emit()

# —— 存档快照投影（SaveClient 调用） ——

func capture_snapshot(world_id: String, save_id: String) -> Dictionary:
    return {
        "worldId": world_id,
        "saveId": save_id,
        "player": {
            "scene": current_scene_id,
            "position": [player_outdoor_position.x, player_outdoor_position.y, player_outdoor_position.z],
            "facing": [player_outdoor_facing.x, 0, player_outdoor_facing.z]
        },
        "quests": quest_state,
        "activities": activities,
        "flags": flags,
        "evidence": evidence,
        "inventory": inventory.duplicate(),
        "learning": {
            "knowledgePoints": knowledge_points.duplicate(true),
            "lessons": lesson_progress.duplicate(true)
        }
    }

func apply_snapshot(snapshot: Dictionary) -> void:
    if typeof(snapshot) != TYPE_DICTIONARY or snapshot.is_empty():
        return
    if snapshot.has("quests") and typeof(snapshot["quests"]) == TYPE_DICTIONARY:
        quest_state = _normalize_quests(snapshot["quests"])
    if snapshot.has("activities") and typeof(snapshot["activities"]) == TYPE_DICTIONARY:
        activities = _normalize_activities(snapshot["activities"])
    if snapshot.has("flags") and typeof(snapshot["flags"]) == TYPE_DICTIONARY:
        flags = snapshot["flags"]
    if snapshot.has("evidence") and typeof(snapshot["evidence"]) == TYPE_DICTIONARY:
        evidence = _normalize_evidence(snapshot["evidence"])
    var restored_inventory: Variant = snapshot.get("inventory", snapshot.get("player", {}).get("inventory", []))
    if restored_inventory is Array:
        inventory.clear()
        for item in restored_inventory:
            inventory.append(str(item))
    if snapshot.has("player") and typeof(snapshot["player"]) == TYPE_DICTIONARY:
        restored_player = snapshot["player"]
    knowledge_points = {}
    lesson_progress = {}
    if snapshot.has("learning") and typeof(snapshot["learning"]) == TYPE_DICTIONARY:
        var learning: Dictionary = snapshot["learning"]
        if typeof(learning.get("knowledgePoints", {})) == TYPE_DICTIONARY:
            knowledge_points = (learning.get("knowledgePoints", {}) as Dictionary).duplicate(true)
        var summary: Dictionary = learning.get("summary", {})
        if typeof(summary.get("lessons", {})) == TYPE_DICTIONARY:
            lesson_progress = (summary.get("lessons", {}) as Dictionary).duplicate(true)
    # 兼容：旧快照没有 learning，但 flags 里已有课程进度。
    for key in flags:
        var flag_key := str(key)
        if flag_key.begins_with("teach.progress."):
            var lesson_id := flag_key.trim_prefix("teach.progress.")
            var value: Variant = flags[key]
            if typeof(value) == TYPE_DICTIONARY and not lesson_progress.has(lesson_id):
                lesson_progress[lesson_id] = value
    for key in flags.keys():
        if str(key).begins_with("teach.progress."):
            flags.erase(key)
    state_changed.emit()

func _normalize_quests(raw: Dictionary) -> Dictionary:
    var out: Dictionary = {}
    for qid in raw:
        var q: Dictionary = raw[qid]
        if typeof(q) != TYPE_DICTIONARY:
            continue
        var objectives: Dictionary = {}
        if q.has("objectiveStates") and typeof(q["objectiveStates"]) == TYPE_DICTIONARY:
            var os: Dictionary = q["objectiveStates"]
            for oid in os:
                var ov: Dictionary = os[oid] if typeof(os[oid]) == TYPE_DICTIONARY else {}
                var done: bool = bool(ov.get("status", "") == "completed")
                objectives[oid] = done
        elif q.has("objectives") and typeof(q["objectives"]) == TYPE_DICTIONARY:
            objectives = q["objectives"]
        out[qid] = {"status": str(q.get("status", "available")), "objectives": objectives}
    return out

func _normalize_activities(raw: Dictionary) -> Dictionary:
    var out: Dictionary = {}
    for aid in raw:
        var a: Dictionary = raw[aid]
        if typeof(a) != TYPE_DICTIONARY:
            continue
        if a.has("evidenceIds") or a.has("attempts"):
            var status: String = str(a.get("status", "available"))
            out[aid] = {
                "status": status,
                "completed": status == "completed",
                "attempts": int(a.get("attempts", 0)),
                "evidence": {"evidenceIds": a.get("evidenceIds", [])},
            }
        else:
            out[aid] = a
    return out

func _normalize_evidence(raw: Dictionary) -> Dictionary:
    var out: Dictionary = {}
    for eid in raw:
        var e: Dictionary = raw[eid]
        if typeof(e) != TYPE_DICTIONARY:
            continue
        if e.has("collected") and e.has("payload"):
            out[eid] = e["payload"]
        else:
            out[eid] = e
    return out
