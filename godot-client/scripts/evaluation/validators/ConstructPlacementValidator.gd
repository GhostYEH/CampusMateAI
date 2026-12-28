class_name ConstructPlacementValidator
extends RefCounted
## ConstructPlacementValidator — Construction 类活动（把 token 放到目标槽位）。
## 数据合同（activity.interaction.params）：
##   slots[]: {slotId, kind, label, angle, pos[2], target[3]}
##   tokens[]: {tokenId, label, kind}
##   requiredKind: 应放置的 token 类型；requiredSlotKind: 目标槽位类型；requiredCount
## payload: {placements: {slotId: tokenId}}
## 文案优先取 activity.failureModes[code]；缺省给结构性通用建议，不写死课程事实。
## 返回统一合同：{ok, code, degraded, feedback, diagnosis, remedy, evidence, validator}

const VALIDATOR := "construct.placement"

static func validate(params: Dictionary, payload: Variant, activity: Dictionary = {}) -> Dictionary:
    if typeof(params) != TYPE_DICTIONARY:
        return EvaluationContract.malformed(VALIDATOR, "活动参数缺失，无法判定摆放结果。")

    var slots: Array = EvaluationContract.as_array(params.get("slots", []))
    var tokens: Array = EvaluationContract.as_array(params.get("tokens", []))
    var required_kind := str(params.get("requiredKind", ""))
    var required_slot_kind := str(params.get("requiredSlotKind", params.get("slotKind", "sp3")))
    var required_count := int(params.get("requiredCount", 0))
    var modes := EvaluationContract.failure_modes_of(activity)

    if typeof(payload) != TYPE_DICTIONARY:
        return _fail("malformed", modes, "提交内容格式不正确。", "提交的摆放结果不是有效结构。", "点「重置」后重新摆放。", {})

    var slot_index := _index_by(slots, "slotId")
    var token_index := _index_by(tokens, "tokenId")
    var placements: Dictionary = EvaluationContract.as_dict(payload.get("placements", {}))

    var wrong_slots: Array = []
    var illegal_tokens: Array = []
    var illegal_slot_ids: Array = []
    var invalid_refs: Array = []
    var duplicate_tokens: Array = []
    var correct_slots: Array = []
    var used_tokens: Dictionary = {}

    for slot_id_value in placements:
        var slot_id := str(slot_id_value)
        var token_id := str(placements[slot_id_value])
        if not slot_index.has(slot_id) or not token_index.has(token_id):
            invalid_refs.append(slot_id)
            continue
        if used_tokens.has(token_id):
            duplicate_tokens.append(token_id)
            invalid_refs.append(slot_id)
            continue
        used_tokens[token_id] = slot_id
        var slot: Dictionary = slot_index[slot_id]
        var token: Dictionary = token_index[token_id]
        var token_ok := required_kind == "" or str(token.get("kind", "")) == required_kind
        var slot_ok := str(slot.get("kind", "")) == required_slot_kind
        if not token_ok:
            illegal_tokens.append(token_id)
            illegal_slot_ids.append(slot_id)
            continue
        if not slot_ok:
            wrong_slots.append(slot_id)
            continue
        correct_slots.append(slot_id)

    var missing_slots: Array = []
    for slot_value in slots:
        if typeof(slot_value) != TYPE_DICTIONARY:
            continue
        var slot: Dictionary = slot_value
        if str(slot.get("kind", "")) != required_slot_kind:
            continue
        var slot_id := str(slot.get("slotId", ""))
        var token_id := str(placements.get(slot_id, ""))
        if token_id == "" or wrong_slots.has(slot_id) or illegal_slot_ids.has(slot_id):
            missing_slots.append(slot_id)
            continue
        if not token_index.has(token_id) or str(token_index[token_id].get("kind", "")) != required_kind:
            missing_slots.append(slot_id)

    var required_slot_count := 0
    for slot_value in slots:
        if typeof(slot_value) == TYPE_DICTIONARY and str((slot_value as Dictionary).get("kind", "")) == required_slot_kind:
            required_slot_count += 1
    if required_count <= 0:
        required_count = required_slot_count

    var evidence := {
        "placements": placements.duplicate(true),
        "wrongSlots": wrong_slots,
        "illegalTokens": illegal_tokens,
        "illegalSlots": illegal_slot_ids,
        "missingSlots": missing_slots,
        "invalidRefs": invalid_refs,
        "duplicateTokens": duplicate_tokens,
        "correctSlots": correct_slots,
        "placedRequired": correct_slots.size(),
        "requiredCount": required_count
    }

    if not invalid_refs.is_empty():
        if not duplicate_tokens.is_empty():
            return _fail("duplicate-token", modes, "同一个 token 被重复摆放。", "", "", evidence)
        return _fail("invalid-ref", modes, "槽位或 token 引用无效，已阻止提交。", "", "", evidence)
    if not illegal_tokens.is_empty():
        return _fail("illegal-token", modes, "有不符合要求类型的 token 被放入构型。", "", "", evidence)
    if not wrong_slots.is_empty():
        return _fail("wrong-slot", modes, "有 token 放到了类型不匹配的槽位。", "", "", evidence)
    if not missing_slots.is_empty():
        if correct_slots.is_empty():
            return _fail("incomplete", modes, "还有要求的槽位没有放置 token。", "", "", evidence)
        return _fail("partial-placement", modes, "部分槽位放置正确，仍有槽位需要调整。", "", "", evidence)
    return EvaluationContract.result(
        true, "correct", false, "构型摆放正确。", "摆放与要求的槽位类型、数量一致。", "", evidence, VALIDATOR
    )

static func _fail(code: String, modes: Array, feedback: String, diagnosis: String, remedy: String, evidence: Dictionary) -> Dictionary:
    var mode := EvaluationContract.failure_mode(modes, code)
    var diag := str(mode.get("diagnosis", diagnosis))
    var rem := str(mode.get("remedy", remedy))
    var fb := str(mode.get("feedback", feedback))
    if diag == "":
        diag = _generic_diagnosis(code)
    if rem == "":
        rem = _generic_remedy(code)
    return EvaluationContract.result(false, code, false, fb, diag, rem, evidence, VALIDATOR)

static func _generic_diagnosis(code: String) -> String:
    match code:
        "invalid-ref":
            return "界面状态异常：有 token 指向了不存在的槽位。"
        "duplicate-token":
            return "同一个 token 被放到了多个槽位。"
        "illegal-token":
            return "托盘里有不属于本构型要求类型的 token。"
        "wrong-slot":
            return "有 token 放到了类型不匹配的槽位。"
        "incomplete":
            return "还有要求的槽位没有放置 token。"
        "partial-placement":
            return "部分槽位放置正确，仍有槽位需要调整。"
        "malformed":
            return "提交的摆放结果不是有效结构。"
    return "摆放结果未达到判定条件。"

static func _generic_remedy(code: String) -> String:
    match code:
        "invalid-ref", "malformed":
            return "点「重置」后重新摆放。"
        "duplicate-token":
            return "每个目标槽位各放一个不同的 token。"
        "illegal-token":
            return "把不符合要求的 token 放回托盘，只保留要求类型的 token。"
        "wrong-slot":
            return "对照槽位标注的类型，把 token 移到匹配的槽位。"
        "incomplete":
            return "检查哪个目标槽位仍是空的。"
        "partial-placement":
            return "对照诊断列出的槽位逐一检查。"
    return "回看示例中的摆放条件，再调整一次。"

static func _index_by(items: Array, key: String) -> Dictionary:
    var result: Dictionary = {}
    for value in items:
        if typeof(value) != TYPE_DICTIONARY:
            continue
        var item: Dictionary = value
        var id := str(item.get(key, ""))
        if id != "":
            result[id] = item
    return result
