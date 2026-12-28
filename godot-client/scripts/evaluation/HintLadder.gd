class_name HintLadder
extends RefCounted
## HintLadder — 分层提示（L1 方向 / L2 结构 / L3 接近答案）。
## 来源优先：activity.hints → params.hints → ctx.stepHints；不足时按 validator 类型
## 生成结构性提示。任何层级都不给出正确选项 id、正确选项文本或正确 token id。

const MAX_LEVELS := 3

static func for_activity(activity: Dictionary, level: int, ctx: Dictionary = {}) -> Dictionary:
    var authored := _authored_hints(activity, ctx)
    var validator := _validator_of(activity)
    var generated := _generated_hints(validator)
    var total := mini(authored.size() + generated.size(), MAX_LEVELS)

    if total == 0:
        return {"level": 0, "total": 0, "text": "这个活动没有配置提示。", "exhausted": true, "source": "none"}

    var safe_level := clampi(level, 0, total - 1)
    var text: String
    var source := "authored"
    if safe_level < authored.size():
        text = str(authored[safe_level])
    else:
        text = str(generated[safe_level - authored.size()])
        source = "generated"

    return {
        "level": safe_level + 1,
        "total": total,
        "text": text,
        "exhausted": safe_level + 1 >= total,
        "source": source
    }

static func authored_hint_count(activity: Dictionary) -> int:
    return _authored_hints(activity, {}).size()

static func _validator_of(activity: Dictionary) -> String:
    var interaction: Dictionary = activity.get("interaction", {})
    return str(interaction.get("validator", interaction.get("type", activity.get("type", ""))))

static func _authored_hints(activity: Dictionary, ctx: Dictionary) -> Array:
    var hints: Array = []
    var interaction: Dictionary = activity.get("interaction", {})
    var params: Dictionary = interaction.get("params", {})
    for source in [activity.get("hints", []), params.get("hints", []), ctx.get("stepHints", [])]:
        if typeof(source) != TYPE_ARRAY:
            continue
        for value in source:
            var text := str(value).strip_edges()
            if text != "" and not hints.has(text):
                hints.append(text)
    return hints

static func _generated_hints(validator: String) -> Array:
    match validator:
        "choice", "choice.check":
            return [
                "回到本节概念与定义：先明确题目要求判断的是哪一个条件。",
                "把各选项按同一组维度逐一比较，先排除与定义直接冲突的一类。",
                "用排除法缩小范围：哪一个选项的判定依据与示例一致？提示不会直接给出选项。"
            ]
        "construct.placement":
            return [
                "先看清每个槽位标注的类型，以及托盘里每类 token 的用途。",
                "对照要求的槽位类型与数量，先把不符合类型的 token 放回托盘。",
                "按槽位类型逐一匹配；这里只说明匹配关系，不直接给出目标 token。"
            ]
    return [
        "回到本节概念与示例，先明确题目要达成的判定条件。",
        "按判定条件逐项核对，先排除明显不符合要求的一类。",
        "用排除法缩小范围，再提交一次；提示不会直接给出答案。"
    ]
