class_name LessonCompiler
extends RefCounted
## LessonCompiler — 课程包缺失时的确定性回退编译器（Agent A）。
## 从当前 RuntimeBundle（WorldAdapter）读取 NPC / 任务 / 活动 / 知识点槽 / 学习映射，
## 确定性组装一节 4–6 步的课；脚本内不写死任何课程事实文本（公式、知识点正文、选项文案），
## 所有文案只引用 Bundle 数据字段。返回空字典表示数据不足，由 Director 回退普通对话。

static func for_npc(npc_id: String) -> Dictionary:
    if npc_id == "":
        push_warning("[LessonCompiler] 缺少 npcId，无法编译回退课")
        return {}
    var wa := _wa()
    if wa == null:
        push_warning("[LessonCompiler] WorldAdapter 不可用，无法编译回退课: " + npc_id)
        return {}
    var npc: Dictionary = wa.get_npc(npc_id)
    if npc.is_empty():
        push_warning("[LessonCompiler] 世界内未找到 NPC: " + npc_id)
        return {}

    var world_id := str(wa.get_world_id())
    var npc_activities := _npc_activities(wa, npc_id)
    var npc_quest_ids: Array = _str_list(npc.get("questIds", []))
    var mappings := _mappings_for(wa, npc_id, npc_quest_ids, npc_activities)

    var kp_id := _first_kp_id(npc_activities, mappings)
    var kp_title := _kp_title(npc)
    var kp_summary := _kp_summary(npc, npc_activities, mappings)

    var choice_activity := _find_choice_activity(npc_activities)
    var probe_slot := _find_probe_slot(wa, mappings)
    if choice_activity.is_empty() and probe_slot.is_empty():
        push_warning("[LessonCompiler] %s：无 choice 活动且世界无可用 slot-probe 探针，无法组装理解检查，回退普通对话" % npc_id)
        return {}

    var activities: Array = []
    var check_activity_id := ""
    var check_step := {}

    if not choice_activity.is_empty():
        check_activity_id = str(choice_activity.get("activityId", ""))
        activities.append(choice_activity.duplicate(true))
        var choice_params: Dictionary = choice_activity.get("interaction", {}).get("params", {})
        check_step = {
            "stepId": "compiled-check",
            "kind": TeachingContract.STEP_CHECK,
            "title": "理解检查",
            "speaker": str(npc.get("name", "")),
            "activityId": check_activity_id,
            "prompt": str(choice_params.get("prompt", choice_activity.get("title", ""))),
            "hints": []
        }
    else:
        var compiled_check := _build_probe_check(npc_id, probe_slot, kp_id)
        check_activity_id = str(compiled_check.get("activityId", ""))
        activities.append(compiled_check)
        var probe: Dictionary = probe_slot.get("probe", {})
        check_step = {
            "stepId": "compiled-check",
            "kind": TeachingContract.STEP_CHECK,
            "title": "理解检查",
            "speaker": str(npc.get("name", "")),
            "activityId": check_activity_id,
            "prompt": str(probe.get("prompt", "")),
            "hints": _non_empty([str(probe.get("failure", ""))])
        }

    # 实践环节：仅当存在与该 NPC 任务 / 学习映射绑定的设备与活动时才加入。
    var station := _resolve_station(wa, npc_activities, mappings)
    var steps: Array = []
    steps.append(_build_intro(wa, npc, npc_quest_ids))
    steps.append(_build_concept(npc, npc_activities, kp_summary))
    steps.append(check_step)
    var has_application := false
    if not station.is_empty():
        var world_activity_id := str(station.get("worldActivityId", ""))
        var world_activity: Dictionary = wa.get_activity(world_activity_id)
        if not world_activity.is_empty():
            activities.append(world_activity.duplicate(true))
        var apply_pages := _non_empty([str(world_activity.get("purpose", ""))])
        steps.append({
            "stepId": "compiled-apply",
            "kind": TeachingContract.STEP_APPLICATION,
            "title": "场景实践",
            "speaker": str(npc.get("name", "")),
            "pages": apply_pages,
            "activityId": world_activity_id,
            "guidance": "按 E 离开对话，沿指引前往对应设备完成操作。"
        })
        has_application = true
    steps.append(_build_summary(kp_summary, npc_activities))

    var lesson_id := "lesson.compiled." + npc_id
    var title := kp_title if kp_title != "" else str(npc.get("name", "教学环节"))
    var subtitle := str(npc.get("role", ""))
    var quest_id := str(npc_quest_ids[0]) if not npc_quest_ids.is_empty() else ""

    var lesson := {
        "schemaVersion": TeachingContract.SCHEMA_VERSION,
        "lessonId": lesson_id,
        "worldId": world_id,
        "title": title,
        "subtitle": subtitle,
        "knowledgePoint": {"id": kp_id, "title": kp_title, "summary": kp_summary},
        "npcId": npc_id,
        "questId": quest_id,
        "estimatedMinutes": 5,
        "steps": steps,
        "activities": activities,
        "quests": [],
        "evidence": {},
        "provenance": {
            "mode": "compiled-fallback",
            "llmGenerated": false,
            "source": "runtime-bundle",
            "worldId": world_id,
            "npcId": npc_id
        }
    }
    if has_application:
        lesson["stationBinding"] = station
    return lesson

static func _wa() -> Node:
    var loop := Engine.get_main_loop()
    if loop == null:
        return null
    var root: Node = loop.root
    if root == null:
        return null
    return root.get_node_or_null("WorldAdapter")

# —— 数据收集 ——

static func _npc_activities(wa: Node, npc_id: String) -> Array:
    var result: Array = []
    for activity_value in wa.get_activities():
        if typeof(activity_value) != TYPE_DICTIONARY:
            continue
        var activity: Dictionary = activity_value
        if str(activity.get("npcId", "")) == npc_id:
            result.append(activity)
            continue
        var interaction: Dictionary = activity.get("interaction", {})
        if str(interaction.get("npcId", "")) == npc_id:
            result.append(activity)
    return result

static func _mappings_for(wa: Node, npc_id: String, quest_ids: Array, npc_activities: Array) -> Array:
    var activity_ids: Array = []
    for activity in npc_activities:
        activity_ids.append(str(activity.get("activityId", "")))
    var result: Array = []
    for mapping_value in wa.spec.get("learningMappings", []):
        if typeof(mapping_value) != TYPE_DICTIONARY:
            continue
        var mapping: Dictionary = mapping_value
        var hit := str(npc_id) in _str_list(mapping.get("npcIds", []))
        if not hit:
            for quest_id in _str_list(mapping.get("questIds", [])):
                if quest_ids.has(quest_id):
                    hit = true
        if not hit:
            for activity_id in _str_list(mapping.get("activityIds", [])):
                if activity_ids.has(activity_id):
                    hit = true
        if hit:
            result.append(mapping)
    return result

static func _first_kp_id(activities: Array, mappings: Array) -> String:
    for activity in activities:
        var ids := _str_list(activity.get("knowledgePointIds", []))
        if not ids.is_empty():
            return str(ids[0])
    for mapping in mappings:
        var ids := _str_list(mapping.get("knowledgePointIds", []))
        if not ids.is_empty():
            return str(ids[0])
    return ""

static func _kp_title(npc: Dictionary) -> String:
    var topics := _str_list(npc.get("dialogueTopics", []))
    if not topics.is_empty():
        return str(topics[0])
    return str(npc.get("title", npc.get("role", "")))

static func _kp_summary(npc: Dictionary, activities: Array, mappings: Array) -> String:
    for mapping in mappings:
        var summary := str(mapping.get("objectiveSummary", ""))
        if summary.strip_edges() != "":
            return summary
    for activity in activities:
        var purpose := str(activity.get("purpose", ""))
        if purpose.strip_edges() != "":
            return purpose
    var barks := _str_list(npc.get("barks", []))
    if not barks.is_empty():
        return str(barks[0])
    return ""

static func _find_choice_activity(activities: Array) -> Dictionary:
    for activity in activities:
        var interaction: Dictionary = activity.get("interaction", {})
        if str(interaction.get("validator", "")) == "choice":
            return activity
        var params: Dictionary = interaction.get("params", {})
        if not _str_list(params.get("options", [])).is_empty():
            return activity
    return {}

static func _find_probe_slot(wa: Node, mappings: Array) -> Dictionary:
    for mapping in mappings:
        for interactable_id in _str_list(mapping.get("interactableIds", [])):
            for slot_value in wa.spec.get("extensions", {}).get("knowledgeSlots", []):
                if typeof(slot_value) != TYPE_DICTIONARY:
                    continue
                var slot: Dictionary = slot_value
                if str(slot.get("consoleInteractableId", "")) == interactable_id:
                    return slot
    for slot_value in wa.spec.get("extensions", {}).get("knowledgeSlots", []):
        if typeof(slot_value) != TYPE_DICTIONARY:
            continue
        var slot: Dictionary = slot_value
        var probe: Dictionary = slot.get("probe", {})
        if not _str_list(probe.get("options", [])).is_empty():
            return slot
    return {}

# —— 组装 ——

static func _build_probe_check(npc_id: String, slot: Dictionary, kp_id: String) -> Dictionary:
    var probe: Dictionary = slot.get("probe", {})
    var raw_options := _str_list(probe.get("options", []))
    var answer_idx := int(probe.get("answer", 0))
    var options: Array = []
    for i in raw_options.size():
        var is_correct := i == answer_idx
        options.append({
            "id": str(i),
            "text": str(raw_options[i]),
            "correct": is_correct,
            "diagnosis": str(probe.get("failure", "")),
            "remedy": ""
        })
    var short_id := npc_id.trim_prefix("npc.")
    var activity_id := "act.compiled." + short_id + "-check"
    return {
        "activityId": activity_id,
        "title": "理解检查 · " + str(slot.get("label", "")),
        "type": "choice",
        "knowledgePointId": kp_id,
        "interaction": {
            "type": "choice",
            "validator": "choice",
            "params": {
                "options": options,
                "success": str(probe.get("success", "")),
                "failure": str(probe.get("failure", ""))
            }
        },
        "evidence": {
            "evidenceId": "ev.compiled." + short_id + "-check",
            "rubric": [
                {"id": "accuracy", "label": "理解检查答对", "weight": 2},
                {"id": "independence", "label": "首次作答即正确", "weight": 1},
                {"id": "hintEconomy", "label": "未使用提示", "weight": 1}
            ]
        }
    }

static func _resolve_station(wa: Node, activities: Array, mappings: Array) -> Dictionary:
    for mapping in mappings:
        var interactable_ids := _str_list(mapping.get("interactableIds", []))
        var activity_ids := _str_list(mapping.get("activityIds", []))
        if interactable_ids.is_empty() or activity_ids.is_empty():
            continue
        var interactable_id := str(interactable_ids[0])
        var world_activity_id := str(activity_ids[0])
        var interactable: Dictionary = wa.get_interactable(interactable_id)
        var station_name := str(interactable.get("name", interactable.get("displayName", "")))
        if station_name.strip_edges() == "":
            station_name = "教学设备"
        return {
            "interactableId": interactable_id,
            "worldActivityId": world_activity_id,
            "lessonActivityId": world_activity_id,
            "stationName": station_name,
            "promptReady": "E 进入实践设备",
            "promptLocked": "设备待机 · 先完成课堂理解检查",
            "promptDone": "实践已完成 · 回教师处听总结",
            "promptReview": "E 复习实践设备"
        }
    return {}

static func _build_intro(wa: Node, npc: Dictionary, quest_ids: Array) -> Dictionary:
    var intro := str(npc.get("extensions", {}).get("intro", ""))
    var barks := _str_list(npc.get("barks", []))
    var first_bark := str(barks[0]) if not barks.is_empty() else ""
    var pages := _non_empty([intro, first_bark])
    var objectives: Array = []
    for quest_id in quest_ids:
        var quest: Dictionary = wa.get_quest(str(quest_id))
        var completion := str(quest.get("completion", ""))
        if completion.strip_edges() != "":
            objectives.append(completion)
    for topic in _str_list(npc.get("dialogueTopics", [])):
        if not objectives.has(str(topic)):
            objectives.append(str(topic))
    return {
        "stepId": "compiled-intro",
        "kind": TeachingContract.STEP_INTRO,
        "title": "开场",
        "speaker": str(npc.get("name", "")),
        "pages": pages,
        "objectives": objectives
    }

static func _build_concept(npc: Dictionary, activities: Array, kp_summary: String) -> Dictionary:
    var pages := _non_empty([kp_summary])
    var purpose := ""
    for activity in activities:
        var candidate := str(activity.get("purpose", ""))
        if candidate.strip_edges() != "":
            purpose = candidate
            break
    if purpose.strip_edges() != "":
        pages.append(purpose)
    var key_terms: Array = []
    var def_text := purpose if purpose.strip_edges() != "" else str(npc.get("role", ""))
    for topic in _str_list(npc.get("dialogueTopics", [])):
        key_terms.append({"term": str(topic), "def": def_text})
    return {
        "stepId": "compiled-concept",
        "kind": TeachingContract.STEP_CONCEPT,
        "title": "核心概念",
        "speaker": str(npc.get("name", "")),
        "pages": pages,
        "keyTerms": key_terms
    }

static func _build_summary(kp_summary: String, activities: Array) -> Dictionary:
    var points := _non_empty([kp_summary])
    for activity in activities:
        var note := str(activity.get("note", activity.get("purpose", "")))
        if note.strip_edges() != "" and not points.has(note):
            points.append(note)
    return {
        "stepId": "compiled-summary",
        "kind": TeachingContract.STEP_SUMMARY,
        "title": "本节总结",
        "speaker": "",
        "points": points
    }

# —— 小工具 ——

static func _str_list(value: Variant) -> Array:
    var result: Array = []
    if typeof(value) != TYPE_ARRAY:
        return result
    for item in value:
        var text := str(item)
        if text.strip_edges() != "":
            result.append(text)
    return result

static func _non_empty(items: Array) -> Array:
    var result: Array = []
    for item in items:
        var text := str(item)
        if text.strip_edges() != "" and not result.has(text):
            result.append(text)
    return result
