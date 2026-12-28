class_name AnswerTracker
extends RefCounted
## AnswerTracker — 作答重复识别（评估层内存态，不写存档、不进 GameState）。
## 同一活动内，与上一次失败提交完全相同的签名判为 repeated；
## 成功后清空该活动的记录。进程结束即失效，跨会话由 Director 侧进度负责。

static var _last: Dictionary = {}

## 生成一次提交的稳定签名（活动 + 作答内容）。
static func signature(activity_id: String, payload: Dictionary) -> String:
    var probe := {"activity": activity_id, "payload": payload.duplicate(true)}
    return JSON.stringify(probe)

static func is_repeated(activity_id: String, sig: String) -> bool:
    var entry: Dictionary = _last.get(activity_id, {})
    return entry.has("sig") and str(entry.get("sig", "")) == sig

static func repeat_count(activity_id: String) -> int:
    var entry: Dictionary = _last.get(activity_id, {})
    return int(entry.get("count", 0))

static func record_failure(activity_id: String, sig: String) -> void:
    var count := 1
    if is_repeated(activity_id, sig):
        count = repeat_count(activity_id) + 1
    _last[activity_id] = {"sig": sig, "count": count}

static func record_success(activity_id: String) -> void:
    _last.erase(activity_id)

static func reset_all() -> void:
    _last.clear()
