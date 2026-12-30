extends VBoxContainer
## An optional comparison after a real run. Its slider never touches the
## graded observations or the student's prediction.

signal preview(input: float, result: float)

var _profile: Dictionary
var _model: String
var _slider := HSlider.new()
var _pair := Control.new()
var _feedback := Label.new()
var _reason := OptionButton.new()
var _reference := 0.0

func setup(params: Dictionary, profile: Dictionary) -> void:
    _profile = profile
    _model = params.model
    add_theme_constant_override("separation", 8)
    var question := Label.new()
    question.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    question.text = profile.question
    add_child(question)
    _pair.custom_minimum_size.y = 91
    _pair.draw.connect(_draw_pair)
    add_child(_pair)
    var row := HBoxContainer.new()
    add_child(row)
    _slider.min_value = profile.range[0]
    _slider.max_value = profile.range[1]
    _slider.step = profile.range[2]
    _slider.size_flags_horizontal = SIZE_EXPAND_FILL
    _slider.size_flags_vertical = SIZE_SHRINK_CENTER
    for key in ["slider","grabber_area","grabber_area_highlight"]:
        var track := StyleBoxFlat.new()
        track.bg_color = Color("#c3d7ce") if key == "slider" else Palette.teal()
        track.content_margin_top = 4
        track.content_margin_bottom = 4
        track.set_corner_radius_all(4)
        _slider.add_theme_stylebox_override(key,track)
    _slider.value_changed.connect(_compare)
    _button(row, "−", func(): _slider.value -= _slider.step)
    row.add_child(_slider)
    _button(row, "+", func(): _slider.value += _slider.step)
    var tools := HBoxContainer.new()
    add_child(tools)
    _button(tools, "固定为 A", func():
        _reference = _slider.value
        _compare(_slider.value))
    _button(tools, "提示", func(): _feedback.text = _profile.hint)
    _button(tools, "验证这一格", _check)
    _reason.add_item(profile.explain.prompt)
    for option in profile.explain.options:
        _reason.add_item(option)
    _reason.item_selected.connect(_interpret)
    _reason.custom_minimum_size.y = 42
    add_child(_reason)
    _feedback.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    add_child(_feedback)

func _button(row: HBoxContainer, caption: String, callback: Callable) -> void:
    var button := Button.new()
    button.text = caption
    button.pressed.connect(callback)
    button.custom_minimum_size = Vector2(46, 42)
    if caption.length() > 1:
        button.size_flags_horizontal = SIZE_EXPAND_FILL
    row.add_child(button)

func begin(input: float) -> void:
    _reference = input
    _slider.set_value_no_signal(input)
    _compare(_slider.value)

func _draw_pair() -> void:
    var font := get_theme_default_font()
    var first := ComparisonExperiment.measurement(_model, _reference)
    var second := ComparisonExperiment.measurement(_model, _slider.value)
    var maximum := maxf(maxf(first,second),_profile.limit) * 1.05
    var width := _pair.size.x - 216.0
    if width < 5.0:
        return
    _pair.draw_rect(Rect2(Vector2.ZERO,_pair.size),Color("#e4ede4"))
    for i in 2:
        var y := 20.0 + i * 28.0
        var value := _reference if i == 0 else _slider.value
        var amount := first if i == 0 else second
        var caption := "%s   %s %s" % ["A" if i == 0 else "B", String.num(value,3).trim_suffix(".0"), _profile.unit]
        _pair.draw_string(font,Vector2(11,y+5),caption,HORIZONTAL_ALIGNMENT_LEFT,99,16,Palette.ink())
        _pair.draw_rect(Rect2(111,y-5,width,10),Color("#c7dbd2"))
        _pair.draw_rect(Rect2(111,y-5,width*amount/maximum,10),Palette.teal() if i == 0 else Color("#bd6c26"))
        var result := String.num(amount,3).trim_suffix(".0") + " " + str(_profile.resultUnit)
        _pair.draw_string(font,Vector2(119+width,y+5),result,HORIZONTAL_ALIGNMENT_RIGHT,83,16,Palette.ink())
    var x := 111.0 + width * float(_profile.limit) / maximum
    _pair.draw_line(Vector2(x,9),Vector2(x,59),Palette.ink(),2.0)
    var legend := "竖线为目标值  %s %s" % [String.num(_profile.limit,3), _profile.resultUnit]
    _pair.draw_string(font,Vector2(111,80),legend,HORIZONTAL_ALIGNMENT_LEFT,-1,14,Palette.teal_dark())

func _compare(_input: float) -> void:
    _pair.queue_redraw()
    _reason.select(0)
    _reason.hide()
    _feedback.text = "拖动滑块改变 B 组条件，比较两组读数。"
    sync_display()

func sync_display() -> void:
    preview.emit(_slider.value, ComparisonExperiment.measurement(_model, _slider.value))

func _passes(value: float) -> bool:
    var result := ComparisonExperiment.measurement(_model, value)
    return result >= _profile.limit if _profile.rising else result <= _profile.limit

func _check() -> void:
    var lower := _slider.value - _slider.step
    if not _passes(_slider.value):
        _feedback.text = "还没有达标。试着往大调一格，再比较读数。"
    elif lower >= _slider.min_value and _passes(lower):
        _feedback.text = "已经符合条件了。再小一格还行吗？"
    else:
        _reference = lower
        _compare(_slider.value)
        _reason.show()
        _feedback.text = "找到边界了。A 是小一格的读数，对照它解释原因。"

func _interpret(index: int) -> void:
    _feedback.text = "解释正确 · " + _profile.explain.why if index == int(_profile.explain.answer) + 1 else "再想想 · " + _profile.hint
