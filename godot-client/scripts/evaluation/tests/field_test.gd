extends SceneTree
## godot --headless --path godot-client --script res://scripts/evaluation/tests/field_test.gd
## Exercise the same workspaces, button callbacks and evaluation used on the islands.

var failures := 0
var checked := 0
var workspace

func _init() -> void:
    _run.call_deferred()

func _check(ok: bool, message: String) -> void:
    checked += 1
    if not ok:
        failures += 1
        push_error(message)

func _activity(id: String, validator: String, params: Dictionary) -> Dictionary:
    var a := {"activityId": id, "title": id, "interaction": {"validator": validator, "params": params}}
    # Godot reads all numbers from exported JSON as floating point.
    var wire: Dictionary = JSON.parse_string(JSON.stringify(a))
    workspace.open(wire, {})
    _check(workspace._board != null and workspace._submit.disabled, "Unready board " + id)
    return wire

func _check_exploration() -> void:
    var states := []
    for i in 4:
        states.append({"bits":[i < 2,i % 2 == 0],"label":str(i),"condition":"row " + str(i),
            "choices":["false","true"],"answer":0 if i == 1 else 1,"why":"reason " + str(i)})
    var model := {"kind":"logic","title":"logic","p":"p","q":"q","rule":"P implies Q","context":"test","states":states}
    var a := _activity("field.explore","field.rounds",{"prompt":"trial","exploration":model,
        "turns":[{"text":"question","options":["a","b"],"answer":1,"why":"evidence"}]})
    var explorer = workspace._explorer
    _check(explorer.visible and not workspace._board.visible,"Predictions must come first")
    explorer.predict(0,0)
    explorer.predict(0,1)
    explorer._switches[1].pressed.emit()
    _check(explorer.current == 1 and explorer.records[0] == 0,"Prediction changed after disclosure")
    workspace.close_panel()
    workspace.open(a,{})
    _check(workspace._explorer == explorer and explorer.current == 1,"Lost observations on reopen")
    for i in range(1,4):
        _check(workspace._submit.disabled,"Incomplete table allowed")
        explorer.select_state(i)
        explorer.predict(i,states[i].answer)
    _check(not workspace._submit.disabled,"Complete table rejected")
    workspace._on_submit()
    _check(not explorer.visible and workspace._board.visible and workspace._submit.disabled,"Task did not open")
    workspace._board._choose(0,1)
    workspace._review_model.pressed.emit()
    _check(explorer.visible and explorer.records.size() == 4,"Review lost the original trials")
    workspace._on_submit()
    var sent := []
    workspace.submitted.connect(func(_id,payload): sent.append(payload),CONNECT_ONE_SHOT)
    workspace._on_submit()
    var payload: Dictionary = JSON.parse_string(JSON.stringify(sent[0]))
    var result := ActivityEvaluation.evaluate(a,payload)
    _check(result.ok and result.evidence.exploration.corrected == 1 and result.evidence.exploration.records[0].prediction == "false","Missing prediction evidence")
    _check(not ActivityEvaluation.evaluate(a,{"choices":[1]}).ok,"Skipped model accepted")
    for invalid in [{"state":1,"choice":0},{"state":0.5,"choice":1},{"state":0,"choice":2},{"state":"0","choice":0}]:
        payload.exploration[0]=invalid
        _check(not ActivityEvaluation.evaluate(a,payload).ok,"Invalid observation accepted")
    workspace.show_result(result)
    _check(not workspace._review_model.visible and workspace._finished,"Completed activity reopened")

func _check_course_instruments() -> void:
    const BENCH := preload("res://scripts/teaching/CourseBench.gd")
    const INSTRUMENT := preload("res://scripts/teaching/CourseInstrument.gd")
    if not FileAccess.file_exists(INSTRUMENT.CATALOGUE):
        print("No player catalogue, using the editor's original activity boards.")
        return
    for sample in [
        ["lever",[5,10,20],"cm","N",25], ["sliding-friction",[0.15,0.3,0.6],"","m",0.31],
        ["ohm-current",[3,6,12],"Ω","A",12], ["pendulum-period",[0.25,0.5,1],"m","s",0.65],
    ]:
        var params := {"model":sample[0],"values":sample[1],"inputUnit":sample[2],"resultUnit":sample[3],
            "variable":"x","observable":"y","prompt":"follow"}
        var item := _activity("bench." + sample[0], "experiment.comparison", params)
        var board = workspace._board
        var table := BENCH.new()
        root.add_child(table)
        table.setup(item)
        _check(table._exhibit != null and table._exhibit._projected.is_empty(), "Exhibit or stray collider " + sample[0])
        _check(not board._toggle.visible and not table._exhibit._state.showResult, "Result leaked before a run")
        board._prediction.select(1)
        board._condition.select(1)
        board._start_run()
        board._process(1.7)
        var log_before: Dictionary = board._runs.duplicate()
        _check(board._toggle.visible and table._exhibit._state.showResult, "Observation did not unlock the challenge")
        board._toggle.button_pressed = true
        var trial = board._trial
        trial._slider.value = sample[4] - trial._slider.step
        trial._check()
        _check(not trial._reason.visible, "Accepted a value below the threshold")
        trial._slider.value = sample[4]
        trial._check()
        trial._interpret(int(trial._profile.explain.answer) + 1)
        _check(trial._reason.visible and trial._feedback.text.ends_with(trial._profile.explain.why), "No boundary proof " + sample[0])
        _check(is_equal_approx(table._exhibit._state.x,sample[4]) and board._runs == log_before and workspace._submit.disabled,
            "Trial did not move the exhibit independently of grading")
        board._toggle.button_pressed = false
        _check(is_equal_approx(table._exhibit._state.x,sample[1][1]) and board._runs == log_before, "Lost the original measurement")
        board.reset_board()
        _check(not table._exhibit._state.showResult and not board._toggle.visible, "Reset retained readings")
        table.free()
        params.inputUnit = "wrong"
        _check(INSTRUMENT.profile_for(params).is_empty(), "An incompatible unit received an exhibit")

func _run() -> void:
    workspace = load("res://scripts/teaching/ActivityWorkspace.gd").new()
    root.add_child(workspace)
    _check_exploration()
    var rounds := _activity("field.dialogue", "field.rounds", {"turns": [
        {"text":"first","options":["a","b"],"answer":1,"why":"first reason"},
        {"text":"second","options":["c","d"],"answer":0,"why":"second reason"}]})
    var b = workspace._board
    _check(not ActivityEvaluation.evaluate(rounds, {"choices":[1]}).ok, "Partial response passed")
    _check(not ActivityEvaluation.evaluate(rounds, {"choices":[1,"0"]}).ok, "Malformed answer passed")
    b._choose(0,0)
    _check(b._note.text.contains("first reason") and b.get_payload().choices.is_empty(), "Wrong turn advanced")
    b._choose(0,1)
    b._choose(1,1)
    _check(b.get_payload().choices == [1] and workspace._submit.disabled, "Earlier answers lost")
    b._choose(1,0)
    var result := ActivityEvaluation.evaluate(rounds, b.get_payload())
    _check(result.ok and result.evidence.correctedTurns == [0,1] and not workspace._submit.disabled, "Dialogue evidence")
    workspace.show_result(result)
    _check(workspace._finished, "Dialogue did not finish")
    var order := _activity("field.order", "sort", {"order":true, "cards":[{"id":"b","label":"later"},{"id":"a","label":"first"}],
        "answer":{"a":"position-1","b":"position-2"}, "reasons":["clue one","clue two"]})
    b = workspace._board
    b._place("b")
    b._place("a")
    var rejected := ActivityEvaluation.evaluate(order,b.get_payload())
    _check(not rejected.ok and rejected.feedback.contains("clue one"), "Order needs a clue")
    b._rollback(0)
    b._place("a")
    b._place("b")
    _check(ActivityEvaluation.evaluate(order,b.get_payload()).ok, "Order corrected")
    var pairing := _activity("field.pairs", "sort", {"matching":true,"cards":[{"id":"a","label":"a"},{"id":"b","label":"b"}],
        "categories":[{"id":"1","label":"one"},{"id":"2","label":"two"}],"answer":{"a":"2","b":"1"},"clues":{"a":"look again"}})
    b = workspace._board
    b._pair("1")
    b._pair("2")
    _check(ActivityEvaluation.evaluate(pairing,b.get_payload()).feedback.contains("look again"),"Missing hint for mismatch")
    b._select("b")
    b._pair("1")
    _check(not b.is_complete(), "Pair cannot be reused")
    b._pair("2")
    _check(ActivityEvaluation.evaluate(pairing,b.get_payload()).ok, "Corrected pairs")
    var beats := [1,0,1,1,0,0,1,0]
    var rhythm := _activity("field.music", "field.rhythm", {"subdivisions":2, "beats":beats})
    b = workspace._board
    _check(not ActivityEvaluation.evaluate(rhythm, {"hits":beats}).ok, "No playback")
    b._demo.pressed.emit()
    for i in 8:
        b._process(0.361)
    _check(b._heard and not b._playing, "Rhythm playback")
    b._pads[1].button_pressed = true
    _check(not ActivityEvaluation.evaluate(rhythm,b.get_payload()).ok, "Wrong rhythm passed")
    for i in beats.size():
        b._pads[i].button_pressed = beats[i] == 1
    b._listen.pressed.emit()
    _check(workspace._submit.disabled, "Scored during playback")
    b._process(3.0)
    var played := ActivityEvaluation.evaluate(rhythm,b.get_payload())
    _check(played.ok and not workspace._submit.disabled, "Rhythm evidence " + str(played.feedback) + str(b.get_payload()))
    b.reset_board()
    _check(not b.is_complete(), "Rhythm reset")
    const BENCH := preload("res://scripts/teaching/CourseBench.gd")
    var station := {"facilityId":"table","lessonActivityId":"light-reflection"}
    var display := {"activityId":"light-reflection","title":"光路","interaction":{"validator":"experiment.comparison",
        "params":{"model":"light-reflection","values":[20,40,60],"variable":"入射角","observable":"反射角"}}}
    var lessons := {"lessons":[{"stationBinding":station,"activities":[{"activityId":"quiz"},display]}]}
    _check(BENCH.bound_activity(lessons,"other").is_empty(),"Course exhibit escaped its station")
    _check(BENCH.bound_activity(lessons,"table") == display,"Binding selected an unrelated quiz")
    var bench := BENCH.new()
    root.add_child(bench)
    bench.setup(display)
    _check(not bench._output.visible,"Outgoing ray leaked before prediction")
    bench.display_reading("unrelated",40.0,40.0)
    _check(not bench._output.visible,"Unrelated activity altered the exhibit")
    _check(ComparisonExperiment.outgoing("light-refraction",30.0).y > 0 and ComparisonExperiment.outgoing("light-reflection",30.0).y < 0, "Output hemisphere")
    _check(is_nan(ComparisonExperiment.measurement("light-reflection",90)) and is_nan(ComparisonExperiment.measurement("light-refraction",-1)), "Invalid angle")
    display.interaction.params.model = "pendulum-period"
    _check(BENCH.bound_activity(lessons,"table").is_empty(),"Pendulum lost its native model")
    for sample in [
        ["slope", [-2,0,2], [-3,1,5], 1], ["quadratic", [-1,0.5,2], [-4,2,8], 1],
        ["rank",[1,2,3],[2,1,2],4], ["mean",[2,6,16],[3.2,4,6],1],
        ["lever",[5,10,20],[4,2,1],2], ["sun-angle",[30,45,60],[1.732,1,0.577],2],
        ["ohm-current",[3,6,12],[2,1,0.5],2], ["pendulum-period",[0.25,0.5,1],[1.003,1.419,2.006],1],
        ["sliding-friction",[0.15,0.3,0.6],[3.058,1.529,0.765],2],
        ["light-reflection",[20,40,60],[20,40,60],1],
        ["light-refraction",[20,40,60],[14.863,28.822,40.505],1],
    ]:
        var trial := _activity(sample[0], "experiment.comparison", {"model":sample[0],"values":sample[1],"variable":"x","observable":"y"})
        b = workspace._board
        b._prediction.select(1)
        for i in 3:
            b._condition.select(i)
            b._start_run()
            b._process(1.7)
            await process_frame
            _check(absf(float(b._runs[float(sample[1][i])]) - sample[2][i]) <= 0.002, sample[0] + " incorrect calculation")
        b._conclusion.select(sample[3])
        b._refresh()
        _check(not workspace._submit.disabled and ActivityEvaluation.evaluate(trial,b.get_payload()).ok, sample[0] + " results rejected")
        var tampered: Dictionary = b.get_payload()
        tampered.observations[1].result += 1.0
        _check(not ActivityEvaluation.evaluate(trial,tampered).ok, sample[0] + " false data passed")
        if sample[0] == "light-reflection":
            _check(bench._output.visible and absf(bench._output.rotation_degrees.z - 30.0) < 0.01,"Bench did not follow the selected angle")
            b.reset_board()
            _check(not bench._output.visible and workspace._submit.disabled,"Reset retained a measured ray")
    _check_course_instruments()
    print("FIELD TESTS ",checked," CHECKED, ",failures," FAILED")
    quit(1 if failures else 0)
