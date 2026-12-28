class_name ComparisonExperiment
extends RefCounted

static func is_optical(model: String) -> bool:
    return model in ["light-reflection", "light-refraction"]

# Direction from the contact point. Positive y is down on a diagram.
static func outgoing(model: String, degrees: float) -> Vector2:
    var angle := deg_to_rad(degrees)
    return Vector2(sin(angle), cos(angle) if model == "light-refraction" else -cos(angle))

static func measurement(model: String, input: float) -> float:
    if not is_finite(input):
        return NAN
    match model:
        "light-reflection", "light-refraction":
            if input < 0.0 or input >= 90.0:
                return NAN
            # Snell's law, n_air = 1 and n_water = 4/3.
            return input if model == "light-reflection" else rad_to_deg(asin(0.75 * sin(deg_to_rad(input))))
        "slope":
            return 2.0 * input + 1.0
        "quadratic":
            return 4.0 * input
        "mean":
            return (14.0 + input) / 5.0
        "rank":
            return 1.0 if input == 2.0 else 2.0
    if input <= 0.0:
        return NAN
    match model:
        "sliding-friction":
            return 9.0 / (2.0 * input * 9.81)
        "pendulum-period":
            # Comparison models use metres. The original pendulum bench uses cm.
            return PendulumExperiment.period_seconds(input * 100.0, 9.81)
        "ohm-current":
            return 6.0 / input
        "lever":
            return 20.0 / input
        "sun-angle":
            return 1.0 / tan(deg_to_rad(input)) if input < 90.0 else NAN
    return NAN

static func validate(params: Dictionary, payload: Dictionary) -> Dictionary:
    var model := str(params.get("model", ""))
    var values: Array = params.get("values", [])
    var runs: Variant = payload.get("observations", [])
    var prediction := str(payload.get("prediction", ""))
    if values.size() < 2 or not runs is Array or runs.size() != values.size() or prediction not in ["increases", "decreases", "same", "dip"]:
        return _failure("请先提交预测，再记录每组的测量结果。")
    var observed: Dictionary = {}
    for run in runs:
        if not run is Dictionary:
            return _failure("测量记录不完整。")
        var input := float(run.get("input", NAN))
        var result := float(run.get("result", NAN))
        var expected := measurement(model, input)
        if not values.has(input) or observed.has(input) or not is_finite(expected) or not is_finite(result) or absf(result - expected) > 0.002:
            return _failure("请在不同条件下各运行一次，提交设备记录的读数。")
        observed[input] = result
    var sorted: Array = observed.keys()
    sorted.sort()
    var difference := float(observed[sorted.back()]) - float(observed[sorted.front()])
    var trend := "same" if is_zero_approx(difference) else "increases" if difference > 0.0 else "decreases"
    if model == "rank" and sorted.size() == 3 and observed[sorted[1]] < observed[sorted[0]] and is_zero_approx(difference):
        trend = "dip"
        if str(payload.get("conclusion", "")) != trend:
            return _failure("中间那组的两列向量有什么关系？再把它和首尾两组分别比较。")
    elif str(payload.get("conclusion", "")) != trend:
        return _failure("比较自变量最小和最大两组的读数，再判断结果是变大、变小还是不变。")
    var samples: Array = []
    var display: PackedStringArray = []
    for input in sorted:
        samples.append({"input": input, "result": observed[input]})
        display.append("%s %s → %.2f %s" % [str(input), params.get("inputUnit", ""), observed[input], params.get("resultUnit", "")])
    return {
        "ok": true, "code": "ok",
        "feedback": "结论与测量一致。预测得到支持。" if prediction == trend else "结论与测量一致。你已经用数据修正了预测。",
        "evidence": {
            "model": model, "prediction": prediction, "conclusion": trend, "samples": samples,
            "readingSummary": str(params.get("observable", "结果")) + "：" + "，".join(display),
        },
    }

static func _failure(feedback: String) -> Dictionary:
    return {"ok": false, "code": "measurements", "feedback": feedback, "evidence": {}}
