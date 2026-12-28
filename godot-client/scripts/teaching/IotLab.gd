extends CanvasLayer
## Only loaded for the local lab bridge. Uses the normal board and evaluator without a quest or save.
var _bridge: Variant
var _ws: ActivityWorkspace
var _clock: Node
var _activity: Dictionary = {}
var _rev := 0
var _seq := 0
var _light_id := 0
var _busy := false
var _result: Dictionary = {}

func _ready() -> void:
    set_process(false)
    if not OS.has_feature("web") or not WorldAdapter.is_shell():
        return
    _bridge = JavaScriptBridge.get_interface("hewangLab")
    if _bridge == null:
        return
    var world := get_parent()
    while not is_instance_valid(world.shell_ui):
        await get_tree().process_frame
    world.hud.hide()
    world.shell_ui.hide()
    world.player.input_enabled = false
    _clock = world.shell_builder.clock
    _clock.speed = 0
    _clock.hour = 9.0
    _ws = ActivityWorkspace.new()
    _ws.theme = world.hud.theme
    add_child(_ws)
    # Input is through the device. Do not show unusable native footer buttons.
    _ws._submit.get_parent().hide()
    _ws._hints_label.hide()
    _ws.submitted.connect(_judge)
    set_process(true)
    _bridge.report('{"ready":true}')

func _process(_delta: float) -> void:
    var raw: String = str(_bridge.take())
    if raw.is_empty():
        if _busy and not _animating():
            _snapshot()
        return
    var msg: Variant = JSON.parse_string(raw)
    if not msg is Dictionary:
        return
    var rev := int(msg.rev)
    # A continuous sensor stream must not advance the exercise sequence or swallow a press.
    if msg.act == "sky":
        var light_id := int(msg.id)
        if rev == _rev and light_id >= _light_id:
            _light_id = light_id
            _clock.hour = 21.0 if msg.night else 9.0
            _bridge.report(JSON.stringify({"rev": rev, "lightId": light_id, "hour": _clock.hour}))
        if _busy and not _animating():
            _snapshot()
        return
    var seq := int(msg.seq)
    if rev == _rev and seq == _seq and _ws._board != null:
        # A retry can request an acknowledgement but cannot advance the board twice.
        _snapshot()
        return
    if msg.act == "load" and rev > _rev:
        _rev = rev
        _activity = msg.activity
        _activity.activityId = "lab-" + str(rev)
        _result = {}
        _ws.open(_activity, {"knowledgePointTitle": "河湾学苑 · 物联网实验室"})
        _ws._close_button.hide()
        if msg.has("night"):
            _clock.hour = 21.0 if msg.night else 9.0
    elif rev != _rev or seq <= _seq or _ws._board == null:
        return
    elif not _ws._finished and not _animating():
        var explorer: Variant = _ws._explorer
        if explorer != null and explorer.visible:
            match msg.act:
                "inspect":
                    explorer.select_state(int(msg.i))
                "predict":
                    explorer.predict(int(msg.card), int(msg.i))
                "enter":
                    if explorer.is_complete():
                        _ws._on_submit()
        elif msg.act == "review" and explorer != null:
            _ws._show_exploration(true)
        elif msg.act == "submit" and not _ws._submit.disabled:
            _ws._on_submit()
        elif msg.act == "pick" or msg.act == "undo":
            _result = {}
            _ws._feedback.hide()
            if msg.act == "undo":
                _undo()
            else:
                _pick(int(msg.i), int(msg.get("card", -1)))
    _seq = seq
    _snapshot()

func _undo() -> void:
    var b: Variant = _ws._board
    if b is OrderBoard and not b._ids.is_empty():
        b._rollback(b._ids.size() - 1)
    elif b is PairBoard or b is ClassificationBoard:
        var assignments: Dictionary = b.get_payload().assignments
        var cards: Array = _activity.interaction.params.cards
        for j in range(cards.size() - 1, -1, -1):
            var id := str(cards[j].id)
            if assignments.has(id):
                if b is PairBoard:
                    b._matches.erase(id)
                    b._select(id)
                else:
                    b._pickers[id].select(0)
                b.changed.emit()
                return
    elif b is PendulumBoard and b._conclusion.selected > 0:
        b._conclusion.select(0)
        b._refresh()

func _pick(i: int, card: int) -> void:
    var b: Variant = _ws._board
    var p: Dictionary = _activity.interaction.params
    if i < 0:
        return
    if b is FieldRoundsBoard:
        var turn: int = b._choices.size()
        if turn < p.turns.size() and i < p.turns[turn].options.size():
            b._choose(turn, i)
    elif b is PendulumBoard and not b._running:
        if b._prediction.selected == 0 and i < 3:
            b._prediction.select(i + 1)
            b._refresh()
        elif not b._all_measured() and i < b._lengths.size():
            b._length.select(i)
            b._begin_run()
        elif b._all_measured() and b._conclusion.selected == 0 and i < 3:
            b._conclusion.select(i + 1)
            b._refresh()
        elif b._all_measured() and b._conclusion.selected > 0 and i < 4:
            b._ratio.value += [1.0, 0.1, -0.1, -1.0][i]
    elif b is ComparisonBoard and not b._running:
        if b._prediction.selected == 0 and i + 1 < b._prediction.item_count:
            b._prediction.select(i + 1)
            b._refresh()
        elif b._runs.size() < b._values.size() and i < b._values.size():
            b._condition.select(i)
            b._start_run()
        elif not b._conclusion.disabled and i + 1 < b._conclusion.item_count:
            b._conclusion.select(i + 1)
            b._refresh()
    elif b is RhythmBoard and not b._playing:
        if i == b._pads.size():
            b._play(true)
        elif i < b._pads.size() and b._heard:
            b._pads[i].button_pressed = not b._pads[i].button_pressed
    elif b is OrderBoard and i < p.cards.size():
        b._place(str(p.cards[i].id))
    elif b is ChoiceBoard and i < p.options.size():
        b._select(str(p.options[i].id))
    elif (b is PairBoard or b is ClassificationBoard) and card >= 0 and card < p.cards.size() and i < p.categories.size():
        var id := str(p.cards[card].id)
        if b is PairBoard:
            b._select(id)
            b._pair(str(p.categories[i].id))
        else:
            b._pickers[id].select(i + 1)
            b.changed.emit()

func _judge(_id: String, payload: Dictionary) -> void:
    var r := ActivityEvaluation.evaluate(_activity, payload, {"attempts": _ws._attempts})
    _ws.show_result(r)
    _result = {"ok": r.ok, "feedback": r.feedback, "score": _ws._rubric_label.text,
        "attempts": _ws._attempts}

func _animating() -> bool:
    var b: Variant = _ws._board
    return ((b is ComparisonBoard or b is PendulumBoard) and b._running) or (b is RhythmBoard and b._playing)

func _payload(b: Variant) -> Dictionary:
    # ComparisonBoard.get_payload assumes a completed set of measurements.
    if b is PendulumBoard:
        var periods := []
        for v in b._lengths:
            var run: Dictionary = b._runs.get(int(v), {})
            periods.append(null if run.is_empty() else float(run.totalSeconds) / int(run.oscillations))
        return {"readings": periods, "predicted": b._prediction.selected > 0,
                "concluded": b._conclusion.selected > 0, "ratio": b._ratio.value}
    if b is ComparisonBoard:
        var readings := []
        for v in b._values:
            readings.append(b._runs.get(float(v)))
        return {"readings": readings, "predicted": b._prediction.selected > 0, "concluded": b._conclusion.selected > 0}
    return b.get_payload()

func _snapshot() -> void:
    var b: Variant = _ws._board
    if b == null:
        _bridge.report(JSON.stringify({"error":"该课程的活动面板没有加载。"}))
        return
    _busy = _animating()
    var explore := {}
    if _ws._explorer != null:
        var ex: Variant = _ws._explorer
        # Report only the student's observations. Conditions and future answers stay in the game.
        explore = {"visible": ex.visible, "current": ex.current, "seen": ex.records.keys(),
            "done": ex.is_complete(), "feedback": ex._feedback.text if ex.visible else ""}
        _ws._review_model.hide()
    _bridge.report(JSON.stringify({
        "rev": _rev, "seq": _seq, "payload": _payload(b), "busy": _busy,
        "explore": explore,
        "progress": _ws._progress.text, "note": b._note.text if b is FieldRoundsBoard else "",
        "canSubmit": not _ws._submit.disabled and not _ws._finished,
        "result": _result, "hour": _clock.hour, "lightId": _light_id
    }))
