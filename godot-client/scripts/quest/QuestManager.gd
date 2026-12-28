extends Node
## QuestManager — 任务状态机。只通过 GameState 持久化，不随 Scene 销毁。
## 竖切范围: quest.00 渡口报到 + quest.01 秩记录单。

signal quest_updated

const Q00 := "quest.00.dock-briefing"
const Q01 := "quest.01.pivot-record"
const ACT_ROWOP := "act.01.row-op-sort"
const ACT_MATRIX := "act.02.echelon-console"
const EVIDENCE := "ev.rank-record"

func _ready() -> void:
	GameState.state_changed.connect(_on_state_changed)

func _on_state_changed() -> void:
	quest_updated.emit()

func get_status(id: String) -> String:
	return str(GameState.get_quest(id).get("status", "available"))

func is_active(id: String) -> bool:
	return get_status(id) == "active"

func is_completed(id: String) -> bool:
	return get_status(id) == "completed"

func is_available(id: String) -> bool:
	return get_status(id) == "available"

func accept_quest(id: String) -> bool:
	if id == Q00:
		if get_status(Q00) == "available":
			GameState.set_quest_status(Q00, "active")
			GameState.toast_requested.emit("任务开始：渡口报到")
			print("[Quest] accept %s" % Q00)
			return true
		return is_active(Q00)
	if id == Q01:
		if not is_completed(Q00):
			GameState.toast_requested.emit("先完成「渡口报到」，展厅才会开锁。")
			return false
		if get_status(Q01) == "locked" or get_status(Q01) == "available":
			GameState.set_quest_status(Q01, "active")
			GameState.toast_requested.emit("任务开始：秩记录单")
			print("[Quest] accept %s" % Q01)
			return true
		return is_active(Q01)
	return false

func mark_q00_objective(key: String) -> void:
	if get_status(Q00) == "completed":
		return
	if not is_active(Q00):
		accept_quest(Q00)
	GameState.set_objective(Q00, key, true)
	print("[Quest] q00 objective %s" % key)
	_try_complete_q00()

func _try_complete_q00() -> void:
	if get_status(Q00) != "active":
		return
	if GameState.get_objective(Q00, "talk_alan") and GameState.get_objective(Q00, "inspect_map"):
		GameState.set_quest_status(Q00, "completed")
		GameState.add_item("item.inspector-badge")
		GameState.set_quest_status(Q01, "available")
		GameState.toast_requested.emit("巡检徽章已领取。主元展厅东门已解锁。")
		print("[Quest] q00 completed badge item.inspector-badge; portal unlocked")

func complete_activity(activity_id: String) -> bool:
	if activity_id == ACT_ROWOP:
		if get_status(Q01) != "active":
			return false
		if GameState.get_objective(Q01, "rowop"):
			return true
		GameState.set_objective(Q01, "rowop", true)
		GameState.toast_requested.emit("行变换分拣完成：矩阵整备台已通电。")
		print("[Quest] q01 activity %s complete" % ACT_ROWOP)
		return true
	if activity_id == ACT_MATRIX:
		if get_status(Q01) != "active" or not GameState.get_objective(Q01, "rowop"):
			return false
		if GameState.get_objective(Q01, "matrix"):
			return true
		GameState.set_objective(Q01, "matrix", true)
		GameState.add_evidence(EVIDENCE, {
			"matrix": [[1, 1, 0, 2], [0, 2, 1, 4], [0, 0, 0.5, -1]],
			"pivots": [1, 2, 3],
			"rank": 3,
			"method": "row-echelon",
			"source": ACT_MATRIX
		})
		GameState.toast_requested.emit("整备完成：主元 3 个，r(A)=3。回澄处提交记录单。")
		print("[Quest] q01 activity %s complete rank=3 pivots=1,2,3" % ACT_MATRIX)
		return true
	return false

func can_use_activity(activity_id: String) -> bool:
	if activity_id == ACT_ROWOP:
		return get_status(Q01) == "active" and not GameState.get_objective(Q01, "rowop")
	if activity_id == ACT_MATRIX:
		return get_status(Q01) == "active" and GameState.get_objective(Q01, "rowop") and not GameState.get_objective(Q01, "matrix")
	return false

func activity_state_text(activity_id: String) -> String:
	if activity_id == ACT_ROWOP:
		if GameState.get_objective(Q01, "rowop"):
			return "已完成 · 行变换分拣"
		if get_status(Q01) == "active":
			return "E 开始行变换分拣"
		return "锁：先接受「秩记录单」"
	if activity_id == ACT_MATRIX:
		if GameState.get_objective(Q01, "matrix"):
			return "已完成 · 3×4 整备台"
		if GameState.get_objective(Q01, "rowop"):
			return "E 开始矩阵整备"
		return "锁：先完成行变换分拣"
	return "E 查看"

func can_submit_q01() -> bool:
	return get_status(Q01) == "active" and GameState.get_objective(Q01, "rowop") and GameState.get_objective(Q01, "matrix")

func submit_q01() -> bool:
	if not can_submit_q01():
		GameState.toast_requested.emit("记录单还未完成：先做行变换分拣与矩阵整备。")
		return false
	GameState.set_objective(Q01, "submit", true)
	GameState.set_quest_status(Q01, "completed")
	GameState.add_item("item.rank-record")
	GameState.set_quest_status("quest.02.pivot-witness", "available")
	GameState.set_quest_status("quest.03.solution-diagnosis", "available")
	GameState.toast_requested.emit("秩记录单已归档：r(A)=3，主元列 1/2/3。")
	print("[Quest] q01 completed r(A)=3 pivots=1,2,3")
	return true

func get_current_quest_id() -> String:
	if get_status(Q01) == "active":
		return Q01
	if is_completed(Q00) and get_status(Q01) == "available":
		return Q01
	if get_status(Q00) == "available" or get_status(Q00) == "active":
		return Q00
	if get_status(Q01) == "completed":
		return Q01
	return Q00

func get_current_title() -> String:
	var id := get_current_quest_id()
	return str(WorldAdapter.get_quest(id).get("title", "巡检任务"))

func get_current_objective_lines() -> Array[String]:
	var lines: Array[String] = []
	if get_current_quest_id() == Q00:
		if get_status(Q00) == "completed":
			lines.append("[✓] 与阿岚完成首次对话")
			lines.append("[✓] 查看秩域地图碑")
			lines.append("[✓] 领取巡检徽章")
		elif get_status(Q00) == "active":
			lines.append(("[/]" if GameState.get_objective(Q00, "talk_alan") else "[ ]") + " 与阿岚交谈")
			lines.append(("[/]" if GameState.get_objective(Q00, "inspect_map") else "[ ]") + " 查看秩域地图碑")
		else:
			lines.append("[ ] 前往南岸渡口，与阿岚交谈")
		return lines

	if get_status(Q01) == "locked":
		lines.append("[ ] 先完成「渡口报到」")
		return lines
	if get_status(Q01) == "available":
		lines.append("[ ] 在主元展厅内与澄交谈，接受「秩记录单」")
		return lines
	if get_status(Q01) == "completed":
		lines.append("[✓] 行变换分拣")
		lines.append("[✓] 3×4 行阶梯形整备")
		lines.append("[✓] 提交秩记录单 · r(A)=3")
		return lines
	lines.append(("[/]" if GameState.get_objective(Q01, "rowop") else "[ ]") + " 行变换卡桌：完成分拣")
	lines.append(("[/]" if GameState.get_objective(Q01, "matrix") else "[ ]") + " 矩阵整备台：数主元")
	if can_submit_q01():
		lines.append("[ ] 回澄处提交秩记录单")
	else:
		lines.append("[ ] 完成两项整备后回澄处提交")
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
