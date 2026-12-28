class_name ConstructBoard
extends VBoxContainer
## ConstructBoard — construct.placement 操作盘（Agent B）。
## 鼠标：点选 token 再点槽位，或拖拽 token 到槽位；点已放置槽位可取回，可替换。
## 键盘：Tab 在控件间移动焦点；方向键在槽位间移动；Enter 放置/取回；
##       Backspace/Delete 取回当前槽位；R 重置；Esc 请求关闭。
## 只采集 payload，不做对错判定；kind 不匹配仅给本地视觉警示，判定只由 Validator 给出。

signal changed
signal close_requested

const SLOT_SIZE := 50.0
const BOARD_MIN := Vector2(500.0, 260.0)
const TOKEN_COLS := 6
const TOKEN_SIZE := Vector2(78.0, 34.0)

var _params: Dictionary = {}
var _slots: Array = []
var _tokens: Array = []
var _placements: Dictionary = {}
var _selected_token := ""
var _word := "C"
var _required_kind := "hydrogen"
var _required_count := 4
var _board: Control
var _slot_buttons: Dictionary = {}
var _token_buttons: Dictionary = {}
var _tray: GridContainer
var _tray_root: VBoxContainer
var _status: Label
var _focus_slot := -1
var _wrong_slots: Array = []
var _warn_slot := ""
var _warn_timer := 0.0
var _font: Font

func setup(params: Dictionary) -> void:
    _params = params
    _slots = params.get("slots", [])
    _tokens = params.get("tokens", [])
    _required_kind = str(params.get("requiredKind", "hydrogen"))
    _required_count = int(params.get("requiredCount", 4))
    _word = str(params.get("centerLabel", "C"))
    _font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
    _placements = {}
    _selected_token = ""
    _wrong_slots = []
    _warn_slot = ""
    _warn_timer = 0.0
    size_flags_vertical = Control.SIZE_SHRINK_BEGIN
    add_theme_constant_override("separation", 6)

    var guide := Label.new()
    guide.text = "操作：点选托盘粒子再点槽位，或直接拖拽到槽位；点已放置的槽位可取回。"
    guide.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    guide.add_theme_font_size_override("font_size", 13)
    guide.add_theme_color_override("font_color", Palette.stone_dark())
    add_child(guide)

    _board = BoardSurface.new()
    _board.custom_minimum_size = BOARD_MIN
    _board.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
    _board.mouse_filter = Control.MOUSE_FILTER_PASS
    _board.draw.connect(_on_board_draw)
    add_child(_board)

    _tray_root = VBoxContainer.new()
    _tray_root.add_theme_constant_override("separation", 6)
    var tray_header := HBoxContainer.new()
    tray_header.add_theme_constant_override("separation", 8)
    _tray_root.add_child(tray_header)
    var tray_title := Label.new()
    tray_title.text = "托盘（R 重置 · Esc 离开）"
    tray_title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
    tray_title.add_theme_font_size_override("font_size", 13)
    tray_title.add_theme_color_override("font_color", Palette.stone_dark())
    tray_header.add_child(tray_title)
    var reset := Button.new()
    reset.text = "重置"
    reset.custom_minimum_size = Vector2(76, 34)
    reset.focus_mode = Control.FOCUS_ALL
    reset.add_theme_stylebox_override("focus", _focus_style())
    reset.pressed.connect(func(): reset_board())
    tray_header.add_child(reset)

    _tray = GridContainer.new()
    _tray.columns = TOKEN_COLS
    _tray.add_theme_constant_override("h_separation", 8)
    _tray.add_theme_constant_override("v_separation", 6)
    _tray_root.add_child(_tray)
    add_child(_tray_root)

    _status = Label.new()
    _status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    _status.add_theme_font_size_override("font_size", 13)
    _status.add_theme_color_override("font_color", Palette.gold())
    add_child(_status)
    _refresh()

# —— 盘面绘制 ——

func _on_board_draw() -> void:
    var size_value := _board.size
    if size_value.x <= 0.0:
        size_value = BOARD_MIN
    _board.draw_rect(Rect2(Vector2.ZERO, size_value), Color(0.976, 0.961, 0.925, 1.0), true)
    _board.draw_rect(Rect2(Vector2.ZERO, size_value), Palette.stone(), false, 2.0)
    var center := Vector2(size_value.x * 0.5, size_value.y * 0.536)
    var scale := Vector2(size_value.x * 0.36, size_value.y * 0.288)
    for value in _slots:
        if typeof(value) != TYPE_DICTIONARY:
            continue
        var slot: Dictionary = value
        var pos := _slot_position(slot, center, scale)
        var kind := str(slot.get("kind", ""))
        var color := Palette.teal() if kind == "sp3" else Palette.stone_dark()
        _board.draw_line(center, pos, color, 3.0 if kind == "sp3" else 2.0, true)
        _board.draw_circle(pos, SLOT_SIZE * 0.5 + 4.0, Color(color.r, color.g, color.b, 0.10))
        var angle := str(slot.get("angle", ""))
        var label := str(slot.get("label", ""))
        _board.draw_string(_font, pos + Vector2(-30.0, SLOT_SIZE * 0.5 + 14.0), angle, HORIZONTAL_ALIGNMENT_LEFT, -1, 12, color)
        if label != "":
            _board.draw_string(_font, pos + Vector2(-30.0, SLOT_SIZE * 0.5 + 27.0), label, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Palette.stone_dark())
    _board.draw_circle(center, 32.0, Palette.teal())
    _board.draw_string(_font, center + Vector2(-9.0, 9.0), _word, HORIZONTAL_ALIGNMENT_LEFT, -1, 26, Palette.ivory_light())

func _slot_position(slot: Dictionary, center: Vector2, scale: Vector2) -> Vector2:
    var pos_value: Variant = slot.get("pos", [0, 0])
    if typeof(pos_value) == TYPE_ARRAY and pos_value.size() >= 2:
        return center + Vector2(float(pos_value[0]) * scale.x, float(pos_value[1]) * scale.y)
    return center

# —— 刷新 ——

func _refresh() -> void:
    _refresh_slots()
    _refresh_tray()
    _refresh_status()
    _board.queue_redraw()

func _refresh_slots() -> void:
    for child in _board.get_children():
        child.queue_free()
    _slot_buttons.clear()
    var size_value := _board.size
    if size_value.x <= 0.0:
        size_value = BOARD_MIN
    var center := Vector2(size_value.x * 0.5, size_value.y * 0.536)
    var scale := Vector2(size_value.x * 0.36, size_value.y * 0.288)
    for value in _slots:
        if typeof(value) != TYPE_DICTIONARY:
            continue
        var slot: Dictionary = value
        var slot_id := str(slot.get("slotId", ""))
        var button := ConstructSlotButton.new()
        button.board = self
        button.slot_id = slot_id
        button.custom_minimum_size = Vector2(SLOT_SIZE, SLOT_SIZE)
        button.size = Vector2(SLOT_SIZE, SLOT_SIZE)
        button.position = _slot_position(slot, center, scale) - Vector2(SLOT_SIZE * 0.5, SLOT_SIZE * 0.5)
        button.focus_mode = Control.FOCUS_ALL
        button.tooltip_text = "%s · %s · %s" % [str(slot.get("label", slot_id)), str(slot.get("angle", "")), str(slot.get("kind", ""))]
        var filled_token := str(_placements.get(slot_id, ""))
        if filled_token != "":
            button.text = _token_label(filled_token)
        var wrong := _wrong_slots.has(slot_id) or _warn_slot == slot_id
        button.add_theme_stylebox_override("normal", _slot_style(slot, filled_token != "", false, wrong))
        button.add_theme_stylebox_override("hover", _slot_style(slot, filled_token != "", true, wrong))
        button.add_theme_stylebox_override("focus", _focus_style())
        button.pressed.connect(func(): on_slot_clicked(slot_id))
        _board.add_child(button)
        _slot_buttons[slot_id] = button

func _refresh_tray() -> void:
    for child in _tray.get_children():
        child.queue_free()
    _token_buttons.clear()
    var placed_tokens: Array = []
    for slot_id in _placements:
        placed_tokens.append(str(_placements[slot_id]))
    for value in _tokens:
        if typeof(value) != TYPE_DICTIONARY:
            continue
        var token: Dictionary = value
        var token_id := str(token.get("tokenId", ""))
        var button := ConstructTokenButton.new()
        button.board = self
        button.token_id = token_id
        button.text = _token_label(token_id)
        button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
        button.custom_minimum_size = TOKEN_SIZE
        button.focus_mode = Control.FOCUS_ALL
        button.disabled = placed_tokens.has(token_id)
        if token_id == _selected_token:
            button.modulate = Palette.gold_light()
        elif str(token.get("kind", "")) != _required_kind:
            button.modulate = Color(0.72, 0.69, 0.63)
        button.add_theme_stylebox_override("focus", _focus_style())
        button.pressed.connect(func(): select_token(token_id))
        _tray.add_child(button)
        _token_buttons[token_id] = button

func _refresh_status() -> void:
    if _status == null:
        return
    if _warn_timer > 0.0:
        return
    var base := "已放置 %d / %d" % [_placements.size(), _required_count]
    if _selected_token != "":
        base += " · 已选：%s，点槽位放置（或按 Enter）" % _token_label(_selected_token)
    _status.text = base

# —— 交互操作 ——

func select_token(token_id: String) -> void:
    _selected_token = token_id if _selected_token != token_id else ""
    _refresh_tray()
    _refresh_status()
    changed.emit()

func on_slot_clicked(slot_id: String) -> void:
    if _placements.has(slot_id):
        var returned := str(_placements[slot_id])
        _placements.erase(slot_id)
        _selected_token = returned
        _wrong_slots.erase(slot_id)
        _refresh()
        changed.emit()
        return
    if _selected_token == "":
        _status.text = "先在托盘里点选一个粒子，或直接把粒子拖到槽位。"
        return
    place_token(slot_id, _selected_token)

func place_token(slot_id: String, token_id: String) -> void:
    if token_id == "" or _token_index(token_id) < 0:
        return
    for sid in _placements.keys():
        if str(_placements[sid]) == token_id:
            _placements.erase(sid)
    _placements[slot_id] = token_id
    _selected_token = ""
    _wrong_slots.erase(slot_id)
    _warn_local(slot_id, token_id)
    _refresh()
    changed.emit()

func take_back_focused() -> void:
    if _focus_slot >= 0 and _focus_slot < _slots.size():
        var slot_id := str(_slots[_focus_slot].get("slotId", ""))
        if _placements.has(slot_id):
            on_slot_clicked(slot_id)

func reset_board() -> void:
    _placements = {}
    _selected_token = ""
    _wrong_slots = []
    _warn_slot = ""
    _warn_timer = 0.0
    _refresh()
    changed.emit()

# —— 本地警示（不参与判定） ——

func _warn_local(slot_id: String, token_id: String) -> void:
    var token_kind := _token_kind(token_id)
    var slot := _slot_by_id(slot_id)
    var slot_kind := str(slot.get("kind", ""))
    var problems: Array = []
    if token_kind != _required_kind:
        problems.append("「%s」不属于本构型所需的 %s 类型（仅本地提示，最终以校验器判定为准）" % [_token_label(token_id), _required_kind])
    if slot_kind == "p":
        problems.append("这个槽位是 90° 的 p 轨道方向，不是 sp³ 方向（仅本地提示）")
    if problems.is_empty():
        _status.text = "已放置：%s → %s" % [_token_label(token_id), str(slot.get("label", slot_id))]
        return
    _warn_slot = slot_id
    _warn_timer = 1.6
    _status.text = "⚠ " + "；".join(problems)

func _process(delta: float) -> void:
    if _warn_timer > 0.0:
        _warn_timer -= delta
        if _warn_timer <= 0.0:
            _warn_slot = ""
            _refresh()

# —— 键盘 ——

func _unhandled_key_input(event: InputEvent) -> void:
    if not visible:
        return
    if not (event is InputEventKey) or not event.pressed or event.echo:
        return
    match event.physical_keycode:
        KEY_R:
            reset_board()
            get_viewport().set_input_as_handled()
        KEY_BACKSPACE, KEY_DELETE:
            take_back_focused()
            get_viewport().set_input_as_handled()
        KEY_ESCAPE:
            close_requested.emit()
            get_viewport().set_input_as_handled()
        KEY_LEFT, KEY_RIGHT, KEY_UP, KEY_DOWN:
            _move_slot_focus(event.physical_keycode)
            get_viewport().set_input_as_handled()

func _move_slot_focus(key: int) -> void:
    if _slots.is_empty():
        return
    var step := 1 if key in [KEY_RIGHT, KEY_DOWN] else -1
    _focus_slot = wrapi(_focus_slot + step, 0, _slots.size())
    var slot_id := str(_slots[_focus_slot].get("slotId", ""))
    if _slot_buttons.has(slot_id):
        (_slot_buttons[slot_id] as Button).grab_focus()

# —— 对外数据 ——

## 托盘子树摘除给工作台固定区（不随盘面滚动）。
func detach_tray() -> Control:
    if _tray_root == null:
        return null
    remove_child(_tray_root)
    return _tray_root

func get_payload() -> Dictionary:
    return {"placements": _placements.duplicate(true)}

func get_placements() -> Dictionary:
    return _placements.duplicate(true)

func is_complete() -> bool:
    return _placements.size() >= _required_count

func progress() -> Array:
    return [_placements.size(), _required_count]

func mark_wrong_slots(slot_ids: Array) -> void:
    _wrong_slots = []
    for value in slot_ids:
        _wrong_slots.append(str(value))
    _refresh()

# —— QA 调试探针（自测后移除） ——

func _visible_rect(c: Control) -> Rect2:
    var r := c.get_global_rect()
    var p := c.get_parent()
    while p != null:
        if p is ScrollContainer:
            var sc := p as ScrollContainer
            r.position.x -= sc.scroll_horizontal
            r.position.y -= sc.scroll_vertical
        p = p.get_parent()
    return r

func _rect_dict(c: Control) -> Dictionary:
    var r := _visible_rect(c)
    return {
        "x": snappedf(r.position.x, 1.0),
        "y": snappedf(r.position.y, 1.0),
        "w": snappedf(r.size.x, 1.0),
        "h": snappedf(r.size.y, 1.0)
    }

func _merge_screen_rect(entry: Dictionary, c: Control) -> void:
    var xf := c.get_global_transform_with_canvas()
    var sc := xf.get_scale()
    entry["cx"] = snappedf(xf.origin.x, 1.0)
    entry["cy"] = snappedf(xf.origin.y, 1.0)
    entry["cw"] = snappedf(c.size.x * sc.x, 1.0)
    entry["ch"] = snappedf(c.size.y * sc.y, 1.0)

func debug_board_metrics() -> Dictionary:
    var xf := _board.get_global_transform_with_canvas()
    return {
        "size": [snappedf(_board.size.x, 1.0), snappedf(_board.size.y, 1.0)],
        "origin": [snappedf(xf.origin.x, 1.0), snappedf(xf.origin.y, 1.0)],
        "scale": [snappedf(xf.get_scale().x, 3.0), snappedf(xf.get_scale().y, 3.0)]
    }

func debug_slot_rects() -> Array:
    var out: Array = []
    for sid in _slot_buttons:
        var entry := _rect_dict(_slot_buttons[sid] as Control)
        entry["slotId"] = sid
        _merge_screen_rect(entry, _slot_buttons[sid] as Control)
        out.append(entry)
    return out

func debug_token_rects() -> Array:
    var out: Array = []
    for tid in _token_buttons:
        var entry := _rect_dict(_token_buttons[tid] as Control)
        entry["tokenId"] = tid
        _merge_screen_rect(entry, _token_buttons[tid] as Control)
        out.append(entry)
    return out

func debug_tray_rect() -> Array:
    var r := _visible_rect(_tray)
    return [snappedf(r.position.x, 1.0), snappedf(r.position.y, 1.0), snappedf(r.size.x, 1.0), snappedf(r.size.y, 1.0)]

# —— 样式与查找 ——

func _slot_style(slot: Dictionary, filled: bool, hover: bool, wrong: bool) -> StyleBoxFlat:
    var style := StyleBoxFlat.new()
    var kind := str(slot.get("kind", ""))
    var bg := Palette.ivory_light() if kind == "sp3" else Color(0.90, 0.87, 0.82, 1.0)
    if filled:
        bg = Palette.gold_light()
    if hover:
        bg = Palette.teal_light()
    style.bg_color = bg
    style.border_color = Palette.danger() if wrong else (Palette.teal() if kind == "sp3" else Palette.stone_dark())
    style.set_border_width_all(3 if wrong else 2)
    style.set_corner_radius_all(25)
    style.content_margin_left = 2
    style.content_margin_right = 2
    return style

func _focus_style() -> StyleBoxFlat:
    var style := StyleBoxFlat.new()
    style.bg_color = Color(0.0, 0.0, 0.0, 0.0)
    style.border_color = Palette.teal_dark()
    style.set_border_width_all(3)
    style.set_corner_radius_all(25)
    return style

func _token_preview_style() -> StyleBoxFlat:
    var style := StyleBoxFlat.new()
    style.bg_color = Palette.gold_light()
    style.border_color = Palette.gold()
    style.set_border_width_all(2)
    style.set_corner_radius_all(10)
    return style

func _token_label(token_id: String) -> String:
    for value in _tokens:
        if typeof(value) == TYPE_DICTIONARY and str(value.get("tokenId", "")) == token_id:
            return str(value.get("label", token_id))
    return token_id

func _token_kind(token_id: String) -> String:
    for value in _tokens:
        if typeof(value) == TYPE_DICTIONARY and str(value.get("tokenId", "")) == token_id:
            return str(value.get("kind", ""))
    return ""

func _token_index(token_id: String) -> int:
    for i in _tokens.size():
        if typeof(_tokens[i]) == TYPE_DICTIONARY and str(_tokens[i].get("tokenId", "")) == token_id:
            return i
    return -1

func _slot_by_id(slot_id: String) -> Dictionary:
    for value in _slots:
        if typeof(value) == TYPE_DICTIONARY and str(value.get("slotId", "")) == slot_id:
            return value
    return {}
