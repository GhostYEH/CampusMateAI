extends HBoxContainer
## Keep the original dialogue in the reading column, even if the drawing fails.
signal annotation_opened(label: String)

const PIGMENTS := {
    "none":"none", "ink":"#23464a", "teal":"#268579", "mint":"#9ad5b5",
    "gold":"#e7a343", "sand":"#f6d99e", "coral":"#d76d4b", "sky":"#7fbfd3",
    "blue":"#416e99", "violet":"#9885bc", "paper":"#fff8e3"
}
const COMMANDS := {"M":2, "L":2, "Q":4, "C":6, "Z":0}
const BOARD := Vector2(320, 180)
const DISPLAY := Vector2(416, 234)
const MARK := 34
const WASH := {
    "ink":"#254654", "teal":"#267e73", "mint":"#76b59a", "gold":"#f0b45c",
    "sand":"#c9935a", "coral":"#df7751", "sky":"#215463", "blue":"#549ecd",
    "violet":"#9885bc", "paper":"#fff3d5"
}

var _caption := Label.new()
var _note := Label.new()
var _legend := HBoxContainer.new()
var _frame := PanelContainer.new()
var _image := TextureRect.new()
var _selected := -1
var _anchors := PackedVector2Array()
var _pins := PackedVector2Array()
var _names := PackedStringArray()
var _original: Button
var _drawing: Dictionary = {}

# Decode only the canonical absolute coordinates exported by course-visual.js.
# Raw markup, arbitrary paints and course text never enter the SVG renderer.
static func _contour(raw: Variant, number: RegEx) -> bool:
    if not raw is String or raw.length() > 512 or not raw.begins_with("M "): return false
    var tokens: PackedStringArray = raw.split(" ")
    var at := 0
    var drawn := false
    while at < tokens.size():
        var op := tokens[at]
        at += 1
        if not COMMANDS.has(op) or at + COMMANDS[op] > tokens.size(): return false
        if op == "Z" and not drawn: return false
        for i in COMMANDS[op]:
            var token := tokens[at]
            if number.search(token) == null or float(token) > BOARD[i % 2]: return false
            at += 1
        if op not in ["M", "Z"]: drawn = true
    return drawn

static func _text(raw: Variant, limit: int) -> String:
    if not raw is String or raw.length() > limit: return ""
    for invalid in ["<", ">", "http:", "https:", "data:", "javascript:"]:
        if raw.to_lower().contains(invalid): return ""
    for i in raw.length():
        if raw.unicode_at(i) < 32 or raw.unicode_at(i) == 127: return ""
    return raw.strip_edges()

static func decode(raw: Variant, original := false) -> Dictionary:
    if not raw is Dictionary: return {}
    var title := _text(raw.get("title"), 36)
    var paths: Variant = raw.get("paths")
    if title.is_empty() or not paths is Array or paths.size() < 2 or paths.size() > 36: return {}
    var number := RegEx.create_from_string(r"^[0-9]{1,3}(?:\.[0-9]{1,2})?\z")
    var budget := 6400
    var svg := '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">'
    var top := BOARD.y
    if not original:
        svg += '<rect width="320" height="180" fill="#123944"/>'
    for path in paths:
        if not path is Dictionary or not path.get("fill") is String or not PIGMENTS.has(path.fill): return {}
        if not _contour(path.get("d"), number): return {}
        budget -= path.d.length()
        if budget < 0: return {}
        var coords: PackedStringArray = path.d.split(" ")
        if coords.size() == 13 and path.d.begins_with("M 0 0 L 320 0 L 320 ") and coords[10] == "0" and coords[11] == coords[8]:
            top = minf(top, float(coords[8]))
        else:
            var x := true
            for token in coords:
                if COMMANDS.has(token): continue
                if not x: top = minf(top, float(token))
                x = not x
        var fill: String = PIGMENTS[path.fill] if original else WASH.get(path.fill,"none")
        var stroke := "#23464a" if original else "#d9e8de"
        if fill == "none" and not original:
            svg += '<path d="%s" fill="none" stroke="#163944" stroke-width="1.9" stroke-linejoin="round"/>' % path.d
        svg += '<path fill="%s" d="%s" stroke="%s" stroke-width="%s" stroke-linecap="round" stroke-linejoin="round"/>' % [fill, path.d, stroke, "1.4" if original else "0.8"]
    var image := Image.new()
    if image.load_svg_from_string(svg + "</svg>", 2.0) != OK or image.is_empty(): return {}
    var points: Array = []
    var input: Variant = raw.get("points")
    if input is Array:
        for i in mini(input.size(), 3):
            var p: Variant = input[i]
            if not p is Dictionary: continue
            var label := _text(p.get("label"), 14)
            var note := _text(p.get("note"), 86)
            if label.is_empty() or note.is_empty(): continue
            if typeof(p.get("x")) not in [TYPE_FLOAT, TYPE_INT] or typeof(p.get("y")) not in [TYPE_FLOAT, TYPE_INT]: continue
            var pos := Vector2(p.x, p.y)
            if not pos.is_finite() or pos.x < 0 or pos.x > BOARD.x or pos.y < 0 or pos.y > BOARD.y: continue
            if points.any(func(other): return other.label == label or pos.distance_to(other.pos) < 33): continue
            top = minf(top, pos.y)
            points.append({"label":label, "note":note, "pos":pos})
    return {"title":title, "points":points, "texture":ImageTexture.create_from_image(image), "top":top}

func attach(message: RichTextLabel) -> void:
    name = "CourseReading"
    size_flags_vertical = SIZE_EXPAND_FILL
    add_theme_constant_override("separation", 28)
    var column := VBoxContainer.new()
    column.size_flags_horizontal = SIZE_EXPAND_FILL
    column.add_theme_constant_override("separation", 5)
    add_child(column)
    var heading := HBoxContainer.new()
    column.add_child(heading)
    heading.add_child(_caption)
    _caption.size_flags_horizontal = SIZE_EXPAND_FILL
    _original = _tag("原色", false)
    _original.custom_minimum_size.x = 54
    _original.pressed.connect(_toggle_colour)
    heading.add_child(_original)
    column.add_child(message)
    column.add_child(_legend)
    column.add_child(_note)
    for line in [_caption, _note]:
        line.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
        line.add_theme_font_size_override("font_size", 18 if line == _caption else 17)
        line.add_theme_color_override("font_color", Color("#ffda92" if line == _caption else "#f5f5e4"))
    _frame.size_flags_vertical = SIZE_SHRINK_CENTER
    var skin := StyleBoxFlat.new()
    skin.set_border_width_all(1)
    skin.set_content_margin_all(2)
    skin.border_color = Color("#ad995c")
    skin.bg_color = Color("#fff8e3")
    _frame.add_theme_stylebox_override("panel", skin)
    add_child(_frame)
    move_child(_frame,0)
    _image.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
    _image.custom_minimum_size = DISPLAY
    _image.draw.connect(_draw_leaders)
    _frame.add_child(_image)
    clear_visual()

func set_compact(compact: bool) -> void:
    _caption.add_theme_font_size_override("font_size",21 if compact else 18)
    _note.add_theme_font_size_override("font_size",21 if compact else 17)
    for button in _legend.get_children() + [_original]:
        button.add_theme_font_size_override("font_size",21 if compact else 16)
        button.custom_minimum_size.y = 46 if compact else MARK

func clear_visual() -> void:
    _frame.hide()
    _caption.get_parent().hide()
    _original.set_pressed_no_signal(false)
    _drawing = {}
    _caption.hide()
    _legend.hide()
    _note.hide()
    _image.texture = null
    _anchors.clear()
    _pins.clear()
    _names.clear()
    _selected = -1
    for host in [_legend, _image]:
        for child in host.get_children():
            host.remove_child(child)
            child.queue_free()

func _toggle_colour() -> void:
    var view := decode(_drawing,_original.button_pressed)
    if not view.is_empty():
        _image.texture = view.texture
        _image.queue_redraw()

func _can_label(data: Dictionary) -> bool:
    if data.top < 60: return false
    for point in data.points:
        var half: float = 10 + point.label.length() * 8
        if half > 60 or point.pos.x < half or point.pos.x > BOARD.x - half: return false
        for other in data.points:
            if other != point and absf(point.pos.x - other.pos.x) < half + 10 + other.label.length() * 8: return false
    return true

func display(raw: Variant) -> bool:
    clear_visual()
    var data := decode(raw)
    if data.is_empty(): return false
    _drawing = raw
    var named := _can_label(data)
    _image.texture = data.texture
    _caption.text = data.title
    _caption.get_parent().show()
    _caption.show()
    _frame.show()
    for point in data.points:
        _anchors.append(point.pos)
    for i in data.points.size():
        var point: Dictionary = data.points[i]
        var pos := Vector2(point.pos.x,minf(55,data.top * 0.62)) if named else _place(point.pos)
        _pins.append(pos)
        if named: _names.append(point.label)
        var marker := _tag(str(i + 1), true)
        marker.position = pos * DISPLAY / BOARD - Vector2.ONE * MARK * 0.5
        marker.size = Vector2.ONE * MARK
        _image.add_child(marker)
        var chip := _tag("%d  %s" % [i + 1, point.label], false)
        chip.size_flags_horizontal = SIZE_EXPAND_FILL
        chip.clip_text = true
        _legend.add_child(chip)
        for button in [marker, chip]:
            button.tooltip_text = point.label
            button.pressed.connect(_select.bind(i, point.note))
    _legend.visible = not data.points.is_empty()
    _image.queue_redraw()
    return true

func _place(anchor: Vector2) -> Vector2:
    var x := -1 if anchor.x < 160 else 1
    var y := -1 if anchor.y < 90 else 1
    var best := anchor
    var score := -INF
    for direction in [Vector2(0,y), Vector2(x,y), Vector2(-x,y), Vector2(x,0),
                      Vector2(-x,0), Vector2(0,-y), Vector2(x,-y), Vector2(-x,-y)]:
        var pos: Vector2 = (anchor + direction.normalized()*35).clamp(Vector2(18,18), BOARD - Vector2(18,18))
        var gap := 34.0
        for p in _anchors: gap = minf(gap, p.distance_to(pos))
        for p in _pins: gap = minf(gap, p.distance_to(pos)-15)
        if gap > score:
            best = pos
            score = gap
    return best

func _draw_leaders() -> void:
    var scale_factor := DISPLAY / BOARD
    var original := _original.button_pressed
    if not original:
        var ruling := Color("#bfe8db19")
        for x in range(20,320,20):
            _image.draw_line(Vector2(x,0)*scale_factor,Vector2(x,180)*scale_factor,ruling,1)
        for y in range(20,180,20):
            _image.draw_line(Vector2(0,y)*scale_factor,Vector2(320,y)*scale_factor,ruling,1)
    for i in _pins.size():
        var ink := Color("#153744")
        var paper := Color("#ffda92" if i == _selected else PIGMENTS.paper)
        var anchor := _anchors[i] * scale_factor
        var pin := _pins[i] * scale_factor
        _image.draw_line(anchor,pin,ink,3,true)
        _image.draw_line(anchor,pin,paper,1.6,true)
        _image.draw_circle(anchor,4,ink,true,-1,true)
        _image.draw_circle(anchor,2.5,paper,true,-1,true)
        if not _names.is_empty():
            var font := get_theme_default_font()
            _image.draw_string(font,pin-Vector2(70,23),_names[i],HORIZONTAL_ALIGNMENT_CENTER,140,17,ink if original else paper)

func _tag(caption: String, pin: bool) -> Button:
    var button := Button.new()
    button.text = caption
    button.toggle_mode = true
    button.custom_minimum_size.y = MARK
    button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
    button.add_theme_font_size_override("font_size", 16)
    for state in ["normal", "hover", "pressed", "hover_pressed"]:
        var active: bool = state == "pressed" or state == "hover_pressed"
        var style := StyleBoxFlat.new()
        if pin:
            style.set_corner_radius_all(MARK / 2)
            style.set_border_width_all(1)
            style.bg_color = Color("#ffda92" if active else PIGMENTS.ink)
            style.border_color = Color(PIGMENTS.paper)
        else:
            style.bg_color = Color("#4183784f") if state == "hover" else Color.TRANSPARENT
            style.border_width_bottom = 3 if active else 1
            style.border_color = Color("#ffda92" if active else "#bcaa8360")
        button.add_theme_stylebox_override(state, style)
        var tint := Color(PIGMENTS.ink if pin and active else ("#ffda92" if active else "#dbefea"))
        button.add_theme_color_override("font_color" if state == "normal" else "font_" + state + "_color", tint)
    return button

func _select(index: int, note: String) -> void:
    _selected = -1 if index == _selected else index
    for host in [_legend, _image]:
        for i in host.get_child_count():
            host.get_child(i).set_pressed_no_signal(i == _selected)
    _note.text = note
    _note.visible = _selected >= 0
    _image.queue_redraw()
    annotation_opened.emit(_legend.get_child(index).tooltip_text if _selected >= 0 else "")
