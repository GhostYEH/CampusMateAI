class_name PendulumBoard
extends VBoxContainer

signal changed

const PLAYBACK_SPEED := 5.0
const TREND_IDS := ["longer", "same", "shorter"]

var _lengths: Array = []
var _target_cycles := 10
var _angle := 8.0
var _gravity := 9.81
var _elapsed := 0.0
var _running := false
var _runs: Dictionary = {}
var _prediction: OptionButton
var _length: OptionButton
var _start: Button
var _diagram: Control
var _counter: Label
var _record: Label
var _conclusion: OptionButton
var _ratio: SpinBox

func setup(params: Dictionary) -> void:
    _lengths = params.get("lengthsCm", [])
    _target_cycles = int(params.get("oscillations", 10))
    _angle = float(params.get("angleDegrees", 8))
    _gravity = float(params.get("gravity", 9.81))
    add_theme_constant_override("separation", 8)

    _prediction = _trend_picker("预测：摆越长，周期会…")
    var controls := HBoxContainer.new()
    controls.add_theme_constant_override("separation", 8)
    add_child(controls)
    _length = OptionButton.new()
    _length.custom_minimum_size = Vector2(130, 42)
    for length in _lengths:
        _length.add_item("%d 厘米" % int(length))
    _length.item_selected.connect(func(_index: int):
        _elapsed = 0
        _refresh()
    )
    controls.add_child(_length)
    _start = Button.new()
    _start.text = "测量 %d 次往返" % _target_cycles
    _start.size_flags_horizontal = Control.SIZE_EXPAND_FILL
    _start.pressed.connect(_begin_run)
    controls.add_child(_start)

    _diagram = Control.new()
    _diagram.custom_minimum_size.y = 120.0
    _diagram.draw.connect(_draw_pendulum)
    add_child(_diagram)
    _counter = Label.new()
    _counter.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    add_child(_counter)
    _record = Label.new()
    _record.add_theme_color_override("font_color", Palette.teal_dark())
    add_child(_record)
    _conclusion = _trend_picker("根据数据，摆越长，周期会…")
    var ratio_row := HBoxContainer.new()
    ratio_row.add_theme_constant_override("separation", 8)
    add_child(ratio_row)
    var ratio_label := Label.new()
    ratio_label.text = "最长周期 ÷ 最短周期"
    ratio_row.add_child(ratio_label)
    _ratio = SpinBox.new()
    _ratio.min_value = 0.0
    _ratio.max_value = 10.0
    _ratio.step = 0.01
    _ratio.custom_minimum_size = Vector2(100, 40)
    _ratio.value_changed.connect(func(_value: float): changed.emit())
    ratio_row.add_child(_ratio)
    set_process(false)
    _refresh()

func _trend_picker(caption: String) -> OptionButton:
    var picker := OptionButton.new()
    picker.custom_minimum_size.y = 42.0
    picker.add_item(caption)
    picker.add_item("变长")
    picker.add_item("不变")
    picker.add_item("变短")
    picker.item_selected.connect(func(_index: int): _refresh())
    add_child(picker)
    return picker

func _begin_run() -> void:
    if _running or _prediction.selected <= 0 or _lengths.is_empty():
        return
    _elapsed = 0
    _running = true
    set_process(true)
    _refresh()

func _process(delta: float) -> void:
    var period := _period()
    _elapsed = minf(_elapsed + delta * PLAYBACK_SPEED, period * _target_cycles)
    if _elapsed >= period * _target_cycles:
        var length := _selected_length()
        _runs[length] = {"lengthCm": length, "oscillations": _target_cycles, "totalSeconds": snappedf(_elapsed, 0.001)}
        _running = false
        set_process(false)
        _refresh()
    else:
        _update_readout()

func _selected_length() -> int:
    return int(_lengths[_length.selected])

func _period() -> float:
    return PendulumExperiment.period_seconds(_selected_length(), _gravity)

func _refresh() -> void:
    if _ratio == null:
        return
    _prediction.disabled = _running or not _runs.is_empty()
    _length.disabled = _running
    _start.disabled = _running or _prediction.selected <= 0 or _lengths.is_empty()
    _conclusion.disabled = not _all_measured()
    _ratio.editable = _all_measured()
    var lines: PackedStringArray = ["摆长　　总时间　　　周期"]
    for length in _lengths:
        var trial: Dictionary = _runs.get(int(length), {})
        if trial.is_empty():
            lines.append("%3d cm　　—　　　　—" % int(length))
        else:
            var seconds := float(trial.totalSeconds)
            lines.append("%3d cm　%6.2f s　　%.2f s" % [int(length), seconds, seconds / _target_cycles])
    _record.text = "\n".join(lines)
    _update_readout()
    changed.emit()

func _update_readout() -> void:
    if _lengths.is_empty():
        return
    var cycles := mini(_target_cycles, int(floor((_elapsed + 0.00001) / _period())))
    _counter.text = "固定 %.0f°、100 g、g = %.2f m/s² · %d/%d 次 · %.2f s（动画 5 倍速）" % [
        _angle, _gravity, cycles, _target_cycles, _elapsed]
    _diagram.queue_redraw()

func _draw_pendulum() -> void:
    if _lengths.is_empty():
        return
    var size_px := _diagram.size
    var pivot := Vector2(size_px.x * 0.5, 17.0)
    var radius := remap(float(_selected_length()), 25.0, 100.0, 43.0, 83.0)
    var theta := deg_to_rad(_angle) * cos(TAU * _elapsed / _period())
    var bob := pivot + Vector2(sin(theta), cos(theta)) * radius
    _diagram.draw_style_box(_diagram_style(), Rect2(Vector2.ZERO, size_px))
    _diagram.draw_line(pivot, pivot + Vector2(0, radius + 10), Color("#98b6a8"), 1.0)
    _diagram.draw_line(pivot - Vector2(23, 0), pivot + Vector2(23, 0), Color("#52665b"), 3.0, true)
    _diagram.draw_line(pivot, bob, Color("#416159"), 2.0, true)
    _diagram.draw_circle(bob, 10.0, Color("#bd712b"), true, -1.0, true)

func _diagram_style() -> StyleBoxFlat:
    var style := StyleBoxFlat.new()
    style.bg_color = Color("#e3eee4")
    style.set_corner_radius_all(8)
    return style

func _all_measured() -> bool:
    return not _lengths.is_empty() and _runs.size() == _lengths.size()

func progress_text() -> String:
    return "已记录 %d/%d 组" % [_runs.size(), _lengths.size()]

func is_complete() -> bool:
    return _all_measured() and not _running and _conclusion.selected > 0 and _ratio.value > 0.0

func get_payload() -> Dictionary:
    return {
        "prediction": TREND_IDS[_prediction.selected - 1],
        "runs": _runs.values(),
        "conclusion": TREND_IDS[_conclusion.selected - 1],
        "ratio": _ratio.value,
    }

func reset_board() -> void:
    _running = false
    set_process(false)
    _elapsed = 0
    _runs.clear()
    _prediction.select(0)
    _length.select(0)
    _conclusion.select(0)
    _ratio.set_value_no_signal(0.0)
    _refresh()
