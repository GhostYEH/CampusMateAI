class_name EvaluationContract
extends RefCounted
## EvaluationContract — 评估层统一返回合同与安全取值辅助。
## 所有 validator / 评估入口最终都产出同一组键：
## {ok, code, degraded, feedback, diagnosis, remedy, evidence, rubric, validator}
## 本类不承载任何课程事实；文案一律来自活动数据或结构性通用建议。

const RESULT_KEYS := [
    "ok", "code", "degraded", "feedback", "diagnosis", "remedy",
    "evidence", "rubric", "validator"
]

## 构造一份符合合同的判定结果。
static func result(
    ok: bool,
    code: String,
    degraded: bool,
    feedback: String,
    diagnosis: String,
    remedy: String,
    evidence: Dictionary,
    validator: String,
    rubric: Dictionary = {}
) -> Dictionary:
    return {
        "ok": ok,
        "code": code,
        "degraded": degraded,
        "feedback": feedback,
        "diagnosis": diagnosis,
        "remedy": remedy,
        "evidence": evidence.duplicate(true),
        "rubric": rubric.duplicate(true),
        "validator": validator
    }

## 输入/配置无法解析：不崩溃，返回 malformed。
static func malformed(validator: String, feedback: String, evidence: Dictionary = {}) -> Dictionary:
    return result(
        false, "malformed", false, feedback,
        "提交内容或活动配置无法被解析。",
        "请检查提交的作答内容后再试。",
        evidence, validator
    )

static func as_dict(value: Variant) -> Dictionary:
    return value if typeof(value) == TYPE_DICTIONARY else {}

static func as_array(value: Variant) -> Array:
    return value if typeof(value) == TYPE_ARRAY else []

## 读取活动上配置的 failureModes（活动级或 params 级）。
static func failure_modes_of(activity: Dictionary) -> Array:
    var interaction: Dictionary = activity.get("interaction", {})
    var params: Dictionary = interaction.get("params", {})
    var modes: Array = activity.get("failureModes", params.get("failureModes", []))
    return as_array(modes)

## 按 code 查 failureModes[{code, diagnosis, remedy}]；找不到返回空字典。
static func failure_mode(failure_modes: Array, code: String) -> Dictionary:
    for value in failure_modes:
        if typeof(value) != TYPE_DICTIONARY:
            continue
        var mode: Dictionary = value
        if str(mode.get("code", "")) == code:
            return mode
    return {}

## 补缺：把任意来源的结果规整到合同键集合上。
static func normalize(raw: Dictionary, validator: String) -> Dictionary:
    var out: Dictionary = raw.duplicate(true)
    if not out.has("ok"):
        out["ok"] = false
    if not out.has("code") or str(out.get("code", "")) == "":
        out["code"] = "correct" if bool(out.get("ok", false)) else "rejected"
    if not out.has("degraded"):
        out["degraded"] = false
    if not out.has("feedback"):
        out["feedback"] = ""
    if not out.has("diagnosis"):
        out["diagnosis"] = ""
    if not out.has("remedy"):
        out["remedy"] = ""
    if not out.has("evidence"):
        out["evidence"] = {}
    if typeof(out["evidence"]) != TYPE_DICTIONARY:
        out["evidence"] = {}
    if not out.has("rubric"):
        out["rubric"] = {}
    if typeof(out["rubric"]) != TYPE_DICTIONARY:
        out["rubric"] = {}
    out["validator"] = validator
    return out
