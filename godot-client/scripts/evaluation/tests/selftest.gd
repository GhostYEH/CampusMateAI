extends SceneTree
## 评估层无 UI 自测：对两份真实确定性课程包的 choice / construct.placement 活动做断言。
## 运行：godot --headless --path <project> --script res://scripts/evaluation/tests/selftest.gd
## 退出码 0 = 全部通过；1 = 存在失败断言。

var _passed := 0
var _failed := 0
var _failures: Array[String] = []

const LESSON_HYBRID := "res://data/lessons/lesson.organic-chemistry.hybridization.json"
const LESSON_SIGMA := "res://data/lessons/lesson.organic-chemistry.sigma-pi.json"

func _init() -> void:
    # ActivityRegistry references GameState. Wait for the project's autoloads
    # before exercising its real handling of an unknown validator.
    _run.call_deferred()

func _run() -> void:
    _run_all()
    print("")
    print("=== SELFTEST SUMMARY: passed=%d failed=%d ===" % [_passed, _failed])
    if _failed > 0:
        for failure in _failures:
            print("  FAIL: " + failure)
    quit(1 if _failed > 0 else 0)

func _run_all() -> void:
    var hybrid := _load_lesson(LESSON_HYBRID)
    var sigma := _load_lesson(LESSON_SIGMA)
    _assert_true("lesson-hybrid-loaded", not hybrid.is_empty(), LESSON_HYBRID)
    _assert_true("lesson-sigma-loaded", not sigma.is_empty(), LESSON_SIGMA)

    var check_a := _activity(hybrid, "act.chem.hybridization-check")
    var build_a := _activity(hybrid, "act.chem.hybridization-build")
    var check_s := _activity(sigma, "act.chem.sigma-pi-check")
    _assert_true("hybrid-check-activity", not check_a.is_empty())
    _assert_true("hybrid-build-activity", not build_a.is_empty())
    _assert_true("sigma-check-activity", not check_s.is_empty())

    _test_choice_correct(check_a, "a")
    _test_choice_wrong_options(check_a)
    _test_choice_edge_cases(check_a)
    _test_choice_repeated(check_a)
    _test_sigma_choice(check_s)
    _test_construct_correct(build_a)
    _test_construct_partial(build_a)
    _test_construct_wrong_slots(build_a)
    _test_construct_illegal(build_a)
    _test_construct_invalid_and_duplicate(build_a)
    _test_construct_empty_and_malformed(build_a)
    _test_construct_failure_modes(build_a)
    _test_hints(check_a)
    _test_rubric_monotonicity(check_a)
    _test_unknown_validator_degraded()

# —— choice ——

func _test_choice_correct(activity: Dictionary, correct_id: String) -> void:
    AnswerTracker.reset_all()
    var result := CheckEvaluator.evaluate({}, activity, {"optionId": correct_id}, {"attempts": 0, "hintsUsed": 0})
    _assert_true("choice-correct-ok", bool(result.get("ok", false)), str(result))
    _assert_true("choice-correct-code", str(result.get("code", "")) == "correct", str(result.get("code", "")))
    _assert_true("choice-correct-contract", _has_contract(result))
    _assert_true("choice-correct-diagnosis", str(result.get("diagnosis", "")) != "")
    var rubric: Dictionary = result.get("rubric", {})
    _assert_true("choice-correct-rubric-exceeds", str(rubric.get("level", "")) == "exceeds", str(rubric))
    _assert_true("choice-correct-first-try", bool(result.get("evidence", {}).get("firstTry", false)))

func _test_choice_wrong_options(activity: Dictionary) -> void:
    var options: Array = activity.get("interaction", {}).get("params", {}).get("options", [])
    for option_value in options:
        if typeof(option_value) != TYPE_DICTIONARY:
            continue
        var option: Dictionary = option_value
        if bool(option.get("correct", false)):
            continue
        AnswerTracker.reset_all()
        var result := CheckEvaluator.evaluate({}, activity, {"optionId": str(option.get("id", ""))}, {"attempts": 1, "hintsUsed": 0})
        var label := "choice-wrong-" + str(option.get("id", ""))
        _assert_true(label + "-not-ok", not bool(result.get("ok", false)), str(result))
        _assert_true(label + "-code", str(result.get("code", "")) == "wrong-option", str(result.get("code", "")))
        _assert_true(label + "-diagnosis-from-data", str(result.get("diagnosis", "")) == str(option.get("diagnosis", "")), str(result.get("diagnosis", "")))
        var expected_remedy := str(option.get("remedy", ""))
        if expected_remedy != "":
            _assert_true(label + "-remedy-from-data", str(result.get("remedy", "")) == expected_remedy, str(result.get("remedy", "")))

func _test_choice_edge_cases(activity: Dictionary) -> void:
    AnswerTracker.reset_all()
    var empty := CheckEvaluator.evaluate({}, activity, {}, {"attempts": 1})
    _assert_true("choice-empty-incomplete", str(empty.get("code", "")) == "incomplete", str(empty.get("code", "")))

    var unknown := CheckEvaluator.evaluate({}, activity, {"optionId": "zzz-not-an-option"}, {"attempts": 1})
    _assert_true("choice-unknown-option", str(unknown.get("code", "")) == "unknown-option", str(unknown.get("code", "")))

    var malformed := CheckEvaluator.evaluate({}, activity, 12345, {"attempts": 1})
    _assert_true("choice-malformed-payload", str(malformed.get("code", "")) == "malformed", str(malformed.get("code", "")))
    _assert_true("choice-malformed-contract", _has_contract(malformed))

func _test_choice_repeated(activity: Dictionary) -> void:
    AnswerTracker.reset_all()
    var first := CheckEvaluator.evaluate({}, activity, {"optionId": "b"}, {"attempts": 1})
    var second := CheckEvaluator.evaluate({}, activity, {"optionId": "b"}, {"attempts": 2})
    _assert_true("choice-repeated-code", str(second.get("code", "")) == "repeated", str(second.get("code", "")))
    _assert_true("choice-repeated-flag", bool(second.get("evidence", {}).get("repeated", false)))
    _assert_true("choice-repeated-feedback-differs", str(first.get("feedback", "")) != str(second.get("feedback", "")))
    _assert_true("choice-repeated-no-new-evidence", not bool(second.get("ok", false)))

func _test_sigma_choice(activity: Dictionary) -> void:
    AnswerTracker.reset_all()
    var correct := CheckEvaluator.evaluate({}, activity, {"optionId": "a"}, {"attempts": 0})
    _assert_true("sigma-correct", bool(correct.get("ok", false)) and str(correct.get("code", "")) == "correct", str(correct))
    var options: Array = activity.get("interaction", {}).get("params", {}).get("options", [])
    for option_value in options:
        if typeof(option_value) != TYPE_DICTIONARY or bool((option_value as Dictionary).get("correct", false)):
            continue
        var option: Dictionary = option_value
        AnswerTracker.reset_all()
        var result := CheckEvaluator.evaluate({}, activity, {"optionId": str(option.get("id", ""))}, {"attempts": 1})
        _assert_true("sigma-wrong-" + str(option.get("id", "")) + "-diagnosis", str(result.get("diagnosis", "")) == str(option.get("diagnosis", "")))

# —— construct.placement ——

func _build_correct_payload() -> Dictionary:
    return {"placements": {"s1": "h1", "s2": "h2", "s3": "h3", "s4": "h4"}}

func _test_construct_correct(activity: Dictionary) -> void:
    AnswerTracker.reset_all()
    var result := ActivityEvaluation.evaluate(activity, _build_correct_payload(), {"attempts": 1, "hintsUsed": 0})
    _assert_true("construct-correct-ok", bool(result.get("ok", false)), str(result))
    _assert_true("construct-correct-code", str(result.get("code", "")) == "correct", str(result.get("code", "")))
    var ev: Dictionary = result.get("evidence", {})
    _assert_true("construct-correct-no-wrong-slots", (ev.get("wrongSlots", []) as Array).is_empty())
    _assert_true("construct-correct-contract", _has_contract(result))
    var rubric: Dictionary = result.get("rubric", {})
    _assert_true("construct-correct-exceeds", str(rubric.get("level", "")) == "exceeds", str(rubric))

func _test_construct_partial(activity: Dictionary) -> void:
    AnswerTracker.reset_all()
    var payload := {"placements": {"s1": "h1", "s2": "h2"}}
    var result := ActivityEvaluation.evaluate(activity, payload, {"attempts": 2, "hintsUsed": 0})
    _assert_true("construct-partial-code", str(result.get("code", "")) == "partial-placement", str(result.get("code", "")))
    var ev: Dictionary = result.get("evidence", {})
    _assert_true("construct-partial-correct-slots", ev.get("correctSlots", []) == ["s1", "s2"], str(ev.get("correctSlots", [])))
    _assert_true("construct-partial-missing-two", (ev.get("missingSlots", []) as Array).size() == 2, str(ev.get("missingSlots", [])))

func _test_construct_wrong_slots(activity: Dictionary) -> void:
    AnswerTracker.reset_all()
    var payload := {"placements": {"p1": "h1"}}
    var result := ActivityEvaluation.evaluate(activity, payload, {"attempts": 1})
    _assert_true("construct-wrong-slot-code", str(result.get("code", "")) == "wrong-slot", str(result.get("code", "")))
    var ev: Dictionary = result.get("evidence", {})
    _assert_true("construct-wrong-slot-identified", ev.get("wrongSlots", []) == ["p1"], str(ev.get("wrongSlots", [])))

func _test_construct_illegal(activity: Dictionary) -> void:
    AnswerTracker.reset_all()
    var payload := {"placements": {"s1": "lp1"}}
    var result := ActivityEvaluation.evaluate(activity, payload, {"attempts": 1})
    _assert_true("construct-illegal-code", str(result.get("code", "")) == "illegal-token", str(result.get("code", "")))
    var ev: Dictionary = result.get("evidence", {})
    _assert_true("construct-illegal-token-identified", ev.get("illegalTokens", []) == ["lp1"], str(ev.get("illegalTokens", [])))

func _test_construct_invalid_and_duplicate(activity: Dictionary) -> void:
    AnswerTracker.reset_all()
    var bad_ref := ActivityEvaluation.evaluate(activity, {"placements": {"s9": "h1"}}, {"attempts": 1})
    _assert_true("construct-invalid-ref", str(bad_ref.get("code", "")) == "invalid-ref", str(bad_ref.get("code", "")))

    AnswerTracker.reset_all()
    var dup := ActivityEvaluation.evaluate(activity, {"placements": {"s1": "h1", "s2": "h1"}}, {"attempts": 1})
    _assert_true("construct-duplicate-token", str(dup.get("code", "")) == "duplicate-token", str(dup.get("code", "")))
    _assert_true("construct-duplicate-identified", (dup.get("evidence", {}).get("duplicateTokens", []) as Array) == ["h1"])

func _test_construct_empty_and_malformed(activity: Dictionary) -> void:
    AnswerTracker.reset_all()
    var empty := ActivityEvaluation.evaluate(activity, {"placements": {}}, {"attempts": 1})
    _assert_true("construct-empty-incomplete", str(empty.get("code", "")) == "incomplete", str(empty.get("code", "")))

    var malformed := ActivityEvaluation.evaluate(activity, 42, {"attempts": 1})
    _assert_true("construct-malformed-payload", str(malformed.get("code", "")) == "malformed", str(malformed.get("code", "")))
    _assert_true("construct-malformed-contract", _has_contract(malformed))

## 三类 construct 错误路径：code 可区分，diagnosis 必须命中 activity.failureModes 对应文案。
func _test_construct_failure_modes(activity: Dictionary) -> void:
    var cases := [
        {"code": "illegal-token", "payload": {"placements": {"s1": "lp1"}}},
        {"code": "wrong-slot", "payload": {"placements": {"p1": "h1"}}},
        {"code": "incomplete", "payload": {"placements": {}}}
    ]
    for case_value in cases:
        var code := str(case_value["code"])
        AnswerTracker.reset_all()
        var result := ActivityEvaluation.evaluate(activity, case_value["payload"], {"attempts": 1})
        _assert_true("fm-" + code + "-code", str(result.get("code", "")) == code, str(result.get("code", "")))
        var mode := _failure_mode(activity, code)
        _assert_true("fm-" + code + "-mode-configured", not mode.is_empty(), code)
        if not mode.is_empty():
            _assert_true("fm-" + code + "-diagnosis-match", str(result.get("diagnosis", "")) == str(mode.get("diagnosis", "")),
                "result=%s mode=%s" % [result.get("diagnosis", ""), mode.get("diagnosis", "")])
            _assert_true("fm-" + code + "-remedy-match", str(result.get("remedy", "")) == str(mode.get("remedy", "")),
                "result=%s mode=%s" % [result.get("remedy", ""), mode.get("remedy", "")])

# —— 提示阶梯 ——

func _test_hints(check_activity: Dictionary) -> void:
    for level in 3:
        var hint := ActivityEvaluation.hint_for(check_activity, level)
        _assert_true("check-hint-level-%d" % (level + 1), str(hint.get("text", "")) != "")
        _assert_true("check-hint-total-3", int(hint.get("total", 0)) == 3, str(hint.get("total", 0)))
    var last := ActivityEvaluation.hint_for(check_activity, 2)
    _assert_true("check-hint-exhausted", bool(last.get("exhausted", false)))

    # 泄露检查：author­ed 提示不得包含正确选项 id 或正确选项全文。
    var correct_option := _correct_option(check_activity)
    var hints: Array = check_activity.get("hints", [])
    for hint_value in hints:
        var text := str(hint_value).to_lower()
        _assert_true("check-hint-no-leak-id", str(correct_option.get("id", "")).to_lower() not in text)
        _assert_true("check-hint-no-leak-text", str(correct_option.get("text", "")).to_lower() not in text)

    # 无配置提示的合成活动：生成三层结构性提示，不给答案。
    var synthetic := {"activityId": "synth.no-hints", "interaction": {"validator": "choice", "type": "choice"}}
    for level in 3:
        var generated := ActivityEvaluation.hint_for(synthetic, level)
        _assert_true("generated-hint-%d" % (level + 1), str(generated.get("text", "")) != "" and str(generated.get("source", "")) == "generated")
    _assert_true("generated-hint-exhausted", bool(ActivityEvaluation.hint_for(synthetic, 2).get("exhausted", false)))

# —— Rubric 单调性 ——

func _test_rubric_monotonicity(activity: Dictionary) -> void:
    var result_ok := {"ok": true, "code": "correct"}
    var r_first := EvidenceRubric.score(activity, result_ok, {"attempts": 1, "hintsUsed": 0})
    var r_twice := EvidenceRubric.score(activity, result_ok, {"attempts": 2, "hintsUsed": 1})
    var r_thrice := EvidenceRubric.score(activity, result_ok, {"attempts": 3, "hintsUsed": 2})
    _assert_true("rubric-first-exceeds", str(r_first.get("level", "")) == "exceeds", str(r_first))
    var monotonic := float(r_first.get("ratio", 0.0)) > float(r_twice.get("ratio", 0.0)) and float(r_twice.get("ratio", 0.0)) >= float(r_thrice.get("ratio", 0.0))
    _assert_true("rubric-monotonic", monotonic, "%s / %s / %s" % [r_first.get("ratio"), r_twice.get("ratio"), r_thrice.get("ratio")])
    _assert_true("rubric-schema", r_first.has("score") and r_first.has("max") and r_first.has("ratio") and r_first.has("level") and r_first.has("criteria"))
    var valid_levels := ["emerging", "approaching", "meets", "exceeds"]
    for rubric in [r_first, r_twice, r_thrice]:
        _assert_true("rubric-level-enum", valid_levels.has(str(rubric.get("level", ""))), str(rubric.get("level", "")))

# —— 未知 validator 降级 ——

func _test_unknown_validator_degraded() -> void:
    var unknown := {"activityId": "synth.unknown", "interaction": {"validator": "matrix.rank-solution", "type": "inspection"}}
    var result := ActivityEvaluation.evaluate(unknown, {}, {})
    _assert_true("unknown-degraded", bool(result.get("degraded", false)), str(result))
    _assert_true("unknown-not-ok", not bool(result.get("ok", false)))
    var feedback := str(result.get("feedback", ""))
    _assert_true("unknown-feedback", feedback.contains("判定器「matrix.rank-solution」尚未接入运行时") and feedback.contains("已降级记录"), feedback)
    _assert_true("unknown-validator-evidence", result.get("evidence", {}).get("validator", "") == "matrix.rank-solution", str(result))
    _assert_true("unknown-contract", _has_contract(result))

# —— 辅助 ——

func _assert_true(name: String, cond: bool, detail: String = "") -> void:
    if cond:
        _passed += 1
        print("[PASS] " + name)
    else:
        _failed += 1
        var suffix := ""
        if detail != "":
            suffix = " — " + detail
        _failures.append(name + suffix)
        print("[FAIL] " + name + suffix)

func _has_contract(result: Dictionary) -> bool:
    for key in EvaluationContract.RESULT_KEYS:
        if not result.has(key):
            return false
    return typeof(result.get("ok")) == TYPE_BOOL and str(result.get("code", "")) != ""

func _load_lesson(path: String) -> Dictionary:
    if not FileAccess.file_exists(path):
        return {}
    var file := FileAccess.open(path, FileAccess.READ)
    if file == null:
        return {}
    var parsed: Variant = JSON.parse_string(file.get_as_text())
    return parsed if typeof(parsed) == TYPE_DICTIONARY else {}

func _activity(lesson: Dictionary, activity_id: String) -> Dictionary:
    for value in lesson.get("activities", []):
        if typeof(value) == TYPE_DICTIONARY and str((value as Dictionary).get("activityId", "")) == activity_id:
            return value
    return {}

func _failure_mode(activity: Dictionary, code: String) -> Dictionary:
    var modes: Array = activity.get("failureModes", [])
    for value in modes:
        if typeof(value) == TYPE_DICTIONARY and str((value as Dictionary).get("code", "")) == code:
            return value
    return {}

func _correct_option(activity: Dictionary) -> Dictionary:
    var options: Array = activity.get("interaction", {}).get("params", {}).get("options", [])
    for value in options:
        if typeof(value) == TYPE_DICTIONARY and bool((value as Dictionary).get("correct", false)):
            return value
    return {}
