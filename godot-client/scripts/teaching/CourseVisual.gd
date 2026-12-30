extends VBoxContainer
## A closer look at the current line. The caller owns the turn and voice.
signal annotation_opened(label: String)

const PIGMENTS := {
    "none":"none", "ink":"#23464a", "teal":"#268579", "mint":"#9ad5b5",
    "gold":"#e7a343", "sand":"#f6d99e", "coral":"#d76d4b", "sky":"#7fbfd3",
    "blue":"#416e99", "violet":"#9885bc", "paper":"#fff8e3"
}
const COMMANDS := {"M":2, "L":2, "Q":4, "C":6, "Z":0}
const BOARD := Vector2(320, 180)
const MARK := 34
const WASH := {
    "ink":"#254654", "teal":"#267e73", "mint":"#76b59a", "gold":"#f0b45c",
    "sand":"#c9935a", "coral":"#df7751", "sky":"#215463", "blue":"#549ecd",
    "violet":"#9885bc", "paper":"#fff3d5"
}

var _caption := Label.new()
var _note := Label.new()
var _note_space := MarginContainer.new()
var _notes := PackedStringArray()
var _legend := HBoxContainer.new()
var _frame := AspectRatioContainer.new()
var _image := TextureRect.new()
var _selected := -1
var _anchors := PackedVector2Array()
var _pins := PackedVector2Array()
var _names := PackedStringArray()
var _original: Button
var _drawing: Dictionary = {}
var _text_size := 16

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
    var band := RegEx.create_from_string(r"^M 0 ([0-9.]+) L 320 \1 L 320 ([0-9.]+) L 0 \2 Z$")
    var budget := 6400
    var svg := '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">'
    var top := BOARD.y
    for path in paths:
        if not path is Dictionary or not path.get("fill") is String or not PIGMENTS.has(path.fill): return {}
        if not _contour(path.get("d"), number): return {}
        budget -= path.d.length()
        if budget < 0: return {}
        var coords: PackedStringArray = path.d.split(" ")
        var strip := band.search(path.d)
        var edge := strip != null and (float(coords[2]) == 0. or float(coords[8]) == BOARD.y)
        if edge:
            top = minf(top, float(coords[8]) if float(coords[2]) == 0. else float(coords[2]))
        else:
            var x := true
            for token in coords:
                if COMMANDS.has(token): continue
                if not x: top = minf(top, float(token))
                x = not x
        var fill: String = PIGMENTS[path.fill] if original else WASH.get(path.fill,"none")
        var stroke := "#23464a" if original else "#d9e8de"
        # Only the edge-to-edge paper and sky recede. Keep an unfilled
        # technical diagram and all of the original palette intact.
        if edge and not original:
            if path.fill in ["sky","paper"] and float(coords[8]) - float(coords[2]) >= 90.: continue
            if fill == "none" and float(coords[8]) - float(coords[2]) < 90.: continue
            if fill != "none":
                svg += '<path fill="%s" fill-opacity=".18" d="%s"/>' % [fill,path.d]
                continue
        if fill == "none":
            var underlay := "#fff8e3" if original else "#163944"
            svg += '<path d="%s" fill="none" stroke="%s" stroke-width="2.2" stroke-linejoin="round"/>' % [path.d,underlay]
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

func attach(tools: HBoxContainer) -> void:
    name = "CourseReading"
    alignment = BoxContainer.ALIGNMENT_CENTER
    add_theme_constant_override("separation", 10)
    _original = _tag("原色", false)
    _original.custom_minimum_size.x = 76
    _original.pressed.connect(_toggle_colour)
    tools.add_child(_original)
    for line in [_caption, _note]:
        line.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
        line.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
        line.add_theme_color_override("font_color", Color("#ffda92" if line == _caption else "#fff9ea"))
        line.add_theme_color_override("font_shadow_color", Color("#071428bf"))
        line.add_theme_constant_override("shadow_offset_y", 2)
    add_child(_caption)
    _frame.ratio = BOARD.aspect()
    _frame.size_flags_vertical = SIZE_EXPAND_FILL
    add_child(_frame)
    _image.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
    _image.draw.connect(_draw_leaders)
    _image.resized.connect(_position_pins)
    _frame.add_child(_image)
    _legend.alignment = BoxContainer.ALIGNMENT_CENTER
    _legend.add_theme_constant_override("separation", 20)
    add_child(_legend)
    _note_space.add_child(_note)
    add_child(_note_space)
    clear_visual()

func show_colour_control(active: bool) -> void:
    _original.visible = active

func activate_point(index: int) -> void:
    if index >= 0 and index < _notes.size(): _select(index)

func cycle_point(direction: int) -> void:
    if _notes.is_empty(): return
    var next := posmod(_selected + direction,_notes.size())
    if _selected < 0: next = 0 if direction > 0 else _notes.size() - 1
    if next != _selected: _select(next)

func fit(bounds: Rect2, px: int) -> void:
    position = bounds.position
    size = bounds.size
    _text_size = px
    var tall := bounds.size.y > bounds.size.x
    _frame.size_flags_vertical = SIZE_SHRINK_CENTER if tall else SIZE_EXPAND_FILL
    _frame.custom_minimum_size.y = bounds.size.x / BOARD.aspect() if tall else 0.
    _caption.add_theme_font_size_override("font_size",roundi(px * 1.28))
    _note.add_theme_font_size_override("font_size",px)
    var font := _note.get_theme_font("font")
    # Reserve the deepest explanation up front, so the target never moves
    # beneath the finger when switching annotations.
    var note_height := 0.
    for note in _notes:
        var extent := font.get_multiline_string_size(note,HORIZONTAL_ALIGNMENT_CENTER,bounds.size.x - 2,px)
        note_height = maxf(note_height,extent.y + ceilf(extent.y / font.get_height(px)) * 5.)
    _note_space.custom_minimum_size.y = note_height
    var max_width := bounds.size.x / maxi(1,_notes.size()) - 20.
    for button in _legend.get_children() + [_original]:
        button.add_theme_font_size_override("font_size",px)
        button.custom_minimum_size.y = px * 2.4
        if button != _original:
            var label_width := font.get_string_size(button.text,HORIZONTAL_ALIGNMENT_CENTER,-1,px).x
            button.custom_minimum_size.x = minf(max_width,label_width + px * 1.9)
    _position_pins()

func _position_pins() -> void:
    var diameter := clampf(_image.size.x * .059,maxf(MARK,_text_size * 2.),maxf(58,_text_size * 2.))
    for i in _image.get_child_count():
        var marker := _image.get_child(i) as Button
        marker.custom_minimum_size = Vector2.ONE * diameter
        marker.size = marker.custom_minimum_size
        marker.position = _pins[i] * _image.size / BOARD - marker.size * .5
        marker.add_theme_font_size_override("font_size",roundi(diameter * .5))
    _image.queue_redraw()

func clear_visual() -> void:
    _frame.hide()
    hide()
    _original.hide()
    _original.set_pressed_no_signal(false)
    _drawing = {}
    _caption.hide()
    _legend.hide()
    _notes.clear()
    _note_space.hide()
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
        _image.add_child(marker)
        var chip := _tag("%d  %s" % [i + 1, point.label], false)
        chip.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
        _notes.append(point.note)
        _legend.add_child(chip)
        for button in [marker, chip]:
            button.tooltip_text = point.label
            button.pressed.connect(_select.bind(i))
    _legend.visible = not data.points.is_empty()
    _note_space.visible = _legend.visible
    _position_pins()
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
    var scale_factor := _image.size / BOARD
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
            var px := maxi(_text_size,roundi(_image.size.x * .033))
            var width := px * 7
            var at := pin - Vector2(width * .5,_image.get_child(i).size.y * .5 + 9)
            _image.draw_string_outline(font,at,_names[i],HORIZONTAL_ALIGNMENT_CENTER,width,px,5,ink)
            _image.draw_string(font,at,_names[i],HORIZONTAL_ALIGNMENT_CENTER,width,px,paper)

func _tag(caption: String, pin: bool) -> Button:
    var button := Button.new()
    button.text = caption
    button.toggle_mode = true
    button.focus_mode = FOCUS_NONE
    button.custom_minimum_size.y = MARK
    button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
    button.add_theme_font_size_override("font_size", 16)
    for state in ["normal", "hover", "pressed", "hover_pressed"]:
        var active: bool = state == "pressed" or state == "hover_pressed"
        var style := StyleBoxFlat.new()
        if pin:
            style.set_corner_radius_all(40)
            style.set_border_width_all(1)
            style.bg_color = Color("#ffda92" if active else PIGMENTS.ink)
            style.border_color = Color(PIGMENTS.paper)
        else:
            style.bg_color = Color.TRANSPARENT
        button.add_theme_stylebox_override(state, style)
        var tint := Color(PIGMENTS.ink if pin and active else ("#ffda92" if active or state == "hover" else "#fff9ea"))
        button.add_theme_color_override("font_color" if state == "normal" else "font_" + state + "_color", tint)
    return button

func _select(index: int) -> void:
    _selected = -1 if index == _selected else index
    for host in [_legend, _image]:
        for i in host.get_child_count():
            host.get_child(i).set_pressed_no_signal(i == _selected)
    _note.text = _notes[index]
    _note.visible = _selected >= 0
    _image.queue_redraw()
    annotation_opened.emit(_legend.get_child(index).tooltip_text if _selected >= 0 else "")
