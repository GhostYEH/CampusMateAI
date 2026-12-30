class_name ComparisonBoard
extends VBoxContainer

signal changed

const TRENDS := ["increases", "decreases", "same", "dip"]
const RUN_SECONDS := 1.6
const INSTRUMENT := preload("res://scripts/teaching/CourseInstrument.gd")
const TRIAL := preload("res://scripts/teaching/activities/CourseTrial.gd")
var _trial: TRIAL
var _toggle: Button
var _params: Dictionary
var _values: Array
var _runs: Dictionary = {}
var _prediction: OptionButton
var _condition: OptionButton
var _conclusion: OptionButton
var _run: Button
var _diagram: Control
var _readings: Label
var _elapsed := 0.0
var _running := false
var _visual_scale := 0.0
var station_activity_id := ""

func setup(params: Dictionary) -> void:
    _params = params
    _values = params.get("values", [])
    add_theme_constant_override("separation", 9)
    var controlled := Label.new()
    controlled.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    controlled.text = "固定条件 · " + str(params.get("controls", ""))
    add_child(controlled)
    var question := str(params.get("variable", "")) + "增大，" + str(params.get("observable", "")) + "怎样变？"
    _prediction = _trend_picker("先预测：" + question)

    var row := HBoxContainer.new()
    row.add_theme_constant_override("separation", 8)
    add_child(row)
    _condition = OptionButton.new()
    _condition.custom_minimum_size = Vector2(165, 42)
    for value in _values:
        _condition.add_item("%s %s %s" % [params.get("variable", ""), str(value), params.get("inputUnit", "")])
        var measured := ComparisonExperiment.measurement(str(params.model), float(value))
        if is_finite(measured):
            _visual_scale = maxf(_visual_scale, measured)
    _condition.item_selected.connect(func(_index: int): _refresh())
    row.add_child(_condition)
    _run = Button.new()
    _run.text = "运行这一组"
    _run.size_flags_horizontal = SIZE_EXPAND_FILL
    _run.pressed.connect(_start_run)
    row.add_child(_run)

    var profile := INSTRUMENT.profile_for(params)
    if not profile.is_empty():
        TRIAL.style_control(_prediction)
        TRIAL.style_control(_condition)
        TRIAL.style_control(_run, true)
        _toggle = Button.new()
        _toggle.toggle_mode = true
        _toggle.custom_minimum_size.y = 42
        TRIAL.style_control(_toggle)
        _toggle.alignment = HORIZONTAL_ALIGNMENT_LEFT
        _prediction.add_theme_color_override("font_disabled_color", Palette.ink())
        _toggle.toggled.connect(_switch_trial)
        add_child(_toggle)
        _trial = TRIAL.new()
        _trial.visible = false
        add_child(_trial)
        _trial.setup(params, profile)
        _trial.preview.connect(_display)
        visibility_changed.connect(_sync_display)
    _diagram = Control.new()
    _diagram.custom_minimum_size.y = 156 if ComparisonExperiment.is_optical(params.model) else 107
    _diagram.draw.connect(_draw_measurement)
    add_child(_diagram)
    _readings = Label.new()
    _readings.add_theme_color_override("font_color", Palette.teal_dark())
    add_child(_readings)
    _conclusion = _trend_picker("根据记录：" + question)
    if _trial != null:
        TRIAL.style_control(_conclusion)
    set_process(false)
    _refresh()

func _switch_trial(active: bool) -> void:
    _trial.visible = active
    for control in [_diagram, _readings, _conclusion, _prediction, _condition.get_parent()]:
        control.visible = not active
    if active:
        var current := float(_values[_condition.selected])
        _trial.begin(current if _runs.has(current) else _runs.keys().back())
    _refresh()

func _display(input: float, result: float) -> void:
    if not station_activity_id.is_empty() and is_inside_tree():
        get_tree().call_group("course_benches", "display_reading", station_activity_id, input, result)

func _sync_display() -> void:
    if _condition == null or _condition.selected < 0:
        return
    if _trial != null and _trial.is_visible_in_tree():
        _trial.sync_display()
    else:
        var selected := float(_values[_condition.selected])
        _display(selected, NAN if _running else float(_runs.get(selected, NAN)))

func _trend_picker(prompt: String) -> OptionButton:
    var picker := OptionButton.new()
    picker.custom_minimum_size.y = 42
    picker.add_item(prompt)
    for label in ["变大", "变小", "不变"]:
        picker.add_item(label)
    if _params.model == "rank":
        picker.add_item("先变小，再恢复")
    picker.item_selected.connect(func(_index: int): _refresh())
    add_child(picker)
    return picker

func _start_run() -> void:
    _elapsed = 0.0
    _running = true
    set_process(true)
    _refresh()

func _process(delta: float) -> void:
    _elapsed += delta
    if _elapsed >= RUN_SECONDS:
        var input := float(_values[_condition.selected])
        _runs[input] = snappedf(ComparisonExperiment.measurement(str(_params.model), input), 0.001)
        _running = false
        set_process(false)
        _refresh()
    else:
        _diagram.queue_redraw()

func _draw_measurement() -> void:
    var size_px := _diagram.size
    var rail := Rect2(22, 64, maxf(1.0, size_px.x - 44.0), 10)
    _diagram.draw_rect(Rect2(Vector2.ZERO, size_px), Color("#e1ede6"))
    var input := float(_values[_condition.selected])
    var measurement := ComparisonExperiment.measurement(str(_params.model), input) if _running else float(_runs.get(input, 0))
    if not is_finite(measurement) or _visual_scale <= 0:
        return
    var progress := clampf(_elapsed / RUN_SECONDS, 0.0, 1.0) if _running else 1.0
    var center := size_px * 0.5
    var teal := Color("#23685d")
    var amber := Color("#b4622c")
    var active := _running or _runs.has(input)
    match str(_params.model):
        "light-reflection", "light-refraction":
            _draw_optics(input, measurement, progress if active else 0.0)
            return
        "lever":
            var right := maxf(22.0, float(_values.max()) + 2.0)
            var scale_px := minf((size_px.x - 26.0) / (12.0 + right), 13.0)
            var pivot := Vector2((size_px.x - (right - 12.0) * scale_px) * 0.5, 45.0)
            _diagram.draw_colored_polygon(PackedVector2Array([pivot, pivot + Vector2(-14, 24), pivot + Vector2(14, 24)]), teal)
            _diagram.draw_line(pivot + Vector2.LEFT * 12 * scale_px, pivot + Vector2.RIGHT * right * scale_px, teal, 5)
            for arm: float in [-10.0, input]:
                var start := pivot + Vector2.RIGHT * arm * scale_px
                var force := 2.0 if arm < 0 else measurement * progress
                _diagram.draw_circle(start, 5, amber)
                if force > 0:
                    var end := start + Vector2.DOWN * force * 12
                    _diagram.draw_line(start, end, amber, 3)
                    _diagram.draw_polyline(PackedVector2Array([end + Vector2(-4,-5), end, end + Vector2(4,-5)]), amber, 2)
            return
        "sun-angle":
            var base := Vector2(center.x - 40, 90)
            var top := base + Vector2.UP * 50
            var sun := top + Vector2.LEFT.rotated(deg_to_rad(input)) * 30
            _diagram.draw_line(Vector2(0,90), Vector2(size_px.x,90), Color("#afc0af"), 4)
            _diagram.draw_circle(sun, 9, Color("#efae36"))
            _diagram.draw_line(base, top, teal, 5)
            if active:
                var tip := base + Vector2.RIGHT * measurement * 50
                _diagram.draw_line(sun, top.lerp(tip, progress), amber, 2, true)
                _diagram.draw_line(base, base.lerp(tip, progress), Color("#42545e"), 6)
            return
        "slope", "quadratic":
            _diagram.draw_line(Vector2(0,center.y), Vector2(size_px.x,center.y), Color("#afc0af"), 1)
            _diagram.draw_line(Vector2(center.x,0), Vector2(center.x,size_px.y), Color("#afc0af"), 1)
            if active:
                var curve := PackedVector2Array()
                for i in range(1 + roundi(80 * progress)):
                    var x := i / 20.0 - 2.0
                    var y := input * x + 1.0 if _params.model == "slope" else input * x * x
                    curve.append(center + Vector2(x * size_px.x * 0.19, -y * 5.8))
                if curve.size() > 1:
                    _diagram.draw_polyline(curve, teal, 3, true)
                    _diagram.draw_circle(curve[-1], 4, amber)
            return
        "rank":
            var origin := center + Vector2(-18, 38)
            _diagram.draw_line(origin, origin + Vector2(36,-52), teal, 7, true)
            if active:
                _diagram.draw_line(origin, origin + Vector2(36,-26 * input) * progress, amber, 3, true)
            return
        "mean":
            var width := size_px.x / 6
            var data := [2,3,4,5,input]
            for i in data.size():
                var h := float(data[i]) * 5.5
                _diagram.draw_rect(Rect2((i + 0.7) * width, 98 - h, width * 0.55, h), teal if i < 4 else amber)
            if active:
                var line_y := 98.0 - measurement * 5.5
                _diagram.draw_line(Vector2(0,line_y), Vector2(size_px.x * progress,line_y), Color("#942f27"), 2)
            return
    _diagram.draw_rect(rail, Color("#afc0af"))
    if str(_params.model) == "sliding-friction":
        progress = 1.0 - pow(1.0 - progress, 2.0)
    var distance := (rail.size.x - 22.0) * measurement / _visual_scale * progress
    if distance > 0.0:
        _diagram.draw_rect(Rect2(rail.position, Vector2(distance, rail.size.y)), Color("#3a8074"))
    if str(_params.model) == "sliding-friction":
        var cart := Rect2(rail.position.x + distance - 7, 34, 27, 20)
        _diagram.draw_rect(cart, Color("#995528"))
        _diagram.draw_circle(cart.position + Vector2(6, 22), 4, Color("#26352f"))
        _diagram.draw_circle(cart.position + Vector2(21, 22), 4, Color("#26352f"))

func _ray(start: Vector2, end: Vector2, tint: Color) -> void:
    if start.distance_to(end) < 1.0:
        return
    var direction := start.direction_to(end)
    var tip := start.lerp(end, 0.66)
    _diagram.draw_line(start, end, tint, 3.0, true)
    if start.distance_to(end) > 22.0:
        _diagram.draw_colored_polygon(PackedVector2Array([tip + direction * 5.0,
            tip - direction * 6.0 + direction.orthogonal() * 5.0,
            tip - direction * 6.0 - direction.orthogonal() * 5.0]), tint)

func _draw_optics(input: float, result: float, progress: float) -> void:
    var model := str(_params.model)
    var water := model == "light-refraction"
    var bounds := _diagram.size
    var origin := Vector2(bounds.x * 0.5, bounds.y * 0.5 if water else bounds.y - 23.0)
    var length_px := minf(origin.y - 12.0, origin.x - 18.0)
    var gold := Color("#ffc865")
    var cyan := Color("#5af1d1")
    var pale := Color("#d7edea")
    var font := get_theme_default_font()
    _diagram.draw_rect(Rect2(Vector2.ZERO, bounds), Color("#193540"))
    if water:
        _diagram.draw_rect(Rect2(0, origin.y, bounds.x, bounds.y - origin.y), Color("#205274"))
    _diagram.draw_line(Vector2(0,origin.y), Vector2(bounds.x,origin.y), pale, 2.0 if water else 4.0)
    _diagram.draw_dashed_line(Vector2(origin.x,3), Vector2(origin.x,bounds.y-3), pale, 1.3, 5.0)
    _diagram.draw_string(font, Vector2(12,22), "入射角  %d°" % int(input), HORIZONTAL_ALIGNMENT_LEFT,-1,16,gold)
    _diagram.draw_string(font, Vector2(12,bounds.y-5), "水" if water else "平面镜", HORIZONTAL_ALIGNMENT_LEFT,-1,14,pale)
    _diagram.draw_string(font, Vector2(origin.x+6,16), "法线", HORIZONTAL_ALIGNMENT_LEFT,-1,13,pale)
    var incoming := Vector2.UP.rotated(-deg_to_rad(input))
    var source := origin + incoming * length_px
    _diagram.draw_arc(origin, length_px*0.34, -PI/2.0-deg_to_rad(input), -PI/2.0, 30, gold, 2.0,true)
    _ray(source, source.lerp(origin, clampf(progress * 2.0,0.0,1.0)) if _running else origin, gold)
    _diagram.draw_circle(source, 4.5, gold)
    if progress > 0.5:
        var out := ComparisonExperiment.outgoing(model, result)
        _ray(origin, origin + out * length_px * (2.0*progress-1.0), cyan)
        if progress >= 1.0:
            var axis := PI/2.0 if water else -PI/2.0
            _diagram.draw_arc(origin,length_px*0.34,minf(axis,out.angle()),maxf(axis,out.angle()),30,cyan,2.0,true)
            var result_text := "折射角  %.2f°" % result if water else "反射角  %d°" % int(result)
            _diagram.draw_string(font, Vector2(0,bounds.y-8 if water else 22),result_text,HORIZONTAL_ALIGNMENT_RIGHT,bounds.x-12,16,cyan)
    _diagram.draw_circle(origin, 3.5, pale)

func _refresh() -> void:
    if _conclusion == null:
        return
    _prediction.disabled = _running or not _runs.is_empty()
    _condition.disabled = _running
    _run.disabled = _running or _prediction.selected == 0
    _run.text = "测量中…" if _running else "运行这一组"
    _conclusion.disabled = _running or _runs.size() != _values.size()
    var lines: PackedStringArray = ["%s → %s" % [_params.variable, _params.observable]]
    for raw in _values:
        var input := float(raw)
        var output := "等待测量"
        if _runs.has(input):
            output = "%.2f %s" % [_runs[input], _params.get("resultUnit", "")]
        lines.append("%s %s    %s" % [str(input), _params.get("inputUnit", ""), output])
    _readings.text = "\n".join(lines)
    if _trial != null:
        _toggle.visible = not _runs.is_empty() and not _running
        _toggle.text = "←  返回课堂测量" if _trial.visible else "试试河羽的追问  →"
    _sync_display()
    _diagram.queue_redraw()
    changed.emit()

func progress_text() -> String:
    if _trial != null and _trial.visible:
        return "追问不计分 · 已测 %d 组" % _runs.size()
    return "已测量 %d/%d 组" % [_runs.size(), _values.size()]

func is_complete() -> bool:
    return not _running and (_trial == null or not _trial.visible) and _runs.size() == _values.size() and _conclusion.selected > 0

func get_payload() -> Dictionary:
    var observations: Array = []
    for input in _values:
        observations.append({"input": float(input), "result": _runs[float(input)]})
    return {
        "prediction": TRENDS[_prediction.selected - 1], "observations": observations,
        "conclusion": TRENDS[_conclusion.selected - 1],
    }

func reset_board() -> void:
    _running = false
    set_process(false)
    _runs.clear()
    if _trial != null:
        _toggle.button_pressed = false
    _prediction.select(0)
    _condition.select(0)
    _conclusion.select(0)
    _refresh()
