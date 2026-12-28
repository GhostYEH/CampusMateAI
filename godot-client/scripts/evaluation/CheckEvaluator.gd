class_name CheckEvaluator
extends RefCounted
## CheckEvaluator — NPC 课堂「理解检查」（choice）统一判定入口。
## 判定数据来自 activity.interaction.params.options[{id,text,correct,diagnosis,remedy}]；
## 诊断/补救优先取选项与 failureModes 配置，缺省给结构性通用建议。
## 不在脚本里写死任何课程事实；不抛异常，参数缺失/类型错误返回 malformed。

const VALIDATOR := "choice"

static func evaluate(step: Dictionary, activity: Dictionary, payload: Variant, ctx: Dictionary = {}) -> Dictionary:
    if typeof(activity) != TYPE_DICTIONARY:
        return EvaluationContract.malformed(VALIDATOR, "活动配置缺失，无法判定。")

    var interaction: Dictionary = activity.get("interaction", {})
    var params: Dictionary = interaction.get("params", {})
    var options: Array = EvaluationContract.as_array(params.get("options", []))
    var activity_id := str(activity.get("activityId", ctx.get("activityId", "check")))
    var attempts := maxi(1, int(ctx.get("attempts", 0)) + 1)
    var modes := EvaluationContract.failure_modes_of(activity)

    if typeof(payload) != TYPE_DICTIONARY:
        return EvaluationContract.malformed(VALIDATOR, "提交内容格式不正确。", {"attempts": attempts})

    if options.is_empty():
        var mode := EvaluationContract.failure_mode(modes, "no-options")
        return EvaluationContract.result(
            false, "no-options", true,
            str(mode.get("diagnosis", "这道检查没有配置选项，无法判定。")),
            str(mode.get("diagnosis", "")), str(mode.get("remedy", "")),
            {"attempts": attempts}, VALIDATOR
        )

    var choice_id := str(payload.get("optionId", payload.get("choiceId", payload.get("option_id", ""))))
    if choice_id.strip_edges() == "":
        return EvaluationContract.result(
            false, "incomplete", false,
            "请先选择一个选项，再提交。",
            "你还没有作答。",
            "点选一个选项后按「提交答案」。",
            {"attempts": attempts}, VALIDATOR
        )

    var chosen: Dictionary = {}
    var correct_option: Dictionary = {}
    for value in options:
        if typeof(value) != TYPE_DICTIONARY:
            continue
        var option: Dictionary = value
        if bool(option.get("correct", false)):
            correct_option = option
        if str(option.get("id", "")) == choice_id:
            chosen = option

    if chosen.is_empty():
        return EvaluationContract.result(
            false, "unknown-option", false,
            "选择无效，请重新选择。",
            "提交的选项不在本题选项列表中。",
            "从当前列出的选项中重新选择一个。",
            {"choiceId": choice_id, "attempts": attempts}, VALIDATOR
        )

    var sig := AnswerTracker.signature(activity_id, {"choiceId": choice_id})
    var repeated := AnswerTracker.is_repeated(activity_id, sig)

    if bool(chosen.get("correct", false)):
        AnswerTracker.record_success(activity_id)
        var success := str(params.get("success", step.get("success", "回答正确。")))
        var evidence := {
            "choiceId": choice_id,
            "correctId": str(correct_option.get("id", "")),
            "attempts": attempts,
            "firstTry": attempts <= 1,
            "repeated": false
        }
        var result := EvaluationContract.result(
            true, "correct", false, success,
            str(chosen.get("diagnosis", "判断依据正确。")), "", evidence, VALIDATOR
        )
        result["rubric"] = EvidenceRubric.score(activity, result, ctx)
        return result

    var mode := EvaluationContract.failure_mode(modes, "wrong-option")
    var diagnosis := str(chosen.get("diagnosis", mode.get("diagnosis", "")))
    if diagnosis == "":
        diagnosis = "这个选项与题目条件不符。"
    var remedy := str(chosen.get("remedy", mode.get("remedy", "")))
    if remedy == "":
        remedy = "回看本节概念定义与示例，逐条核对选项的判定依据。"
    var feedback := str(params.get("failure", step.get("promptWhenWrong", "这次不对。先看诊断，再决定要不要提示。")))

    var code := "wrong-option"
    if repeated:
        code = "repeated"
        feedback = "你提交的还是刚才那个选项。先看诊断或提示，换一个思路再试。"
    AnswerTracker.record_failure(activity_id, sig)

    var evidence := {
        "choiceId": choice_id,
        "correctId": str(correct_option.get("id", "")),
        "attempts": attempts,
        "firstTry": false,
        "repeated": repeated
    }
    var result := EvaluationContract.result(false, code, false, feedback, diagnosis, remedy, evidence, VALIDATOR)
    result["rubric"] = EvidenceRubric.score(activity, result, ctx)
    return result
