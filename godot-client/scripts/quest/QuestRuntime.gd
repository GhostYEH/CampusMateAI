class_name QuestRuntime
extends RefCounted
## QuestRuntime — generic 模式通用任务状态机。
## 目标来源：objectives[].activityIds 显式目标；quest.activityIds 顶层活动作为隐式必做目标。
## 状态写入 GameState。legacy 模式继续使用 QuestManager，本类不参与《秩域》原路线。

signal quest_updated

func _emit() -> void:
	quest_updated.emit()

func get_status(id: String) -> String:
	return str(GameState.get_quest(id).get("status", "available"))

func is_active(id: String) -> bool:
	return get_status(id) == "active"

func is_completed(id: String) -> bool:
	return get_status(id) == "completed"

func is_available(id: String) -> bool:
	return get_status(id) == "available"

func is_locked(id: String) -> bool:
	return get_status(id) == "locked"

## 目标键 → 活动 ID 列表。显式目标用 objectiveId；顶层 activityIds 生成 "activity:<id>" 隐式目标。
func _objective_activity_map(quest: Dictionary) -> Dictionary:
	var result: Dictionary = {}
	for objective_value in quest.get("objectives", []):
		if typeof(objective_value) != TYPE_DICTIONARY:
			continue
		var objective: Dictionary = objective_value
		var oid := str(objective.get("objectiveId", ""))
		if oid == "":
			continue
		result[oid] = objective.get("activityIds", [])
	for aid in quest.get("activityIds", []):
		result["activity:" + str(aid)] = [str(aid)]
	return result

func _objective_required(quest: Dictionary, key: String) -> bool:
	if key.begins_with("activity:"):
		return true
	for objective_value in quest.get("objectives", []):
		if typeof(objective_value) == TYPE_DICTIONARY and str(objective_value.get("objectiveId", "")) == key:
			return bool(objective_value.get("required", true))
	return true

func _prerequisites_met(quest: Dictionary) -> bool:
	for prereq in quest.get("prerequisites", []):
		if not is_completed(str(prereq)):
			return false
	return true

func accept_quest(id: String) -> bool:
	var quest := WorldAdapter.get_quest(id)
	if quest.is_empty():
		return false
	if is_completed(id):
		return true
	if not _prerequisites_met(quest):
		GameState.toast_requested.emit("前置任务尚未完成：暂不能接取「%s」" % str(quest.get("title", id)))
		return false
	var status := get_status(id)
	if status == "locked" or status == "available":
		GameState.set_quest_status(id, "active")
		GameState.toast_requested.emit("任务开始：%s" % str(quest.get("title", id)))
		print("[QuestRuntime] accept %s" % id)
		_emit()
		return true
	return is_active(id)

func mark_objective(quest_id: String, objective_id: String, value: bool = true) -> void:
	if get_status(quest_id) == "completed":
		return
	if not is_active(quest_id):
		accept_quest(quest_id)
	GameState.set_objective(quest_id, objective_id, value)
	print("[QuestRuntime] %s objective %s = %s" % [quest_id, objective_id, str(value)])
	_try_complete(quest_id)
	_emit()

func complete_activity(activity_id: String) -> bool:
	var matched := false
	for quest_value in WorldAdapter.get_quests():
		if typeof(quest_value) != TYPE_DICTIONARY:
			continue
		var quest: Dictionary = quest_value
		var quest_id := str(quest.get("questId", ""))
		if not is_active(quest_id):
			continue
		var obj_map := _objective_activity_map(quest)
		for key in obj_map:
			if activity_id in obj_map[key]:
				GameState.set_objective(quest_id, str(key), true)
				matched = true
	if matched:
		for quest_value in WorldAdapter.get_quests():
			if typeof(quest_value) == TYPE_DICTIONARY:
				_try_complete(str(quest_value.get("questId", "")))
	_emit()
	return matched

func can_use_activity(activity_id: String) -> bool:
	for quest_value in WorldAdapter.get_quests():
		if typeof(quest_value) != TYPE_DICTIONARY:
			continue
		var quest: Dictionary = quest_value
		var quest_id := str(quest.get("questId", ""))
		if not is_active(quest_id):
			continue
		var obj_map := _objective_activity_map(quest)
		for key in obj_map:
			if activity_id in obj_map[key]:
				return not bool(GameState.get_objective(quest_id, str(key)))
	return false

func activity_state_text(activity_id: String) -> String:
	var quest_id := _quest_for_activity(activity_id)
	if quest_id == "":
		return "E 查看"
	if is_completed(quest_id):
		return "已完成"
	if not is_active(quest_id):
		return "锁：先接取对应任务"
	var quest := WorldAdapter.get_quest(quest_id)
	var obj_map := _objective_activity_map(quest)
	for key in obj_map:
		if activity_id in obj_map[key]:
			var label := str(key)
			if key.begins_with("activity:"):
				var activity := WorldAdapter.get_activity(str(key.trim_prefix("activity:")))
				label = str(activity.get("title", label))
			if GameState.get_objective(quest_id, str(key)):
				return "已完成 · " + label
			return "E 开始：" + label
	return "E 查看"

func _quest_for_activity(activity_id: String) -> String:
	for quest_value in WorldAdapter.get_quests():
		if typeof(quest_value) != TYPE_DICTIONARY:
			continue
		var quest: Dictionary = quest_value
		var quest_id := str(quest.get("questId", ""))
		if activity_id in quest.get("activityIds", []):
			return quest_id
		var obj_map := _objective_activity_map(quest)
		for key in obj_map:
			if activity_id in obj_map[key]:
				return quest_id
	return ""

func _try_complete(quest_id: String) -> void:
	if get_status(quest_id) != "active":
		return
	var quest := WorldAdapter.get_quest(quest_id)
	if quest.is_empty():
		return
	var obj_map := _objective_activity_map(quest)
	for key in obj_map:
		if not _objective_required(quest, str(key)):
			continue
		if not GameState.get_objective(quest_id, str(key)):
			return
	GameState.set_quest_status(quest_id, "completed")
	for evidence_value in quest.get("evidence", []):
		if typeof(evidence_value) == TYPE_DICTIONARY:
			var ev: Dictionary = evidence_value
			GameState.add_evidence(str(ev.get("evidenceId", "")), {"title": str(ev.get("title", "")), "sourceQuest": quest_id})
	var rewards: Dictionary = quest.get("rewards", {})
	for item_id in rewards.get("items", []):
		GameState.add_item(str(item_id))
	for unlocked_id in rewards.get("unlockQuests", []):
		var unlocked := WorldAdapter.get_quest(str(unlocked_id))
		if not unlocked.is_empty() and get_status(str(unlocked_id)) == "locked":
			GameState.set_quest_status(str(unlocked_id), "available")
	GameState.toast_requested.emit("任务完成：%s" % str(quest.get("title", quest_id)))
	print("[QuestRuntime] completed %s" % quest_id)

func get_current_quest_id() -> String:
	for quest_value in WorldAdapter.get_quests():
		if typeof(quest_value) == TYPE_DICTIONARY and is_active(str(quest_value.get("questId", ""))):
			return str(quest_value.get("questId", ""))
	for quest_value in WorldAdapter.get_quests():
		if typeof(quest_value) == TYPE_DICTIONARY and is_available(str(quest_value.get("questId", ""))):
			return str(quest_value.get("questId", ""))
	var quests := WorldAdapter.get_quests()
	if quests.size() > 0 and typeof(quests[0]) == TYPE_DICTIONARY:
		return str(quests[0].get("questId", ""))
	return ""

func get_current_title() -> String:
	var id := get_current_quest_id()
	return str(WorldAdapter.get_quest(id).get("title", "任务"))

func get_current_objective_lines() -> Array[String]:
	var lines: Array[String] = []
	var id := get_current_quest_id()
	if id == "":
		return lines
	var quest := WorldAdapter.get_quest(id)
	var status := get_status(id)
	if status == "locked":
		lines.append("[ ] 前置任务尚未完成")
		return lines
	var objectives: Array = quest.get("objectives", [])
	if not objectives.is_empty():
		for objective_value in objectives:
			if typeof(objective_value) != TYPE_DICTIONARY:
				continue
			var objective: Dictionary = objective_value
			var oid := str(objective.get("objectiveId", ""))
			if oid == "":
				continue
			if not _objective_required(quest, oid):
				continue
			var title := str(objective.get("title", ""))
			if title == "":
				title = oid
			var done := GameState.get_objective(id, oid)
			lines.append(("[/] " if done else "[ ] ") + title)
		return lines
	var obj_map := _objective_activity_map(quest)
	for key in obj_map:
		var label := str(key)
		if key.begins_with("activity:"):
			var activity := WorldAdapter.get_activity(str(key.trim_prefix("activity:")))
			label = str(activity.get("title", label))
		var is_done := GameState.get_objective(id, str(key))
		lines.append(("[/]" if is_done else "[ ] ") + label)
	return lines

func get_quest_status_text() -> String:
	var id := get_current_quest_id()
	match get_status(id):
		"active":
			return "进行中"
		"completed":
			return "已完成"
		"locked":
			return "未解锁"
		_:
			return "可接取"