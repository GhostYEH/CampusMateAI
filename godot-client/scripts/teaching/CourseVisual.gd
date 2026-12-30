extends HBoxContainer
## Keep the original dialogue in the reading column, even if the drawing fails.
signal annotation_opened

const PIGMENTS := {
    "none":"none", "ink":"#23464a", "teal":"#268579", "mint":"#9ad5b5",
    "gold":"#e7a343", "sand":"#f6d99e", "coral":"#d76d4b", "sky":"#7fbfd3",
    "blue":"#416e99", "violet":"#9885bc", "paper":"#fff8e3"
}
const COMMANDS := {"M":2, "L":2, "Q":4, "C":6, "Z":0}
const BOARD := Vector2(320, 180)
const MARK := 30

var _caption := Label.new()
var _note := Label.new()
var _legend := HBoxContainer.new()
var _frame := PanelContainer.new()
var _image := TextureRect.new()
var _selected := -1
var _anchors := PackedVector2Array()
var _pins := PackedVector2Array()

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

static func decode(raw: Variant) -> Dictionary:
    if not raw is Dictionary: return {}
    var title := _text(raw.get("title"), 36)
    var paths: Variant = raw.get("paths")
    if title.is_empty() or not paths is Array or paths.size() < 2 or paths.size() > 36: return {}
    var number := RegEx.create_from_string(r"^[0-9]{1,3}(?:\.[0-9]{1,2})?\z")
    var budget := 6400
    var svg := '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">'
    for path in paths:
        if not path is Dictionary or not path.get("fill") is String or not PIGMENTS.has(path.fill): return {}
        if not _contour(path.get("d"), number): return {}
        budget -= path.d.length()
        if budget < 0: return {}
        svg += '<path fill="%s" d="%s" stroke="#23464a" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>' % [PIGMENTS[path.fill], path.d]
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
            points.append({"label":label, "note":note, "pos":pos})
    return {"title":title, "points":points, "texture":ImageTexture.create_from_image(image)}

func attach(message: RichTextLabel) -> void:
    name = "CourseReading"
    size_flags_vertical = SIZE_EXPAND_FILL
    add_theme_constant_override("separation", 18)
    var column := VBoxContainer.new()
    column.size_flags_horizontal = SIZE_EXPAND_FILL
    column.add_theme_constant_override("separation", 5)
    add_child(column)
    column.add_child(message)
    column.add_child(_caption)
    column.add_child(_legend)
    column.add_child(_note)
    for line in [_caption, _note]:
        line.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
        line.add_theme_font_size_override("font_size", 17)
        line.add_theme_color_override("font_color", Color(PIGMENTS.teal if line == _caption else PIGMENTS.ink))
    _frame.size_flags_vertical = SIZE_SHRINK_CENTER
    var skin := StyleBoxFlat.new()
    skin.set_corner_radius_all(13)
    skin.set_border_width_all(1)
    skin.set_content_margin_all(14)
    skin.border_color = Color("#dbcca0")
    skin.bg_color = Color("#fffdf4")
    _frame.add_theme_stylebox_override("panel", skin)
    add_child(_frame)
    _image.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
    _image.custom_minimum_size = BOARD
    _image.draw.connect(_draw_leaders)
    _frame.add_child(_image)
    clear_visual()

func clear_visual() -> void:
    _frame.hide()
    _caption.hide()
    _legend.hide()
    _note.hide()
    _image.texture = null
    _anchors.clear()
    _pins.clear()
    _selected = -1
    for host in [_legend, _image]:
        for child in host.get_children():
            host.remove_child(child)
            child.queue_free()

func display(raw: Variant) -> bool:
    clear_visual()
    var data := decode(raw)
    if data.is_empty(): return false
    _image.texture = data.texture
    _caption.text = data.title
    _caption.show()
    _frame.show()
    for point in data.points:
        _anchors.append(point.pos)
    for i in data.points.size():
        var point: Dictionary = data.points[i]
        var pos := _place(point.pos)
        _pins.append(pos)
        var marker := _tag(str(i + 1), true)
        marker.position = pos - Vector2.ONE * MARK * 0.5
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
    for i in _pins.size():
        var ink := Color(PIGMENTS.ink)
        var paper := Color(PIGMENTS.paper)
        _image.draw_line(_anchors[i], _pins[i], paper, 3, true)
        _image.draw_line(_anchors[i], _pins[i], ink, 1.3, true)
        _image.draw_circle(_anchors[i], 3, ink, true, -1, true)
        _image.draw_circle(_anchors[i], 1.8, paper, true, -1, true)

func _tag(caption: String, pin: bool) -> Button:
    var button := Button.new()
    button.text = caption
    button.toggle_mode = true
    button.custom_minimum_size.y = MARK
    button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
    button.add_theme_font_size_override("font_size", 16)
    for state in ["normal", "hover", "pressed", "hover_pressed"]:
        var active: bool = state != "normal"
        var style := StyleBoxFlat.new()
        if pin:
            style.set_corner_radius_all(15)
            style.set_border_width_all(2)
            style.bg_color = Color(PIGMENTS.gold if active else PIGMENTS.ink)
            style.border_color = Color(PIGMENTS.paper)
        else:
            style.bg_color = Color.TRANSPARENT
            style.border_width_bottom = 3 if active else 1
            style.border_color = Color(PIGMENTS.gold if active else "#bcaa83")
        button.add_theme_stylebox_override(state, style)
        var tint := Color(PIGMENTS.paper if pin and not active else PIGMENTS.ink)
        button.add_theme_color_override("font_color" if not active else "font_" + state + "_color", tint)
    return button

func _select(index: int, note: String) -> void:
    _selected = -1 if index == _selected else index
    for host in [_legend, _image]:
        for i in host.get_child_count():
            host.get_child(i).set_pressed_no_signal(i == _selected)
    _note.text = note
    _note.visible = _selected >= 0
    annotation_opened.emit()
