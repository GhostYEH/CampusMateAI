class_name LessonSpec
extends RefCounted
## LessonSpec — teaching-lesson/1.0 的运行时只读视图。
## 不做教学判断，只负责把课程包 JSON 投影成 Director / LessonRuntime 可消费的结构。

var data: Dictionary = {}
var lesson_id := ""
var world_id := ""
var title := ""
var subtitle := ""
var npc_id := ""
var quest_id := ""
var estimated_minutes := 0
var knowledge_point: Dictionary = {}
var station: Dictionary = {}
var steps: Array = []
var activities: Dictionary = {}
var quests: Array = []
var evidence: Dictionary = {}
var provenance: Dictionary = {}

static func from_data(value: Dictionary) -> LessonSpec:
    var spec := LessonSpec.new()
    spec.data = value
    spec.lesson_id = str(value.get("lessonId", ""))
    spec.world_id = str(value.get("worldId", ""))
    spec.title = str(value.get("title", "教学课程"))
    spec.subtitle = str(value.get("subtitle", ""))
    spec.npc_id = str(value.get("npcId", ""))
    spec.quest_id = str(value.get("questId", ""))
    spec.estimated_minutes = int(value.get("estimatedMinutes", 0))
    spec.knowledge_point = value.get("knowledgePoint", {})
    spec.station = value.get("stationBinding", {})
    spec.steps = value.get("steps", [])
    spec.evidence = value.get("evidence", {})
    spec.provenance = value.get("provenance", {})
    spec.quests = value.get("quests", [])
    spec.activities = {}
    for activity_value in value.get("activities", []):
        if typeof(activity_value) == TYPE_DICTIONARY:
            var activity: Dictionary = activity_value
            var activity_id := str(activity.get("activityId", ""))
            if activity_id != "":
                spec.activities[activity_id] = activity
    return spec

func kp_id() -> String:
    return str(knowledge_point.get("id", ""))

func kp_title() -> String:
    return str(knowledge_point.get("title", title))

func step_count() -> int:
    return steps.size()

func step_at(index: int) -> Dictionary:
    if index < 0 or index >= steps.size():
        return {}
    var step_value: Variant = steps[index]
    return step_value if typeof(step_value) == TYPE_DICTIONARY else {}

func kind_at(index: int) -> String:
    return str(step_at(index).get("kind", ""))

func step_id_at(index: int) -> String:
    return str(step_at(index).get("stepId", ""))

func index_of_kind(kind: String) -> int:
    for i in steps.size():
        if str(step_at(i).get("kind", "")) == kind:
            return i
    return -1

func has_kind(kind: String) -> bool:
    return index_of_kind(kind) >= 0

func get_activity(activity_id: String) -> Dictionary:
    return activities.get(activity_id, {})

func station_activity_id() -> String:
    return str(station.get("lessonActivityId", ""))

func station_interactable_id() -> String:
    return str(station.get("interactableId", ""))

func world_activity_id() -> String:
    return str(station.get("worldActivityId", ""))

func station_name() -> String:
    return str(station.get("stationName", "教学设备"))

func check_activity_id() -> String:
    var index := index_of_kind(TeachingContract.STEP_CHECK)
    return str(step_at(index).get("activityId", ""))

func application_activity_id() -> String:
    var index := index_of_kind(TeachingContract.STEP_APPLICATION)
    return str(step_at(index).get("activityId", ""))

func activity_ids() -> Array:
    var ids: Array = []
    for step_value in steps:
        if typeof(step_value) != TYPE_DICTIONARY:
            continue
        var activity_id := str(step_value.get("activityId", ""))
        if activity_id != "" and not ids.has(activity_id):
            ids.append(activity_id)
    return ids

func is_llm_generated() -> bool:
    return bool(provenance.get("llmGenerated", false))

func provenance_text() -> String:
    if is_llm_generated():
        return "LLM 生成课程"
    return "确定性测试数据（非 LLM 生成）"
