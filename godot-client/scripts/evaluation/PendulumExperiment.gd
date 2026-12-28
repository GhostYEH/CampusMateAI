class_name PendulumExperiment
extends RefCounted

static func period_seconds(length_cm: float, gravity: float) -> float:
    return TAU * sqrt(length_cm / 100.0 / gravity)

static func validate(params: Dictionary, payload: Dictionary) -> Dictionary:
    var required: Array = params.get("lengthsCm", [])
    var supplied: Variant = payload.get("runs", [])
    var count := int(params.get("oscillations", 10))
    var gravity := float(params.get("gravity", 9.81))
    var angle := float(params.get("angleDegrees", 8))
    var prediction := str(payload.get("prediction", ""))
    if required.size() < 2 or count < 1 or gravity <= 0:
        return _failure("invalid-config", "实验配置不完整，暂时无法判定。")
    if typeof(supplied) != TYPE_ARRAY or supplied.size() != required.size() or prediction not in ["longer", "same", "shorter"]:
        return _failure("missing-measurements", "先记录预测，再完成每种摆长的一组测量。")

    var trials: Dictionary = {}
    for trial in supplied:
        if not trial is Dictionary or typeof(trial.get("lengthCm")) not in [TYPE_FLOAT, TYPE_INT]:
            return _failure("invalid-measurement", "测量记录不完整。")
        var length := float(trial["lengthCm"])
        var seconds := float(trial.get("totalSeconds", 0))
        if length <= 0.0 or (not required.has(length) and not required.has(int(length))) or length != int(length) or trials.has(length):
            return _failure("invalid-measurement", "每种摆长需要且只需要一组独立记录。")
        var expected := period_seconds(length, gravity) * count
        if int(trial.get("oscillations", 0)) != count or not is_finite(seconds) or absf(seconds - expected) > 0.02:
            return _failure("invalid-measurement", "请每组完成相同次数的完整往返，并以计时器产生的总时间为准。")
        trials[length] = {"lengthCm": length, "oscillations": count, "totalSeconds": seconds, "periodSeconds": seconds / count}

    var sorted_lengths: Array = trials.keys()
    sorted_lengths.sort()
    var shortest: Dictionary = trials[sorted_lengths.front()]
    var longest: Dictionary = trials[sorted_lengths.back()]
    var ratio := float(longest.periodSeconds) / float(shortest.periodSeconds)
    if str(payload.get("conclusion", "")) != "longer":
        return _failure("unsupported-conclusion", "比较最短与最长摆线的周期，再用记录的数据修改结论。")
    var student_ratio := float(payload.get("ratio", 0))
    if not is_finite(student_ratio) or absf(student_ratio - ratio) > 0.15:
        return _failure("incorrect-ratio", "用最长摆线测得的周期除以最短摆线测得的周期。")

    var observations: Array = []
    for length in sorted_lengths:
        observations.append(trials[length])
    var comparison := "你的预测得到支持。" if prediction == "longer" else "你的预测和结果不同，以测得的数据修正解释。"
    return {
        "ok": true, "code": "ok",
        "feedback": "周期随摆长增加。最长摆线的周期约为最短的 %.2f 倍。%s" % [ratio, comparison],
        "evidence": {
            "prediction": prediction, "conclusion": "longer", "studentRatio": student_ratio,
            "measuredRatio": ratio, "observations": observations,
            "controls": {"angleDegrees": angle, "massGrams": 100, "gravity": gravity},
        },
    }

static func _failure(code: String, feedback: String) -> Dictionary:
    return {"ok": false, "code": code, "feedback": feedback, "evidence": {}}
