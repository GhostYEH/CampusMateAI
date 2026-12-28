class_name LessonRuntime
extends RefCounted
## LessonRuntime — 单节课的纯状态机（无 UI、无场景依赖）。
## 负责：步骤/段落推进、理解检查计次、提示阶梯、实践门槛、进度序列化。
## 教学判定交给 CheckEvaluator；场景活动判定交给 ActivityEvaluation。

signal stage_changed(step_index: int, step: Dictionary)
signal check_evaluated(result: Dictionary)
signal hint_released(hint: Dictionary)
signal application_unlocked(step: Dictionary)
signal completed(summary: Dictionary)

var spec: LessonSpec
var step_index := 0
var page_index := 0
var stage := ""
var check_attempts := 0
var hints_used := 0
var hint_level := 0
var check_passed := false
var application_done := false
var completed_flag := false
var started_at := 0
var evidence_ids: Array = []

func setup(lesson: LessonSpec, progress: Dictionary = {}) -> void:
    spec = lesson
    started_at = int(Time.get_unix_time_from_system())
    if typeof(progress) == TYPE_DICTIONARY and not progress.is_empty():
        step_index = clampi(int(progress.get("stepIndex", 0)), 0, maxi(0, spec.step_count() - 1))
        page_index = maxi(0, int(progress.get("pageIndex", 0)))
        stage = str(progress.get("stage", ""))
        check_attempts = int(progress.get("checkAttempts", 0))
        hints_used = int(progress.get("hintsUsed", 0))
        hint_level = int(progress.get("hintLevel", 0))
        check_passed = bool(progress.get("checkPassed", false))
        application_done = bool(progress.get("applicationDone", false))
        completed_flag = bool(progress.get("completed", false))
        evidence_ids = []
        for value in progress.get("evidenceIds", []):
            evidence_ids.append(str(value))
    if stage == "":
        stage = current_kind()

func current_step() -> Dictionary:
    return spec.step_at(step_index)

func current_kind() -> String:
    return str(current_step().get("kind", ""))

func current_title() -> String:
    return str(current_step().get("title", stage))

func pages() -> Array:
    return TeachingContract.step_pages(current_step())

func current_page_text() -> String:
    var items := pages()
    if items.is_empty():
        return ""
    return str(items[clampi(page_index, 0, items.size() - 1)])

func page_count() -> int:
    return maxi(1, pages().size())

func has_more_pages() -> bool:
    return page_index + 1 < pages().size()

func is_last_step() -> bool:
    return step_index >= spec.step_count() - 1

## 返回 true 表示消费了一段文本；false 表示应当进入下一步。
func advance_page() -> bool:
    if has_more_pages():
        page_index += 1
        return true
    return false

## 进入下一步；遇到 application 时停止并广播解锁（由场景层接管）。
func advance() -> bool:
    if is_last_step():
        return false
    var next_index := step_index + 1
    var next_step := spec.step_at(next_index)
    var next_kind := str(next_step.get("kind", ""))
    if next_kind == TeachingContract.STEP_APPLICATION and not application_done:
        step_index = next_index
        page_index = 0
        stage = next_kind
        application_unlocked.emit(next_step)
        stage_changed.emit(step_index, next_step)
        return true
    if next_kind == TeachingContract.STEP_SUMMARY and spec.has_kind(TeachingContract.STEP_APPLICATION) and not application_done:
        return false
    step_index = next_index
    page_index = 0
    stage = next_kind
    stage_changed.emit(step_index, next_step)
    return true

func go_to_kind(kind: String) -> bool:
    var index := spec.index_of_kind(kind)
    if index < 0:
        return false
    step_index = index
    page_index = 0
    stage = kind
    stage_changed.emit(step_index, current_step())
    return true

func submit_check(payload: Dictionary) -> Dictionary:
    var step := current_step()
    var activity := spec.get_activity(str(step.get("activityId", "")))
    var result := CheckEvaluator.evaluate(step, activity, payload, {
        "attempts": check_attempts,
        "lessonId": spec.lesson_id,
        "npcId": spec.npc_id
    })
    check_attempts += 1
    if bool(result.get("ok", false)):
        check_passed = true
    result["attempts"] = check_attempts
    result["hintsUsed"] = hints_used
    check_evaluated.emit(result)
    return result

func request_hint() -> Dictionary:
    var hints: Array = current_step().get("hints", [])
    if hints.is_empty():
        return {"level": hint_level, "text": "本节没有更多提示，请按诊断检查自己的步骤。", "total": 0, "exhausted": true}
    if hint_level >= hints.size():
        return {"level": hint_level, "text": "提示已经全部给出。按提示重做一遍，再提交。", "total": hints.size(), "exhausted": true}
    hint_level += 1
    hints_used += 1
    var hint := {
        "level": hint_level,
        "total": hints.size(),
        "text": str(hints[hint_level - 1]),
        "exhausted": hint_level >= hints.size()
    }
    hint_released.emit(hint)
    return hint

func add_evidence_id(evidence_id: String) -> void:
    if evidence_id != "" and not evidence_ids.has(evidence_id):
        evidence_ids.append(evidence_id)

func mark_application_done(evidence_id: String = "") -> void:
    application_done = true
    add_evidence_id(evidence_id)
    var summary_index := spec.index_of_kind(TeachingContract.STEP_SUMMARY)
    if summary_index >= 0:
        step_index = summary_index
        page_index = 0
        stage = TeachingContract.STEP_SUMMARY
        stage_changed.emit(step_index, current_step())

func can_finish() -> bool:
    if spec.has_kind(TeachingContract.STEP_APPLICATION) and not application_done:
        return false
    return is_last_step() or stage == TeachingContract.STEP_SUMMARY

func finish(summary_evidence: Dictionary = {}) -> Dictionary:
    completed_flag = true
    var summary := {
        "lessonId": spec.lesson_id,
        "title": spec.title,
        "knowledgePointId": spec.kp_id(),
        "checkPassed": check_passed,
        "checkAttempts": check_attempts,
        "hintsUsed": hints_used,
        "applicationDone": application_done,
        "evidenceIds": evidence_ids.duplicate(),
        "durationSec": maxi(0, int(Time.get_unix_time_from_system()) - started_at),
        "completed": true,
        "summary": summary_evidence
    }
    completed.emit(summary)
    return summary

func progress_dict() -> Dictionary:
    return {
        "lessonId": spec.lesson_id if spec != null else "",
        "stepIndex": step_index,
        "pageIndex": page_index,
        "stage": stage,
        "checkAttempts": check_attempts,
        "hintsUsed": hints_used,
        "hintLevel": hint_level,
        "checkPassed": check_passed,
        "applicationDone": application_done,
        "completed": completed_flag,
        "evidenceIds": evidence_ids.duplicate(),
        "updatedAt": int(Time.get_unix_time_from_system())
    }
