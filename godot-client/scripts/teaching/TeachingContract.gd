class_name TeachingContract
extends RefCounted
## TeachingContract — 教学课程包（teaching-lesson/1.0）的静态合同与校验。
## 只描述数据结构，不承载任何具体课程内容；课程内容全部来自 data/lessons/*.json。

const SCHEMA_VERSION := "teaching-lesson/1.0"
const LESSON_DIR := "res://data/lessons/"

const STEP_INTRO := "introduction"
const STEP_CONCEPT := "concept"
const STEP_EXPLAIN := "explanation"
const STEP_EXPLANATION := "explanation"
const STEP_EXAMPLE := "worked_example"
const STEP_CHECK := "knowledge_check"
const STEP_APPLICATION := "application"
const STEP_SUMMARY := "summary"

const STEP_ORDER := [
    STEP_INTRO, STEP_CONCEPT, STEP_EXPLAIN, STEP_EXAMPLE,
    STEP_CHECK, STEP_APPLICATION, STEP_SUMMARY
]

const STEP_LABELS := {
    STEP_INTRO: "开场",
    STEP_CONCEPT: "概念",
    STEP_EXPLAIN: "原理",
    STEP_EXAMPLE: "示例",
    STEP_CHECK: "检查",
    STEP_APPLICATION: "实践",
    STEP_SUMMARY: "总结"
}

const PROGRESS_PREFIX := "teach.progress."
const ACTIVE_FLAG := "teach.active"

## 语料级校验：只检查运行时真正依赖的字段，不引入新的 Schema 体系。
static func validate_lesson(data: Dictionary) -> Array:
    var errors: Array = []
    if typeof(data) != TYPE_DICTIONARY or data.is_empty():
        errors.append("lesson 数据为空或不是对象")
        return errors
    for key in ["lessonId", "worldId", "title", "npcId", "steps"]:
        if not data.has(key) or str(data.get(key, "")) == "":
            errors.append("缺少字段: " + key)
    if str(data.get("schemaVersion", "")) != SCHEMA_VERSION:
        errors.append("schemaVersion 不是 %s" % SCHEMA_VERSION)
    var steps: Array = data.get("steps", [])
    if typeof(steps) != TYPE_ARRAY or steps.is_empty():
        errors.append("steps 不是非空数组")
        return errors
    var seen: Dictionary = {}
    for step_value in steps:
        if typeof(step_value) != TYPE_DICTIONARY:
            errors.append("step 不是对象")
            continue
        var step: Dictionary = step_value
        var sid := str(step.get("stepId", ""))
        var kind := str(step.get("kind", ""))
        if sid == "":
            errors.append("step 缺少 stepId")
        if seen.has(sid):
            errors.append("stepId 重复: " + sid)
        seen[sid] = true
        if not STEP_ORDER.has(kind):
            errors.append("未知 step kind: " + kind)
        if kind == STEP_CHECK and str(step.get("activityId", "")) == "":
            errors.append("knowledge_check 缺少 activityId: " + sid)
        if kind == STEP_APPLICATION and str(step.get("activityId", "")) == "":
            errors.append("application 缺少 activityId: " + sid)
    var activities: Array = data.get("activities", [])
    if typeof(activities) == TYPE_ARRAY:
        for activity_value in activities:
            if typeof(activity_value) != TYPE_DICTIONARY:
                errors.append("activity 不是对象")
                continue
            var activity: Dictionary = activity_value
            if str(activity.get("activityId", "")) == "":
                errors.append("activity 缺少 activityId")
            var interaction: Dictionary = activity.get("interaction", {})
            if str(interaction.get("validator", "")) == "":
                errors.append("activity 缺少 interaction.validator: " + str(activity.get("activityId", "")))
    var station: Dictionary = data.get("stationBinding", {})
    if not station.is_empty():
        if str(station.get("interactableId", "")) == "":
            errors.append("stationBinding 缺少 interactableId")
        if str(station.get("lessonActivityId", "")) == "":
            errors.append("stationBinding 缺少 lessonActivityId")
    var provenance: Dictionary = data.get("provenance", {})
    if provenance.is_empty():
        errors.append("缺少 provenance（必须标明是否 LLM 生成）")
    return errors

## 把 step 的可读段落统一成字符串数组；不同 kind 允许不同字段。
static func step_pages(step: Dictionary) -> Array:
    var pages: Array = []
    for key in ["pages", "lines", "paragraphs"]:
        if step.has(key) and typeof(step[key]) == TYPE_ARRAY:
            for item in step[key]:
                var text := str(item)
                if text.strip_edges() != "":
                    pages.append(text)
            if not pages.is_empty():
                return pages
    if step.has("points") and typeof(step["points"]) == TYPE_ARRAY:
        for item in step["points"]:
            pages.append("· " + str(item))
    return pages

static func stage_label(kind: String) -> String:
    return str(STEP_LABELS.get(kind, kind))
