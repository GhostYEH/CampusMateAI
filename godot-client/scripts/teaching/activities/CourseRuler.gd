extends HSlider
## A native slider owns dragging, touch emulation, keyboard focus and snapping.
## Match the painted scale exactly to its grabber's centre-to-centre travel.

const MARGIN := 34
const BRASS := Color("#d89742")
const HIGHLIGHT := Color("#ffe7a2")
const WALNUT := Color("#643b20")
const INK := Color("#442819")
const PIN := Color("#1b615b")
const CURSOR := Color("#ab4623")

var reference := 0.0:
    set(next):
        reference = next
        queue_redraw()

func _init() -> void:
    custom_minimum_size = Vector2(130, 100)
    size_flags_horizontal = SIZE_EXPAND_FILL
    size_flags_vertical = SIZE_SHRINK_CENTER
    mouse_default_cursor_shape = CURSOR_HSIZE
    scrollable = false
    # The transparent thumb gives the real HSlider the same two end stops as
    # the scale. Its entire surface, including the engraved numbers, is live.
    var thumb := ImageTexture.create_from_image(Image.create(MARGIN * 2, 22, false, Image.FORMAT_RGBA8))
    for key in ["grabber", "grabber_highlight", "grabber_disabled"]:
        add_theme_icon_override(key, thumb)
    for key in ["slider", "grabber_area", "grabber_area_highlight", "focus"]:
        add_theme_stylebox_override(key, StyleBoxEmpty.new())
    focus_entered.connect(queue_redraw)
    focus_exited.connect(queue_redraw)

func _draw() -> void:
    var w := size.x
    var span := w - 2.0 * MARGIN
    if span <= 0 or max_value <= min_value or step <= 0:
        return
    var font := get_theme_default_font()
    # Honey maple, a brass shoe and two countersunk screws on each end.
    var edge := StyleBoxFlat.new()
    edge.set_corner_radius_all(5)
    edge.bg_color = WALNUT
    edge.shadow_color = Color("#37211c38")
    edge.shadow_offset = Vector2(0, 3)
    edge.shadow_size = 3
    draw_style_box(edge, Rect2(1, 23, w-2, 54))
    draw_rect(Rect2(4, 24, w-8, 49), Color("#efc381"))
    draw_rect(Rect2(4, 24, w-8, 3), HIGHLIGHT)
    draw_rect(Rect2(4, 27, w-8, 5), Color("#f6d596"))
    draw_rect(Rect2(4, 67, w-8, 6), Color("#e4b16d"))
    draw_rect(Rect2(4, 73, w-8, 2), Color("#a76832"))
    for i in 10:
        var grain := PackedVector2Array()
        for j in 26:
            var y := 29.0 + 4.4*i + sin(j*.56+i)*1.6 + sin(j*.23-i)*1.1
            grain.append(Vector2(5+(w-10)*j/25.0, y))
        draw_polyline(grain, Color("#91502021") if i%2 else Color("#fff3b73c"), 1.0, true)
    for x in [2.0, w-14.0]:
        draw_rect(Rect2(x, 24, 12, 51), BRASS)
        draw_rect(Rect2(x+1, 24, 10, 3), HIGHLIGHT)
        draw_rect(Rect2(x, 28, 12, 6), Color("#f1bd65"))
        draw_rect(Rect2(x, 68, 12, 7), Color("#ac6329"))
        draw_rect(Rect2(x+1, 26, 1, 47), HIGHLIGHT)
        draw_rect(Rect2(x+11, 25, 1, 50), WALNUT)
        for y in [37.0, 61.0]:
            var screw := Vector2(x+6, y)
            draw_circle(screw, 3.8, WALNUT, true, -1, true)
            draw_circle(screw, 2.8, HIGHLIGHT, true, -1, true)
            draw_line(screw-Vector2(1.7,1.7), screw+Vector2(1.7,1.7), WALNUT, 1.5, true)
    var count := roundi((max_value-min_value) / step)
    var interval := 1
    for candidate in [1, 2, 5, 6, 10, 15, 20, count]:
        interval = candidate
        if span*interval/count >= 47.0:
            break
    for i in count+1:
        var x := MARGIN + span*i/count
        var major := i == count or (i%interval == 0 and span*(count-i)/count >= 42.0)
        var h := 17 if major else (12 if i%5 == 0 else 8)
        draw_line(Vector2(x,25), Vector2(x,25+h), INK, 2.0 if major else 1.0, true)
        if major:
            var number := String.num(min_value + i*step, 3).trim_suffix(".0")
            draw_string(font, Vector2(x-24, 62), number, HORIZONTAL_ALIGNMENT_CENTER, 48, 15, INK)
    if has_focus():
        draw_line(Vector2(14,74), Vector2(w-14,74), PIN, 2)
    _pointer(MARGIN + span*inverse_lerp(min_value, max_value, reference), 91, -1, "A", PIN)
    _pointer(MARGIN + span*ratio, 10, 1, "B", CURSOR)

func _pointer(x: float, y: float, direction: int, letter: String, tint: Color) -> void:
    var pos := Vector2(x,y)
    for i in 2:
        var r := 10.5 - i*2
        var color := INK if i == 0 else tint
        draw_colored_polygon(PackedVector2Array([
            pos+Vector2(-r,0), pos+Vector2(0,(19-i*3)*direction), pos+Vector2(r,0)]),color)
        draw_circle(pos, r, color, true, -1, true)
    draw_arc(pos, 9.5, 0, TAU, 32, HIGHLIGHT, 1.3, true)
    draw_string(get_theme_default_font(), pos+Vector2(-9,5),letter,HORIZONTAL_ALIGNMENT_CENTER,18,14,Color.WHITE)
