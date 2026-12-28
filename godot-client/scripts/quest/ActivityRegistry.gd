class_name ActivityRegistry
extends RefCounted
## ActivityRegistry — generic 模式活动判定分发。
## 已注册：dialogue.flags / sort / numeric-input / choice /
## template.orientation / template.extension-marker / template.slot-probe；
## 未知 validator 降级记录，不崩溃。
## 判定结果结构：{ok: bool, degraded: bool, feedback: String, evidence: Dictionary}

const KNOWN_VALIDATORS := [
	"dialogue.flags",
	"sort",
	"numeric-input",
	"choice",
	"template.orientation",
	"template.extension-marker",
	"template.slot-probe",
	"experiment.pendulum",
	"experiment.comparison",
	"field.rounds",
	"field.rhythm",
	"construct.placement"
]

const FLAG_TALKED := "flag.talked"
const FLAG_MAP_INSPECTED := "flag.map-inspected"
const FLAG_BUILDING_ENTERED := "flag.building-entered"
const FLAG_EXTENSION_MARKER := "flag.extension-marker"

static func resolve_validator(activity: Dictionary) -> String:
	var interaction: Dictionary = activity.get("interaction", {})
	var validator := str(interaction.get("validator", ""))
	if validator == "":
		validator = str(interaction.get("type", ""))
	return validator

static func is_known(validator: String) -> bool:
	return KNOWN_VALIDATORS.has(validator)

static func validate(activity: Dictionary, payload: Dictionary) -> Dictionary:
	var validator := resolve_validator(activity)
	var interaction: Dictionary = activity.get("interaction", {})
	var params: Dictionary = interaction.get("params", {})
	match validator:
		"dialogue.flags":
			return _validate_flags(params, payload)
		"sort":
			return _validate_sort(params, payload)
		"numeric-input":
			return _validate_numeric(params, payload)
		"choice":
			return _validate_choice(params, payload)
		"template.orientation":
			return _validate_orientation(params, payload)
		"template.extension-marker":
			return _validate_extension_marker(params, payload)
		"template.slot-probe":
			return _validate_slot_probe(activity, payload)
		"experiment.pendulum":
			return PendulumExperiment.validate(params, payload)
		"experiment.comparison":
			return ComparisonExperiment.validate(params, payload)
		"field.rounds":
			return _validate_field_rounds(params, payload)
		"field.rhythm":
			return _validate_rhythm(params, payload)
		"construct.placement":
			return ConstructPlacementValidator.validate(params, payload)
		_:
			push_warning("[ActivityRegistry] 未注册 validator: %s（活动 %s），降级记录" % [validator, str(activity.get("activityId", ""))])
			return {
				"ok": false,
				"degraded": true,
				"feedback": "判定器「%s」尚未接入运行时；已降级记录，可由显式确认完成。" % validator,
				"evidence": {"validator": validator, "degraded": true}
			}

static func _supplied_flags(payload: Dictionary) -> Dictionary:
	if payload.has("flags") and typeof(payload["flags"]) == TYPE_DICTIONARY:
		return payload["flags"]
	return GameState.flags

static func _validate_flags(params: Dictionary, payload: Dictionary) -> Dictionary:
	var required: Array = params.get("requiredFlags", payload.get("requiredFlags", []))
	var supplied: Dictionary = _supplied_flags(payload)
	var missing: Array = []
	for flag in required:
		if not bool(supplied.get(str(flag), false)):
			missing.append(str(flag))
	if missing.is_empty():
		return {"ok": true, "degraded": false, "feedback": "条件标记已满足。", "evidence": {"flags": supplied.duplicate()}}
	return {"ok": false, "degraded": false, "feedback": "还缺少条件：" + ", ".join(missing), "evidence": {"missing": missing}}

static func _validate_orientation(params: Dictionary, payload: Dictionary) -> Dictionary:
	var required: Array = params.get("requiredFlags", [FLAG_TALKED, FLAG_MAP_INSPECTED, FLAG_BUILDING_ENTERED])
	var supplied: Dictionary = _supplied_flags(payload)
	var missing: Array = []
	var labels := {
		FLAG_TALKED: "与引导员交谈",
		FLAG_MAP_INSPECTED: "查看地图碑",
		FLAG_BUILDING_ENTERED: "进入任一建筑"
	}
	for flag in required:
		var key := str(flag)
		if not bool(supplied.get(key, false)):
			missing.append(str(labels.get(key, key)))
	if missing.is_empty():
		return {"ok": true, "degraded": false, "feedback": "基础循环已完成：交谈、看图、进入建筑三步都已走完。", "evidence": {"flags": supplied.duplicate()}}
	return {"ok": false, "degraded": false, "feedback": "基础循环尚未走完：" + "、".join(missing), "evidence": {"missing": missing}}

static func _validate_extension_marker(params: Dictionary, payload: Dictionary) -> Dictionary:
	var supplied: Dictionary = _supplied_flags(payload)
	if bool(supplied.get(FLAG_EXTENSION_MARKER, false)):
		return {"ok": true, "degraded": false, "feedback": "已到达扩展台地标记。", "evidence": {"flag": FLAG_EXTENSION_MARKER}}
	return {"ok": false, "degraded": false, "feedback": "尚未到达扩展地块标记，请先走到东侧扩展台地。", "evidence": {}}

static func _validate_sort(params: Dictionary, payload: Dictionary) -> Dictionary:
	var answer: Dictionary = params.get("answer", {})
	var assignments: Dictionary = payload.get("assignments", {})
	if answer.is_empty():
		# 无标准答案时不做对错判定：提交即视为完成（数据驱动的保守降级）。
		return {"ok": true, "degraded": true, "feedback": "已提交分拣结果（本活动未提供标准答案，按记录入账）。", "evidence": {"assignments": assignments.duplicate()}}
	var wrong: Array = []
	for item_id in answer:
		var expected := str(answer[item_id])
		var actual := str(assignments.get(str(item_id), ""))
		if actual != expected:
			wrong.append(str(item_id))
	if wrong.is_empty():
		if params.get("matching", false):
			return {"ok": true, "feedback": "每条线索都找到了对应的搭档。", "evidence": {"assignments": assignments.duplicate()}}
		var feedback := "顺序正确。每一步的结果都能接上下一步。" if params.has("reasons") else "分拣全部正确。"
		return {"ok": true, "degraded": false, "feedback": feedback, "evidence": {"assignments": assignments.duplicate()}}
	if params.get("matching", false):
		var clue := str(params.get("clues", {}).get(wrong[0], "检查两边是否都满足同一条件。"))
		var number := 1 + (params.cards as Array).find_custom(func(card): return str(card.id) == wrong[0])
		return {"ok": false, "feedback": "看看第 %d 对。%s" % [number,clue], "evidence": {"wrong": wrong}}
	if params.has("reasons"):
		var reasons: Array = params.reasons
		for i in reasons.size():
			if wrong.has(answer.find_key("position-%d" % (i + 1))):
				return {"ok": false, "feedback": "从第 %d 步重新核对。%s" % [i + 1, reasons[i]], "evidence": {"wrong": wrong}}
	return {"ok": false, "degraded": false,
		"feedback": "仍有 %d 张卡片需要调整。%s" % [wrong.size(), str(params.get("feedback", "请回看本课的分类依据。"))],
		"evidence": {"wrong": wrong}}

static func _validate_rhythm(params: Dictionary, payload: Dictionary) -> Dictionary:
	var pattern: Variant = params.get("beats")
	var hits: Variant = payload.get("hits")
	var parts := int(params.get("subdivisions", 0))
	if not pattern is Array or parts not in [1, 2] or pattern.size() != 4 * parts or not hits is Array or hits.size() != pattern.size() or payload.get("heard") != true:
		return {"ok": false, "code": "incomplete", "feedback": "先听完整一小节，再排入鼓点。", "evidence": {}}
	for i in pattern.size():
		if (pattern[i] != 0 and pattern[i] != 1) or hits[i] != pattern[i]:
			var beat := 1 + floori(float(i) / parts)
			return {"ok": false, "feedback": "再听第 %d 拍。辨认鼓声落下的时刻，留意空格也占时间。" % beat, "evidence": {"firstMismatch": i}}
	var summary := "四拍里有 %d 次起音，停顿也保持原来的速度。" % hits.count(1)
	return {"ok": true, "feedback": "你的鼓点和停顿都与示范一致。", "evidence": {"hits": hits.duplicate(), "readingSummary": summary}}

static func matches_turn(turn: Dictionary, choice: Variant) -> bool:
	var options: Variant = turn.get("options")
	return options is Array and options.size() >= 2 and typeof(choice) in [TYPE_INT, TYPE_FLOAT] \
		and choice >= 0 and choice < options.size() and choice == floor(choice) and choice == turn.get("answer", -1)

static func _validate_field_rounds(params: Dictionary, payload: Dictionary) -> Dictionary:
	var turns: Array = params.get("turns", [])
	var choices: Variant = payload.get("choices", [])
	if turns.is_empty() or not choices is Array or choices.size() != turns.size():
		return {"ok": false, "degraded": false, "feedback": "请完成每一轮现场回应后再提交。", "evidence": {}}
	var wrong: Array = []
	for index in turns.size():
		var turn = turns[index]
		if not turn is Dictionary or not matches_turn(turn, choices[index]):
			wrong.append(index)
	if wrong.is_empty():
		var corrected: Array = []
		if payload.get("correctedTurns") is Array:
			for i in turns.size():
				if payload.correctedTurns.has(i):
					corrected.append(i)
		return {"ok": true, "degraded": false, "feedback": str(turns.back().why),
			"evidence": {"choices": choices.duplicate(), "correctedTurns": corrected, "readingSummary": str(turns.back().why)}}
	var first = turns[wrong[0]] if turns[wrong[0]] is Dictionary else {}
	return {"ok": false, "degraded": false,
		"feedback": str(first.get("why", "回看这一轮的条件和上一轮记录，再选择回应。")),
		"evidence": {"wrongTurns": wrong, "choices": choices}}

static func _validate_numeric(params: Dictionary, payload: Dictionary) -> Dictionary:
	if not params.has("target"):
		return {"ok": true, "degraded": true, "feedback": "已提交数值（本活动未提供目标值，按记录入账）。", "evidence": {"value": payload.get("value", null)}}
	var target := float(params.get("target", 0.0))
	var tolerance := float(params.get("tolerance", 0.01))
	var value := float(payload.get("value", 0.0))
	if absf(value - target) <= tolerance:
		return {"ok": true, "degraded": false, "feedback": "数值正确：%g。" % value, "evidence": {"value": value, "target": target}}
	return {"ok": false, "degraded": false, "feedback": "数值 %g 与目标 %g 不符，请再核对。" % [value, target], "evidence": {"value": value, "target": target}}

static func _validate_choice(params: Dictionary, payload: Dictionary) -> Dictionary:
	var options: Array = params.get("options", [])
	var choice_id := str(payload.get("choiceId", ""))
	if options.is_empty():
		return {"ok": true, "degraded": true, "feedback": "已选择（本活动未提供选项答案，按记录入账）。", "evidence": {"choiceId": choice_id}}
	for option_value in options:
		if typeof(option_value) != TYPE_DICTIONARY:
			continue
		var option: Dictionary = option_value
		if str(option.get("id", "")) == choice_id:
			if bool(option.get("correct", false)):
				return {"ok": true, "degraded": false, "feedback": str(option.get("text", "选择正确。")), "evidence": {"choiceId": choice_id}}
			return {"ok": false, "degraded": false, "feedback": str(option.get("text", "这个选择不对，再想想。")), "evidence": {"choiceId": choice_id}}
	return {"ok": false, "degraded": false, "feedback": "请先选择一个选项。", "evidence": {}}

## 解析活动绑定的知识槽探针（probe.prompt/options/answer/success/failure）。
## 查找顺序：活动 slotId/key → interactableId 关联知识槽 → interactable.extensions.probe。
static func resolve_slot_probe(activity: Dictionary) -> Dictionary:
	var interactable_id := str(activity.get("interactableId", ""))
	var slot_id := str(activity.get("slotId", activity.get("knowledgeSlotKey", "")))
	var slot: Dictionary = {}
	if slot_id != "":
		slot = WorldAdapter.get_knowledge_slot(slot_id)
	if slot.is_empty() and interactable_id != "":
		slot = WorldAdapter.get_knowledge_slot(interactable_id)
	var probe: Dictionary = slot.get("probe", {})
	if probe.is_empty() and interactable_id != "":
		var interactable := WorldAdapter.get_interactable(interactable_id)
		var extensions: Dictionary = interactable.get("extensions", {})
		probe = extensions.get("probe", {})
	return probe

static func _validate_slot_probe(activity: Dictionary, payload: Dictionary) -> Dictionary:
	var probe := resolve_slot_probe(activity)
	var options: Array = probe.get("options", [])
	if options.is_empty():
		return {"ok": true, "degraded": true, "feedback": "本槽位未提供探针选项，按记录入账。", "evidence": {"activityId": str(activity.get("activityId", ""))}}
	var choice_id := str(payload.get("choiceId", ""))
	var choice_index := int(payload.get("choiceIndex", int(choice_id) if choice_id.is_valid_int() else -1))
	var answer_index := int(probe.get("answer", 0))
	var success_text := str(probe.get("success", "选择正确。"))
	var failure_text := str(probe.get("failure", "这个选择不对，再想想。"))
	if choice_index < 0:
		return {"ok": false, "degraded": false, "feedback": "请先选择一个选项。", "evidence": {}}
	if choice_index == answer_index:
		return {"ok": true, "degraded": false, "feedback": success_text, "evidence": {"choiceIndex": choice_index, "answer": answer_index}}
	return {"ok": false, "degraded": false, "feedback": failure_text, "evidence": {"choiceIndex": choice_index, "answer": answer_index}}
