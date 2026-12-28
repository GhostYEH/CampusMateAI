class_name EvidenceRubric
extends RefCounted
## EvidenceRubric — 把一次真实提交折算成可审计的学习证据评分。
## 评分项来自活动数据 evidence.rubric[{id,label,weight}]；缺省使用
## accuracy 50 / independence 30 / hintEconomy 20。脚本不写死课程标准。
##
## 维度含义：
##   accuracy      — 结果是否正确；部分正确给半程分。
##   independence  — 首次作答即正确；尝试次数越多得分越低。
##   hintEconomy   — 未依赖提示；提示次数越多得分越低。
## level ∈ emerging / approaching / meets / exceeds。

const DEFAULT_WEIGHTS := {"accuracy": 50, "independence": 30, "hintEconomy": 20}

static func score(activity: Dictionary, result: Dictionary, ctx: Dictionary) -> Dictionary:
    var config: Dictionary = activity.get("evidence", {})
    var criteria: Array = EvaluationContract.as_array(config.get("rubric", []))
    if criteria.is_empty():
        for cid in ["accuracy", "independence", "hintEconomy"]:
            criteria.append({
                "id": cid,
                "label": _default_label(cid),
                "weight": int(DEFAULT_WEIGHTS[cid])
            })

    var ok := bool(result.get("ok", false))
    var partial := str(result.get("code", "")) == "partial-placement"
    var attempts := maxi(1, int(ctx.get("attempts", 1)))
    var hints_used := maxi(0, int(ctx.get("hintsUsed", 0)))

    var entries: Array = []
    var points := 0
    var max_points := 0

    for value in criteria:
        if typeof(value) != TYPE_DICTIONARY:
            continue
        var criterion: Dictionary = value
        var cid := str(criterion.get("id", ""))
        var label := str(criterion.get("label", cid))
        var weight := maxi(0, int(criterion.get("weight", 1)))
        var got := _criterion_score(cid, ok, partial, attempts, hints_used, weight)
        max_points += weight
        points += got
        entries.append({
            "id": cid,
            "label": label,
            "weight": weight,
            "score": got,
            "max": weight,
            "met": got >= weight
        })

    var ratio := 0.0 if max_points <= 0 else float(points) / float(max_points)
    return {
        "score": points,
        "max": max_points,
        "ratio": ratio,
        "level": _level(ratio),
        "criteria": entries
    }

static func _criterion_score(
    cid: String, ok: bool, partial: bool, attempts: int, hints_used: int, weight: int
) -> int:
    if weight <= 0:
        return 0
    match cid:
        "accuracy":
            if ok:
                return weight
            if partial:
                return int(round(weight * 0.5))
            return 0
        "independence":
            if not ok:
                return 0
            if attempts <= 1:
                return weight
            if attempts == 2:
                return int(weight * 0.5)
            return int(weight * 0.25)
        "hintEconomy":
            if not ok:
                return 0
            if hints_used <= 0:
                return weight
            if hints_used == 1:
                return int(weight * 0.5)
            return int(weight * 0.25)
    # 自定义评分项：默认按结果是否正确给满分/零分。
    return weight if ok else 0

static func _level(ratio: float) -> String:
    if ratio >= 0.85:
        return "exceeds"
    if ratio >= 0.6:
        return "meets"
    if ratio >= 0.3:
        return "approaching"
    return "emerging"

static func _default_label(cid: String) -> String:
    match cid:
        "accuracy":
            return "结果正确"
        "independence":
            return "独立完成"
        "hintEconomy":
            return "提示经济"
    return cid

static func level_label(level: String) -> String:
    match level:
        "exceeds":
            return "掌握扎实"
        "meets":
            return "达到要求"
        "approaching":
            return "接近要求"
        "emerging":
            return "需要支持"
        _:
            return "需要支持"
