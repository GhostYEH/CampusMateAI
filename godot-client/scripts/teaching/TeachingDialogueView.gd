class_name TeachingDialogueView
extends PanelContainer
## TeachingDialogueView — 分阶段课堂对话（非全屏、保留场景可见性）。
## 结构：身份条（姓名/角色/课程标题/副标题）+ 阶段轨 + 正文分段 + 公式区 + 示例/图示区
## + 选项区 + 右侧要点栏 + 诊断/提示区 + 底部动作。只消费 LessonSpec / LessonRuntime，不判定。

signal advance_requested
signal hint_requested
signal check_submitted(option_id: String)
signal application_requested
signal finish_requested
signal closed

var _lesson: LessonSpec
var _runtime: LessonRuntime
var _speaker_label: Label
var _role_label: Label
var _title_label: Label
var _subtitle_label: Label
var _stage_rail: HBoxContainer
var _counter_label: Label
var _body_label: Label
var _formula_panel: PanelContainer
var _formula_box: VBoxContainer
var _example_panel: PanelContainer
var _example_box: VBoxContainer
var _side_box: VBoxContainer
var _side_title: Label
var _options_host: GridContainer
var _feedback_panel: PanelContainer
var _feedback_title: Label
var _feedback_body: Label
var _hint_panel: PanelContainer
var _hint_label: Label
var _perf_box: VBoxContainer
var _primary: Button
var _hint_button: Button
var _close_button: Button
var _selected_option := ""
var _option_buttons: Array = []
var _options_locked := false
var _body_scroll: ScrollContainer

func _ready() -> void:
    name = "TeachingDialogue"
    set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
    add_theme_stylebox_override("panel", _style(Color(0.969, 0.949, 0.906, 0.985), Palette.gold(), 0.99))
    clip_contents = true
    _build()
    visible = false
    _apply_theme()
    _apply_panel_bounds()
    get_viewport().size_changed.connect(_apply_panel_bounds)

func _apply_theme() -> void:
    var f := load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
    if f != null and theme != null:
        theme.default_font = f

func _apply_panel_bounds() -> void:
    var vp := get_viewport().get_visible_rect().size
    var compact := WorldAdapter.is_shell() and _runtime != null and _runtime.current_kind() in ["introduction","concept"]
    var panel_h := minf(360.0 if compact else 560.0, vp.y * .65)
    offset_left = -540
    offset_right = 540
    offset_bottom = -16
    offset_top = offset_bottom - panel_h

func _style(bg: Color, border: Color, alpha: float = 0.95) -> StyleBoxFlat:
    var style := StyleBoxFlat.new()
    style.bg_color = Color(bg.r, bg.g, bg.b, alpha)
    style.border_color = border
    style.set_border_width_all(2)
    style.set_corner_radius_all(12)
    style.content_margin_left = 8
    style.content_margin_right = 8
    style.content_margin_top = 8
    style.content_margin_bottom = 8
    style.shadow_color = Color(0.05, 0.08, 0.07, 0.30)
    style.shadow_size = 10
    style.shadow_offset = Vector2(0, 4)
    return style

func _chip_style(bg: Color, border: Color) -> StyleBoxFlat:
    var style := StyleBoxFlat.new()
    style.bg_color = bg
    style.border_color = border
    style.set_border_width_all(1)
    style.set_corner_radius_all(8)
    style.content_margin_left = 8
    style.content_margin_right = 8
    style.content_margin_top = 2
    style.content_margin_bottom = 2
    return style

func _build() -> void:
    var margin := MarginContainer.new()
    margin.add_theme_constant_override("margin_left", 20)
    margin.add_theme_constant_override("margin_right", 20)
    margin.add_theme_constant_override("margin_top", 12)
    margin.add_theme_constant_override("margin_bottom", 12)
    add_child(margin)
    var root := VBoxContainer.new()
    root.add_theme_constant_override("separation", 8)
    margin.add_child(root)

    # —— 身份条 ——
    var header := HBoxContainer.new()
    header.add_theme_constant_override("separation", 10)
    root.add_child(header)
    var avatar := PanelContainer.new()
    avatar.custom_minimum_size = Vector2(44, 44)
    avatar.add_theme_stylebox_override("panel", _chip_style(Palette.teal(), Palette.teal_dark()))
    var avatar_label := Label.new()
    avatar_label.text = "师"
    avatar_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
    avatar_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
    avatar_label.add_theme_font_size_override("font_size", 22)
    avatar_label.add_theme_color_override("font_color", Palette.ivory_light())
    avatar.add_child(avatar_label)
    header.add_child(avatar)
    var identity := VBoxContainer.new()
    identity.add_theme_constant_override("separation", 1)
    header.add_child(identity)
    var name_row := HBoxContainer.new()
    name_row.add_theme_constant_override("separation", 8)
    identity.add_child(name_row)
    _speaker_label = Label.new()
    _speaker_label.add_theme_font_size_override("font_size", 20)
    _speaker_label.add_theme_color_override("font_color", Palette.teal())
    name_row.add_child(_speaker_label)
    _role_label = Label.new()
    _role_label.add_theme_font_size_override("font_size", 12)
    _role_label.add_theme_color_override("font_color", Palette.stone_dark())
    name_row.add_child(_role_label)
    var title_row := HBoxContainer.new()
    title_row.add_theme_constant_override("separation", 8)
    identity.add_child(title_row)
    _title_label = Label.new()
    _title_label.add_theme_font_size_override("font_size", 16)
    _title_label.add_theme_color_override("font_color", Palette.gold())
    title_row.add_child(_title_label)
    _subtitle_label = Label.new()
    _subtitle_label.add_theme_font_size_override("font_size", 12)
    _subtitle_label.add_theme_color_override("font_color", Palette.stone_dark())
    title_row.add_child(_subtitle_label)
    header.add_spacer(false)
    _close_button = Button.new()
    _close_button.text = "×"
    _close_button.tooltip_text = "暂离课堂（进度已保存，Esc）"
    _close_button.custom_minimum_size = Vector2(38, 38)
    _close_button.size_flags_vertical = Control.SIZE_SHRINK_CENTER
    _close_button.add_theme_font_size_override("font_size", 20)
    _close_button.pressed.connect(func(): closed.emit())
    header.add_child(_close_button)

    # —— 阶段轨（独立一行，不挤身份条） ——
    _stage_rail = HBoxContainer.new()
    _stage_rail.add_theme_constant_override("separation", 5)
    root.add_child(_stage_rail)

    # —— 主内容 ——
    var content := HBoxContainer.new()
    content.add_theme_constant_override("separation", 16)
    content.size_flags_vertical = Control.SIZE_EXPAND_FILL
    root.add_child(content)

    var left := VBoxContainer.new()
    left.add_theme_constant_override("separation", 6)
    left.size_flags_horizontal = Control.SIZE_EXPAND_FILL
    content.add_child(left)
    var scroll := ScrollContainer.new()
    scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
    scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
    _body_scroll = scroll
    left.add_child(scroll)
    var body_box := VBoxContainer.new()
    body_box.add_theme_constant_override("separation", 8)
    body_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
    scroll.add_child(body_box)

    _counter_label = Label.new()
    _counter_label.add_theme_font_size_override("font_size", 12)
    _counter_label.add_theme_color_override("font_color", Palette.stone_dark())
    body_box.add_child(_counter_label)
    _body_label = Label.new()
    _body_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    _body_label.add_theme_font_size_override("font_size", 18)
    _body_label.add_theme_color_override("font_color", Palette.ink())
    _body_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
    body_box.add_child(_body_label)

    _formula_panel = PanelContainer.new()
    _formula_panel.add_theme_stylebox_override("panel", _chip_style(Palette.ivory_light(), Palette.stone()))
    var formula_margin := MarginContainer.new()
    formula_margin.add_theme_constant_override("margin_left", 10)
    formula_margin.add_theme_constant_override("margin_right", 10)
    formula_margin.add_theme_constant_override("margin_top", 6)
    formula_margin.add_theme_constant_override("margin_bottom", 6)
    _formula_panel.add_child(formula_margin)
    var formula_box := VBoxContainer.new()
    formula_box.add_theme_constant_override("separation", 4)
    formula_margin.add_child(formula_box)
    var formula_title := Label.new()
    formula_title.text = "公式"
    formula_title.add_theme_font_size_override("font_size", 13)
    formula_title.add_theme_color_override("font_color", Palette.teal())
    formula_box.add_child(formula_title)
    _formula_box = VBoxContainer.new()
    _formula_box.add_theme_constant_override("separation", 2)
    formula_box.add_child(_formula_box)
    body_box.add_child(_formula_panel)

    _example_panel = PanelContainer.new()
    _example_panel.add_theme_stylebox_override("panel", _chip_style(Palette.ivory_light(), Palette.stone()))
    var example_margin := MarginContainer.new()
    example_margin.add_theme_constant_override("margin_left", 10)
    example_margin.add_theme_constant_override("margin_right", 10)
    example_margin.add_theme_constant_override("margin_top", 6)
    example_margin.add_theme_constant_override("margin_bottom", 6)
    _example_panel.add_child(example_margin)
    _example_box = VBoxContainer.new()
    _example_box.add_theme_constant_override("separation", 4)
    example_margin.add_child(_example_box)
    var example_title := Label.new()
    example_title.text = "示例 / 图示"
    example_title.add_theme_font_size_override("font_size", 13)
    example_title.add_theme_color_override("font_color", Palette.teal())
    _example_box.add_child(example_title)
    body_box.add_child(_example_panel)

    _options_host = GridContainer.new()
    _options_host.columns = 2
    _options_host.add_theme_constant_override("h_separation", 8)
    _options_host.add_theme_constant_override("v_separation", 6)
    _options_host.size_flags_horizontal = Control.SIZE_EXPAND_FILL
    body_box.add_child(_options_host)

    _perf_box = VBoxContainer.new()
    _perf_box.add_theme_constant_override("separation", 2)
    body_box.add_child(_perf_box)

    var side := VBoxContainer.new()
    side.custom_minimum_size = Vector2(280, 0)
    side.add_theme_constant_override("separation", 6)
    content.add_child(side)
    _side_title = Label.new()
    _side_title.add_theme_font_size_override("font_size", 14)
    _side_title.add_theme_color_override("font_color", Palette.teal())
    side.add_child(_side_title)
    var side_scroll := ScrollContainer.new()
    side_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
    side_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
    side_scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_AUTO
    side.add_child(side_scroll)
    _side_box = VBoxContainer.new()
    _side_box.add_theme_constant_override("separation", 4)
    _side_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
    side_scroll.add_child(_side_box)

    # —— 诊断 / 提示（上下排列，互不遮挡） ——
    _feedback_panel = PanelContainer.new()
    _feedback_panel.add_theme_stylebox_override("panel", _style(Color(0.94, 0.98, 0.94, 1.0), Palette.success(), 1.0))
    _feedback_panel.visible = false
    root.add_child(_feedback_panel)
    var fb_margin := MarginContainer.new()
    fb_margin.add_theme_constant_override("margin_left", 10)
    fb_margin.add_theme_constant_override("margin_right", 10)
    fb_margin.add_theme_constant_override("margin_top", 4)
    fb_margin.add_theme_constant_override("margin_bottom", 4)
    _feedback_panel.add_child(fb_margin)
    var fb_box := VBoxContainer.new()
    fb_box.add_theme_constant_override("separation", 2)
    fb_margin.add_child(fb_box)
    _feedback_title = Label.new()
    _feedback_title.add_theme_font_size_override("font_size", 16)
    _feedback_title.add_theme_color_override("font_color", Palette.success())
    fb_box.add_child(_feedback_title)
    _feedback_body = Label.new()
    _feedback_body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    _feedback_body.add_theme_font_size_override("font_size", 15)
    _feedback_body.add_theme_color_override("font_color", Palette.ink())
    fb_box.add_child(_feedback_body)

    _hint_panel = PanelContainer.new()
    _hint_panel.add_theme_stylebox_override("panel", _style(Color(0.91, 0.96, 0.97, 1.0), Palette.water(), 1.0))
    _hint_panel.visible = false
    root.add_child(_hint_panel)
    var hint_margin := MarginContainer.new()
    hint_margin.add_theme_constant_override("margin_left", 12)
    hint_margin.add_theme_constant_override("margin_right", 12)
    hint_margin.add_theme_constant_override("margin_top", 6)
    hint_margin.add_theme_constant_override("margin_bottom", 6)
    _hint_panel.add_child(hint_margin)
    _hint_label = Label.new()
    _hint_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    _hint_label.add_theme_font_size_override("font_size", 15)
    _hint_label.add_theme_color_override("font_color", Palette.ink())
    hint_margin.add_child(_hint_label)

    var footer := HBoxContainer.new()
    footer.add_theme_constant_override("separation", 8)
    footer.alignment = BoxContainer.ALIGNMENT_END
    root.add_child(footer)
    _hint_button = Button.new()
    _hint_button.text = "请求提示"
    _hint_button.custom_minimum_size = Vector2(140, 40)
    _hint_button.pressed.connect(func(): hint_requested.emit())
    footer.add_child(_hint_button)
    var leave := Button.new()
    leave.text = "暂离"
    leave.custom_minimum_size = Vector2(90, 40)
    leave.pressed.connect(func(): closed.emit())
    footer.add_child(leave)
    _primary = Button.new()
    _primary.text = "继续"
    _primary.custom_minimum_size = Vector2(230, 40)
    _primary.pressed.connect(_on_primary)
    footer.add_child(_primary)

func open_for(lesson: LessonSpec, runtime: LessonRuntime) -> void:
    _lesson = lesson
    _runtime = runtime
    visible = true
    _feedback_panel.visible = false
    _hint_panel.visible = false
    var npc := WorldAdapter.get_npc(lesson.npc_id)
    _role_label.text = str(npc.get("title", "授课老师")) if WorldAdapter.is_shell() else str(npc.get("role", npc.get("title", "")))
    _title_label.text = lesson.title
    _subtitle_label.text = lesson.subtitle if lesson.subtitle != "" else lesson.kp_title()
    show_step(runtime.step_index, runtime.current_step())

func show_step(_step_index: int, step: Dictionary) -> void:
    if _lesson == null or _runtime == null:
        return
    _selected_option = ""
    _options_locked = false
    _feedback_panel.visible = false
    _hint_panel.visible = false
    _clear(_formula_box)
    _clear(_example_box)
    _clear(_side_box)
    _clear(_options_host)
    _clear(_perf_box)
    _option_buttons.clear()
    var kind := str(step.get("kind", ""))
    _speaker_label.text = str(step.get("speaker", _lesson.kp_title()))
    _counter_label.text = "第 %d/%d 段 · 共 %d 步" % [
        _runtime.page_index + 1, _runtime.page_count(), _lesson.step_count()
    ]
    _build_stage_rail(kind)
    print("[TeachingUI] step=%d/%d kind=%s page=%d/%d" % [_runtime.step_index + 1, _lesson.step_count(), kind, _runtime.page_index + 1, _runtime.page_count()])
    var text := _runtime.current_page_text()
    if text == "":
        text = str(step.get("prompt", ""))
    _body_label.text = text
    _body_label.visible = text != ""

    _build_formulas(step)
    _build_example(step)
    _build_side(step, kind)
    if kind == TeachingContract.STEP_CHECK:
        _build_options(step)
    if kind == TeachingContract.STEP_SUMMARY:
        _build_performance()
    if _body_scroll != null:
        _body_scroll.scroll_vertical = 0
    _refresh_primary(step, kind)
    if WorldAdapter.is_shell():
        _apply_panel_bounds()
        _primary.add_theme_stylebox_override("normal",_button_style(Color("#155b5d"),Color("#cba45d")))
        _primary.add_theme_color_override("font_color",Color("#fff6d9"))
        _primary.add_theme_color_override("font_hover_color",Color("#163f42"))
    _hint_button.visible = not (step.get("hints", []) as Array).is_empty()

func _build_stage_rail(current_kind: String) -> void:
    _clear(_stage_rail)
    for step_value in _lesson.steps:
        if typeof(step_value) != TYPE_DICTIONARY:
            continue
        var step: Dictionary = step_value
        var kind := str(step.get("kind", ""))
        var chip := PanelContainer.new()
        var step_idx := _lesson.steps.find(step)
        var is_current := kind == current_kind
        var is_done := step_idx < _runtime.step_index
        var bg := Palette.ivory_light()
        var border := Palette.stone_dark()
        var color := Palette.stone_dark()
        var label_text := TeachingContract.stage_label(kind)
        if is_current:
            bg = Palette.gold_light()
            border = Palette.gold()
            color = Palette.ink()
        elif is_done:
            bg = Palette.teal_light()
            border = Palette.teal()
            color = Palette.ivory_light()
            label_text = "✓ " + label_text
        chip.add_theme_stylebox_override("panel", _chip_style(bg, border))
        var label := Label.new()
        label.text = label_text
        label.add_theme_font_size_override("font_size", 12)
        label.add_theme_color_override("font_color", color)
        chip.add_child(label)
        _stage_rail.add_child(chip)

func _build_formulas(step: Dictionary) -> void:
    var formulas: Array = step.get("formulas", [])
    _formula_panel.visible = not formulas.is_empty()
    if formulas.is_empty():
        return
    for value in formulas:
        if typeof(value) != TYPE_DICTIONARY:
            continue
        var formula: Dictionary = value
        var view := FormulaView.new()
        _formula_box.add_child(view)
        view.set_formula(str(formula.get("latex", "")), str(formula.get("caption", "")))

func _build_example(step: Dictionary) -> void:
    var figure: Dictionary = step.get("figure", {})
    var takeaway := str(step.get("takeaway", ""))
    var prompt := str(step.get("prompt", ""))
    var has_figure := not figure.is_empty()
    var has_takeaway := takeaway.strip_edges() != ""
    var has_prompt := prompt.strip_edges() != ""
    _example_panel.visible = has_figure or has_takeaway or has_prompt
    if not _example_panel.visible:
        return
    if has_prompt:
        _example_box.add_child(_bullet(prompt, Palette.ink(), 15))
    if has_figure:
        _example_box.add_child(_bullet("图示：" + str(figure.get("caption", "")), Palette.stone_dark(), 14))
    if has_takeaway:
        _example_box.add_child(_bullet("关键：" + takeaway, Palette.gold(), 15))

func _build_side(step: Dictionary, kind: String) -> void:
    match kind:
        TeachingContract.STEP_INTRO:
            _side_title.text = "本节目标"
            for value in step.get("objectives", []):
                _side_box.add_child(_bullet("· " + str(value), Palette.ink()))
        TeachingContract.STEP_CONCEPT:
            _side_title.text = "关键术语"
            for value in step.get("keyTerms", []):
                if typeof(value) != TYPE_DICTIONARY:
                    continue
                var term: Dictionary = value
                var box := VBoxContainer.new()
                box.add_theme_constant_override("separation", 0)
                box.add_child(_bullet(str(term.get("term", "")), Palette.teal(), 16))
                box.add_child(_bullet(str(term.get("def", "")), Palette.stone_dark(), 14))
                _side_box.add_child(box)
        TeachingContract.STEP_EXPLANATION:
            _side_title.text = "公式与原理"
            _side_box.add_child(_bullet("公式在左侧独立区域排版；阅读顺序：定义 → 方向 → 键角。", Palette.ink(), 14))
        TeachingContract.STEP_EXAMPLE:
            _side_title.text = "示例要点"
            for value in step.get("pages", []):
                _side_box.add_child(_bullet("· " + str(value), Palette.stone_dark(), 14))
            if step.has("takeaway"):
                _side_box.add_child(_bullet("关键：" + str(step.get("takeaway", "")), Palette.gold(), 15))
        TeachingContract.STEP_CHECK:
            _side_title.text = "作答说明"
            _side_box.add_child(_bullet("点选或按数字键 1–4 选择，Enter 提交；方向键切换选项。", Palette.ink(), 14))
            _side_box.add_child(_bullet("答错会给出诊断；提示分层给出，不会直接给答案。", Palette.stone_dark(), 13))
            _side_box.add_child(_bullet("已用提示：%d" % _runtime.hints_used, Palette.gold(), 13))
        TeachingContract.STEP_APPLICATION:
            _side_title.text = "实践任务"
            var activity := _lesson.get_activity(str(step.get("activityId", "")))
            _side_box.add_child(_bullet("设备：" + _lesson.station_name(), Palette.teal(), 15))
            var activity_prompt := str(activity.get("interaction", {}).get("params", {}).get("prompt", ""))
            if activity_prompt != "":
                _side_box.add_child(_bullet(activity_prompt, Palette.ink(), 14))
            if str(step.get("guidance", "")) != "":
                _side_box.add_child(_bullet(str(step.get("guidance", "")), Palette.gold(), 14))
        TeachingContract.STEP_SUMMARY:
            _side_title.text = "本节要点"
            for value in step.get("points", []):
                _side_box.add_child(_bullet("· " + str(value), Palette.ink(), 14))
            if step.has("next"):
                _side_box.add_child(_bullet("下一节：" + str(step.get("next", "")), Palette.teal(), 14))
        _:
            _side_title.text = ""

func _build_options(step: Dictionary) -> void:
    var activity := _lesson.get_activity(str(step.get("activityId", "")))
    var options: Array = activity.get("interaction", {}).get("params", {}).get("options", [])
    if options.is_empty():
        _options_host.add_child(_bullet("该检查没有配置选项。", Palette.danger(), 14))
        return
    for value in options:
        if typeof(value) != TYPE_DICTIONARY:
            continue
        var option: Dictionary = value
        var index := _option_buttons.size()
        var button := Button.new()
        button.text = "%d. %s" % [index + 1, str(option.get("text", ""))]
        button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
        button.custom_minimum_size = Vector2(280, 44)
        button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
        button.focus_mode = Control.FOCUS_ALL
        button.add_theme_font_size_override("font_size", 15)
        button.alignment = HORIZONTAL_ALIGNMENT_LEFT
        var option_id := str(option.get("id", ""))
        button.pressed.connect(func(): _on_option_selected(option_id, button))
        _options_host.add_child(button)
        _option_buttons.append(button)

func _build_performance() -> void:
    if _runtime == null:
        return
    var first_pass := _runtime.check_passed and _runtime.check_attempts <= 1
    var pass_text := "是" if first_pass else "否"
    _perf_box.add_child(_bullet("本次表现：答题 %d 次 · 提示 %d 次 · 首次通过：%s" % [
        _runtime.check_attempts, _runtime.hints_used, pass_text
    ], Palette.teal(), 15))
    if str(_runtime.current_step().get("completion", "")) != "":
        _perf_box.add_child(_bullet(str(_runtime.current_step().get("completion", "")), Palette.stone_dark(), 14))

func _bullet(text: String, color: Color, font_size: int = 15) -> Label:
    var label := Label.new()
    label.text = text
    label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    label.add_theme_font_size_override("font_size", font_size)
    label.add_theme_color_override("font_color", color)
    label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
    return label

func _button_style(bg: Color, border: Color) -> StyleBoxFlat:
    return preload("res://scripts/ui/ButtonShape.gd").capsule(_chip_style(bg, border))

func _on_option_selected(option_id: String, button: Button) -> void:
    if _options_locked:
        return
    _selected_option = option_id
    for other in _option_buttons:
        if other is Button:
            other.modulate = Color.WHITE
            other.remove_theme_stylebox_override("normal")
            other.remove_theme_stylebox_override("hover")
    button.modulate = Palette.gold_light()
    var selected := _button_style(Palette.gold_light(), Palette.gold())
    button.add_theme_stylebox_override("normal", selected)
    button.add_theme_stylebox_override("hover", selected)
    if _runtime != null and _runtime.current_kind() == TeachingContract.STEP_CHECK:
        _primary.disabled = false

func show_check_result(result: Dictionary) -> void:
    _feedback_panel.visible = true
    var ok := bool(result.get("ok", false))
    _feedback_panel.add_theme_stylebox_override("panel", _style(
        Color(0.94, 0.98, 0.94, 1.0) if ok else Color(0.99, 0.92, 0.88, 1.0),
        Palette.success() if ok else Palette.danger(), 1.0))
    _feedback_title.add_theme_color_override("font_color", Palette.success() if ok else Palette.danger())
    if ok:
        _options_locked = true
        for button in _option_buttons:
            if button is Button:
                button.disabled = true
        _feedback_title.text = "回答正确"
        _feedback_body.text = str(result.get("feedback", ""))
        _primary.text = "继续"
        _primary.disabled = false
        _hint_button.visible = false
    else:
        _feedback_title.text = "诊断：" + _diagnosis_title(str(result.get("code", "")))
        var lines: Array = []
        if str(result.get("feedback", "")) != "":
            lines.append(str(result.get("feedback", "")))
        if str(result.get("diagnosis", "")) != "":
            lines.append("问题： " + str(result.get("diagnosis", "")))
        if str(result.get("remedy", "")) != "":
            lines.append("建议： " + str(result.get("remedy", "")))
        _feedback_body.text = "\n".join(lines)
        _primary.text = "重新作答"
        _primary.disabled = false
        _hint_button.visible = true

func _diagnosis_title(code: String) -> String:
    match code:
        "wrong", "wrong-option":
            return "概念混淆"
        "repeated":
            return "重复作答"
        "incomplete":
            return "未完成作答"
        "check-required":
            return "需要先完成检查"
        "illegal-token":
            return "非法操作"
        "wrong-slot":
            return "位置错误"
        "no-options":
            return "检查未配置选项"
        _:
            return "未通过"

func show_hint(hint: Dictionary) -> void:
    _hint_panel.visible = true
    var total := int(hint.get("total", 0))
    var level := int(hint.get("level", 0))
    var prefix := "提示"
    if total > 0:
        prefix = "提示 %d / %d" % [level, total]
    _hint_label.text = prefix + "：" + str(hint.get("text", ""))

func clear_feedback() -> void:
    _feedback_panel.visible = false
    _hint_panel.visible = false

func _refresh_primary(step: Dictionary, kind: String) -> void:
    _primary.disabled = false
    match kind:
        TeachingContract.STEP_CHECK:
            _primary.text = "提交答案"
            _primary.disabled = _selected_option == ""
        TeachingContract.STEP_APPLICATION:
            _primary.text = "离开对话，前往实验台"
        TeachingContract.STEP_SUMMARY:
            _primary.text = "关闭回顾" if _runtime.completed_flag else "完成本节"
        _:
            if _runtime != null and _runtime.has_more_pages():
                _primary.text = "继续阅读"
            elif _runtime != null and _runtime.is_last_step():
                _primary.text = "完成本节"
            else:
                _primary.text = "下一步"

func _on_primary() -> void:
    if _runtime == null:
        return
    if _runtime.completed_flag:
        closed.emit()
        return
    var kind := _runtime.current_kind()
    if kind == TeachingContract.STEP_CHECK:
        if _runtime.check_passed:
            advance_requested.emit()
            return
        if _selected_option == "":
            return
        check_submitted.emit(_selected_option)
        return
    if kind == TeachingContract.STEP_APPLICATION:
        application_requested.emit()
        return
    if kind == TeachingContract.STEP_SUMMARY:
        finish_requested.emit()
        return
    advance_requested.emit()

func close_panel() -> void:
    visible = false
    _feedback_panel.visible = false
    _hint_panel.visible = false

# —— 键盘可用：1–4 直选、Tab/方向键聚焦、Enter 提交/推进、Esc 关闭 ——

func _unhandled_input(event: InputEvent) -> void:
    if not visible:
        return
    if event is InputEventKey and event.pressed and not event.echo:
        var key: Key = event.keycode
        if key == KEY_ESCAPE:
            closed.emit()
            get_viewport().set_input_as_handled()
            return
        if _runtime == null:
            return
        var kind := _runtime.current_kind()
        if key == KEY_H and _hint_button.visible:
            hint_requested.emit()
            get_viewport().set_input_as_handled()
            return
        if kind == TeachingContract.STEP_CHECK and not _options_locked:
            var digit := _digit_index(key)
            if digit >= 0 and digit < _option_buttons.size():
                var button := _option_buttons[digit] as Button
                _on_option_selected(str(_option_id_at(digit)), button)
                get_viewport().set_input_as_handled()
                return
            if key == KEY_LEFT or key == KEY_RIGHT or key == KEY_UP or key == KEY_DOWN:
                _focus_option(1 if key == KEY_RIGHT or key == KEY_DOWN else -1)
                get_viewport().set_input_as_handled()
                return
        if key == KEY_ENTER or key == KEY_KP_ENTER:
            if kind == TeachingContract.STEP_CHECK:
                if _runtime.check_passed:
                    advance_requested.emit()
                elif _selected_option != "":
                    check_submitted.emit(_selected_option)
            elif kind == TeachingContract.STEP_APPLICATION:
                application_requested.emit()
            elif kind == TeachingContract.STEP_SUMMARY:
                _on_primary()
            else:
                advance_requested.emit()
            get_viewport().set_input_as_handled()

func _digit_index(key: Key) -> int:
    match key:
        KEY_1, KEY_KP_1:
            return 0
        KEY_2, KEY_KP_2:
            return 1
        KEY_3, KEY_KP_3:
            return 2
        KEY_4, KEY_KP_4:
            return 3
    return -1

func _option_id_at(index: int) -> String:
    if index < 0 or index >= _option_buttons.size():
        return ""
    var activity := _lesson.get_activity(str(_runtime.current_step().get("activityId", "")))
    var options: Array = activity.get("interaction", {}).get("params", {}).get("options", [])
    if index < options.size() and typeof(options[index]) == TYPE_DICTIONARY:
        return str((options[index] as Dictionary).get("id", ""))
    return ""

func _focus_option(delta: int) -> void:
    if _option_buttons.is_empty():
        return
    var owner := get_viewport().gui_get_focus_owner()
    var current := _option_buttons.find(owner)
    var next := 0
    if current >= 0:
        next = wrapi(current + delta, 0, _option_buttons.size())
    (_option_buttons[next] as Button).grab_focus()

func _clear(node: Node) -> void:
    for child in node.get_children():
        node.remove_child(child)
        child.queue_free()
