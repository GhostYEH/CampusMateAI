extends VBoxContainer
## An optional comparison after a real run. Its slider never touches the
## graded observations or the student's prediction.

signal preview(input: float, result: float)

const PORTRAIT := "res://assets/garden/Heyu.svg"
const RULER := preload("res://scripts/teaching/activities/CourseRuler.gd")
var _profile: Dictionary
var _model: String
var _slider := RULER.new()
var _pair := Control.new()
var _feedback := Label.new()
var _reason := OptionButton.new()
var _reference := 0.0

func setup(params: Dictionary, profile: Dictionary) -> void:
    _profile = profile
    _model = params.model
    add_theme_constant_override("separation", 7)
    var intro := HBoxContainer.new()
    intro.add_theme_constant_override("separation", 10)
    add_child(intro)
    if ResourceLoader.exists(PORTRAIT):
        var heyu := TextureRect.new()
        heyu.texture = load(PORTRAIT)
        heyu.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
        heyu.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
        heyu.custom_minimum_size = Vector2(66,70)
        heyu.mouse_filter = Control.MOUSE_FILTER_IGNORE
        intro.add_child(heyu)
    var text := VBoxContainer.new()
    text.size_flags_horizontal = SIZE_EXPAND_FILL
    text.alignment = BoxContainer.ALIGNMENT_CENTER
    intro.add_child(text)
    var heading := Label.new()
    heading.text = "河羽的追问"
    heading.add_theme_font_size_override("font_size", 15)
    heading.add_theme_color_override("font_color", RULER.PIN)
    text.add_child(heading)
    var question := Label.new()
    question.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    question.text = profile.question
    question.add_theme_font_size_override("font_size", 18)
    question.add_theme_color_override("font_color", Palette.ink())
    text.add_child(question)
    _pair.custom_minimum_size.y = 66
    _pair.mouse_filter = Control.MOUSE_FILTER_IGNORE
    _pair.draw.connect(_draw_pair)
    add_child(_pair)
    var row := HBoxContainer.new()
    add_child(row)
    _slider.min_value = profile.range[0]
    _slider.max_value = profile.range[1]
    _slider.step = profile.range[2]
    _slider.accessibility_name = "B 组" + str(params.variable)
    _slider.tooltip_text = "%s，每格 %s" % [params.variable, _input_text(_slider.step)]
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
    _button(tools, "验证这一格", _check, true)
    _reason.add_item(profile.explain.prompt)
    for option in profile.explain.options:
        _reason.add_item(option)
    _reason.item_selected.connect(_interpret)
    style_control(_reason)
    add_child(_reason)
    _feedback.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    _feedback.add_theme_color_override("font_color", Palette.teal_dark())
    add_child(_feedback)

static func style_control(button: Button, primary := false) -> void:
    button.custom_minimum_size.y = 44
    button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
    for state in ["normal", "hover", "pressed", "hover_pressed", "disabled", "focus"]:
        var style := StyleBoxFlat.new()
        style.set_content_margin_all(5)
        style.set_corner_radius_all(22)
        style.bg_color = Color.TRANSPARENT
        var text := RULER.PIN
        if state == "focus":
            style.border_color = Palette.gold()
            style.set_border_width_all(2)
        elif state == "disabled":
            text = Color("#756750")
        elif primary:
            text = Palette.ivory_light()
            style.bg_color = RULER.PIN if state == "normal" else Palette.teal()
        elif state != "normal":
            style.bg_color = Color("#eeddbf")
        button.add_theme_stylebox_override(state, style)
        button.add_theme_color_override("font_color" if state=="normal" else "font_"+state+"_color",text)
    if button is OptionButton:
        button.fit_to_longest_item = false
        button.clip_text = true
        button.add_theme_color_override("font_color",Palette.ink())
        button.add_theme_constant_override("arrow_margin",8)
        button.tooltip_text = button.get_item_text(0)

func _button(row: HBoxContainer, caption: String, callback: Callable, primary := false) -> void:
    var button := Button.new()
    button.text = caption
    button.pressed.connect(callback)
    style_control(button,primary)
    button.custom_minimum_size.x = 44
    if caption.length() > 1:
        button.size_flags_horizontal = SIZE_EXPAND_FILL
    else:
        button.size_flags_vertical = SIZE_SHRINK_CENTER
        button.add_theme_font_size_override("font_size", 26)
        button.accessibility_name = "减小一格" if caption == "−" else "增大一格"
    row.add_child(button)

func begin(input: float) -> void:
    _reference = input
    _slider.set_value_no_signal(input)
    _compare(_slider.value)

func _input_text(value: float) -> String:
    var number := String.num(value,3).trim_suffix(".0")
    return number + " " + str(_profile.unit) if _profile.unit != "" else number

func _draw_pair() -> void:
    var font := get_theme_default_font()
    var width := _pair.size.x * 0.5
    if width < 95.0:
        return
    var compact := width < 176
    var caption_size := 16 if compact else 18
    var number_size := 18 if compact else 21
    for i in 2:
        var color := RULER.PIN if i == 0 else RULER.CURSOR
        var value := _reference if i == 0 else _slider.value
        var amount := ComparisonExperiment.measurement(_model,value)
        var result := String.num(amount,3).trim_suffix(".0") + " " + str(_profile.resultUnit)
        var left := i*width + maxf(4.0,(width-184)*0.5)
        var pos := Vector2(left+16,32)
        _pair.draw_circle(pos,15.5,color,true,-1,true)
        _pair.draw_arc(pos,13.5,0,TAU,32,RULER.HIGHLIGHT,1,true)
        _pair.draw_string(font,pos+Vector2(-12,6),"A" if i==0 else "B",HORIZONTAL_ALIGNMENT_CENTER,24,17,Color.WHITE)
        var caption := ("μ " if _profile.unit=="" else "") + _input_text(value)
        _pair.draw_string(font,Vector2(left+42,25),caption,HORIZONTAL_ALIGNMENT_LEFT,-1,caption_size,Palette.ink())
        _pair.draw_string(font,Vector2(left+42,53),result,HORIZONTAL_ALIGNMENT_LEFT,-1,number_size,color)
        if not compact:
            _symbol(Vector2(left+156,32),color)
    _pair.draw_line(Vector2(width,13),Vector2(width,51),Palette.stone(),1.0)

func _symbol(at: Vector2, tint: Color) -> void:
    # Miniature instrument marks, independent of platform emoji or icon fonts.
    _pair.draw_set_transform(at)
    match _model:
        "lever":
            _pair.draw_line(Vector2(-18,-7),Vector2(18,-7),tint,3)
            _pair.draw_polyline(PackedVector2Array([Vector2(-9,7),Vector2(-3,-6),Vector2(3,7),Vector2(-9,7)]),tint,2,true)
            for x in [-14,13]:
                _pair.draw_line(Vector2(x,-7), Vector2(x,4),tint,1.5)
                _pair.draw_circle(Vector2(x,6),3.8,Palette.gold(),true,-1,true)
        "ohm-current":
            _pair.draw_arc(Vector2.ZERO,14,0,TAU,36,tint,2,true)
            _pair.draw_arc(Vector2(0,4),12,-2.45,-.7,22,tint,1.5,true)
            _pair.draw_line(Vector2(0,4),Vector2(6,-6),Palette.gold(),2.5,true)
            _pair.draw_circle(Vector2(0,4),2.2,tint)
        "pendulum-period":
            _pair.draw_line(Vector2(-15,-13),Vector2(15,-13),tint,2)
            _pair.draw_line(Vector2(0,-13),Vector2(-9,8),tint,2,true)
            _pair.draw_arc(Vector2(0,-13),23,1.1,2.0,24,tint,1.5,true)
            _pair.draw_circle(Vector2(-9,8),5,Palette.gold(),true,-1,true)
        "sliding-friction":
            _pair.draw_polyline(PackedVector2Array([Vector2(-16,6),Vector2(-16,-3),Vector2(-10,-3),
                Vector2(-5,-10),Vector2(5,-10),Vector2(10,-3),Vector2(16,-3),Vector2(16,6),Vector2(-16,6)]),tint,2,true)
            for x in [-9,9]:
                _pair.draw_circle(Vector2(x,7),4,Palette.gold(),true,-1,true)
    _pair.draw_set_transform(Vector2.ZERO)

func _compare(_input: float) -> void:
    _slider.reference = _reference
    _pair.queue_redraw()
    _reason.select(0)
    _reason.hide()
    _feedback.text = "拖动 B 指针，和 A 组对照。每格 " + _input_text(_slider.step) + "。"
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
