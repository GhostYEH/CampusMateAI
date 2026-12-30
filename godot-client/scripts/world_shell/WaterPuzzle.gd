extends Control
## 水文实验台。水量用整升计算，绘制时才在起止状态间插值。
signal solved

enum Action { FILL_LARGE, FILL_SMALL, EMPTY_LARGE, EMPTY_SMALL, TO_SMALL, TO_LARGE, HINT, RESET }
const CAP := Vector2i(5, 3)
const GOAL := 4
const FLOW_TIME := 0.32
const FLOOR_Y := 346.0
const UNIT := 43.0
const GOLD := Color("#f1ca80")
const COPPER := Color("#b97c47")
const IVORY := Color("#fff5d7")
const MINT := Color("#89e4c9")
const INK := Color("#102f38")
const SEA := Color("#183e49")
const LABELS := ["装满大罐", "装满小罐", "倒空大罐", "倒空小罐", "大罐 → 小罐", "小罐 → 大罐", "提示一步", "重新量水"]

var _face: Font
var _buttons: Array[Button] = []
var _water := Vector2i.ZERO
var _before := Vector2i.ZERO
var _moves := 0
var _action := -1
var _phase := 1.0
var _clock := 0.0
var _redraw_time := 0.0
var _turn := 0.0
var _done := false
var _hint := -1
var _feedback := "沿着刻度观察水位"
var _detail := "每格 1 升，两罐可以反复使用。"

func setup(face: Font) -> void:
	if not _buttons.is_empty():
		return
	_face = face if face != null else ThemeDB.fallback_font
	mouse_filter = Control.MOUSE_FILTER_STOP
	for i in LABELS.size():
		var button := Button.new()
		button.name = "WaterAction%d" % i
		button.text = LABELS[i]
		button.position = Vector2(620 + (i % 2) * 220, [98, 168, 238, 417][i >> 1])
		button.size = Vector2(204, 60)
		button.focus_mode = Control.FOCUS_NONE
		button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
		button.add_theme_font_override("font", _face)
		button.add_theme_font_size_override("font_size", 24)
		var accent := MINT if i < 2 else (GOLD if i >= 4 and i <= 6 else IVORY)
		button.add_theme_color_override("font_color", accent)
		button.add_theme_color_override("font_hover_color", IVORY)
		button.add_theme_color_override("font_pressed_color", INK)
		button.add_theme_color_override("font_disabled_color", Color("#83a4a6"))
		var tone := Color("#1a5257") if i < 2 else SEA
		button.add_theme_stylebox_override("normal", _panel(tone, Color(accent, .54), 30))
		button.add_theme_stylebox_override("hover", _panel(Color("#26656a"), accent, 30))
		button.add_theme_stylebox_override("pressed", _panel(accent, IVORY, 30))
		button.add_theme_stylebox_override("disabled", _panel(Color("#14333d"), Color("#2c4d55"), 30))
		button.pressed.connect(_press.bind(i))
		_buttons.append(button)
		add_child(button)
	_refresh()

func _panel(fill: Color, edge: Color, radius := 11) -> StyleBoxFlat:
	var panel := StyleBoxFlat.new()
	panel.bg_color = fill
	panel.border_color = edge
	panel.set_border_width_all(1)
	panel.set_corner_radius_all(radius)
	return panel

func _next(state: Vector2i, action: int) -> Vector2i:
	match action:
		Action.FILL_LARGE: state.x = CAP.x
		Action.FILL_SMALL: state.y = CAP.y
		Action.EMPTY_LARGE: state.x = 0
		Action.EMPTY_SMALL: state.y = 0
		Action.TO_SMALL:
			var amount := mini(state.x, CAP.y - state.y)
			state += Vector2i(-amount, amount)
		Action.TO_LARGE:
			var amount := mini(state.y, CAP.x - state.x)
			state += Vector2i(amount, -amount)
	return state

# A hint should still make sense after an unexpected move. Search the small
# graph of reachable levels and retain only the first action on each path.
func _suggest(state: Vector2i) -> int:
	var queue: Array[Vector2i] = [state]
	var first := {}
	first[state] = -1
	while not queue.is_empty():
		var cur: Vector2i = queue.pop_front()
		for i in Action.HINT:
			var after := _next(cur, i)
			if first.has(after): continue
			first[after] = i if cur == state else first[cur]
			if after.x == GOAL: return first[after]
			queue.append(after)
	return -1

func _refresh() -> void:
	for i in _buttons.size():
		var blocked := _done or _phase < 1.
		if i < Action.HINT:
			blocked = blocked or _next(_water, i) == _water
		elif i == Action.RESET:
			blocked = blocked or (_moves == 0 and _hint == -1)
		_buttons[i].disabled = blocked
		_buttons[i].mouse_default_cursor_shape = Control.CURSOR_ARROW if blocked else Control.CURSOR_POINTING_HAND
	queue_redraw()

func _press(action: int) -> void:
	if _done or _phase < 1. or not is_visible_in_tree(): return
	_hint = -1
	if action == Action.HINT:
		_hint = _suggest(_water)
		if _hint >= 0:
			var after := _next(_water, _hint)
			_feedback = "试一试   " + LABELS[_hint]
			_detail = "这一步后，大罐 %d 升，小罐 %d 升。" % [after.x, after.y]
	elif action == Action.RESET:
		_water = Vector2i.ZERO
		_before = _water
		_moves = 0
		_action = -1
		_feedback = "水罐已清空"
		_detail = "想一想，小罐还可以接几升水？"
	else:
		var after := _next(_water, action)
		if after == _water: return
		_before = _water
		_water = after
		_action = action
		_moves += 1
		_phase = 0.
		if action == Action.TO_SMALL or action == Action.TO_LARGE:
			var change := absi(after.x - _before.x)
			_feedback = "%s   ·   %d 升" % [LABELS[action], change]
			_detail = "大罐剩余    %d − %d = %d 升" % [_before.x, change, after.x] if action == Action.TO_SMALL else "大罐现有    %d + %d = %d 升" % [_before.x, change, after.x]
		else:
			_feedback = LABELS[action]
			_detail = "大罐还能装 %d 升，小罐还能装 %d 升。" % [CAP.x - after.x, CAP.y - after.y]
	_refresh()

func _process(delta: float) -> void:
	if _face == null or not is_visible_in_tree(): return
	_clock += delta
	_redraw_time += delta
	if _phase < 1.:
		var prev := _phase
		_phase = minf(1., _phase + delta / FLOW_TIME)
		_turn += (_phase - prev) * (-1. if _action == Action.TO_LARGE else 1.) * PI * .75
		if _phase >= 1.:
			_done = _water.x == GOAL
			if _done:
				_feedback = "正好 4 升！   共 %d 步" % _moves
			_refresh()
			if _done:
				solved.emit()
				return
	if _redraw_time >= 1. / 30.:
		_redraw_time = 0.
		queue_redraw()

func _text(pos: Vector2, value: String, pt: int, color: Color, center := false) -> void:
	if center:
		pos.x -= _face.get_string_size(value, HORIZONTAL_ALIGNMENT_LEFT, -1, pt).x * .5
	draw_string(_face, pos, value, HORIZONTAL_ALIGNMENT_LEFT, -1, pt, color)

func _draw() -> void:
	if _face == null: return
	_landscape()
	var t := smoothstep(0., 1., _phase)
	_pipes()
	_tank(153., CAP.x, lerpf(_before.x, _water.x, t), true)
	_tank(439., CAP.y, lerpf(_before.y, _water.y, t), false)
	_wheel(Vector2(296, 317))
	_text(Vector2(620, 39), "在大罐中留下 4 升水", 29, IVORY)
	_text(Vector2(620, 75), "互倒时，倒至一罐空或另一罐满。", 21, Color("#b9dbd4"))
	var edge := GOLD if _hint >= 0 else (MINT if _done else Color("#305867"))
	draw_style_box(_panel(Color("#0c2732"), edge), Rect2(620, 314, 424, 86))
	_text(Vector2(637, 348), _feedback, 23, GOLD if _hint >= 0 else MINT)
	_text(Vector2(637, 381), _detail, 21, IVORY)
	if _hint >= 0:
		draw_style_box(_panel(Color.TRANSPARENT, GOLD, 34), _buttons[_hint].get_rect().grow(4))

func _landscape() -> void:
	draw_style_box(_panel(Color("#164853"), Color("#407079"), 18), Rect2(0, 0, 590, 508))
	# Distant banks and a lantern-lit waterway.
	for layer in 2:
		var ridge := PackedVector2Array([Vector2(2, 390)])
		for i in 81:
			var y := 200. + 61.*layer + sin(i*.21+layer)*35. + sin(i*.49+3.1*layer)*13.
			ridge.append(Vector2(2.+7.325*i, y))
		ridge.append(Vector2(588, 390))
		draw_colored_polygon(ridge, Color("#215865") if layer == 0 else Color("#133d49"))
	for i in 20:
		var pt := Vector2(23 + (i * 131) % 543, 26 + (i * 73) % 136)
		draw_circle(pt, 1.2+.68*sin(i+_clock*2.), Color("#bde7daaa"))
	draw_circle(Vector2(56, 53), 22., IVORY, true, -1, true)
	draw_circle(Vector2(65, 45), 20., Color("#164853"), true, -1, true)
	draw_style_box(_panel(Color("#10313ccf"), Color("#609597"), 20), Rect2(443, 18, 127, 44))
	_text(Vector2(506, 48), "第 %d 步" % _moves if _moves > 0 else "尚未量水", 21, IVORY, true)
	draw_rect(Rect2(2, 383, 586, 108), Color("#103742"))
	for i in 40:
		var x := 20. + (i*47)%522 + 7.*sin(_clock+i)
		var y := 389. + (i*29)%90
		draw_line(Vector2(x,y),Vector2(x+12+(i*7)%22,y), Color("#367681a1"), 2., true)

func _pipes() -> void:
	# One supply, two brass taps and a reversible transfer line.
	for x in [153., 439.]:
		var lip := FLOOR_Y - UNIT*(CAP.x if x == 153. else CAP.y) - 27.
		var line := PackedVector2Array([Vector2(296, 308), Vector2(296, 62),
				Vector2(x, 62), Vector2(x, lip-17.)])
		draw_polyline(line, INK, 19., true)
		draw_polyline(line, COPPER, 13., true)
		draw_polyline(line, GOLD, 5., true)
		draw_rect(Rect2(x-13., lip-26., 26., 11.), GOLD)
		draw_rect(Rect2(x-10., lip-15., 20., 5.), COPPER)
		var flow := Action.FILL_LARGE if x == 153. else Action.FILL_SMALL
		if _phase < 1. and _action == flow:
			draw_line(Vector2(x, lip-10.), Vector2(x, lip+21.), MINT, 6., true)
	draw_line(Vector2(174,317), Vector2(411,317), INK, 23.)
	draw_line(Vector2(174,317), Vector2(411,317), COPPER, 17.)
	draw_line(Vector2(174,317), Vector2(411,317), Color("#27646f"), 10.)
	if _phase < 1. and _action in [Action.TO_SMALL,Action.TO_LARGE]:
		var direction := -1. if _action == Action.TO_LARGE else 1.
		for i in 6:
			var x := 226.+fposmod(23.*i+_phase*138.*direction,138.)
			draw_line(Vector2(x,317),Vector2(x+8.,317),MINT,4.,true)

func _tank(x: float, capacity: int, level: float, large: bool) -> void:
	var top := FLOOR_Y - capacity*UNIT
	var left := x - 70.
	var right := x + 70.
	# Timber feet, drain valve and ivory enamel plate.
	for side in [-1., 1.]:
		var leg: float = x + side*55.
		draw_rect(Rect2(leg-7., FLOOR_Y, 14., 62.), COPPER)
		draw_rect(Rect2(leg-12., 393., 24., 9.), GOLD)
	draw_rect(Rect2(x-8., 351., 16., 23.), COPPER)
	draw_rect(Rect2(x-12., 366., 24., 8.), GOLD)
	if _phase < 1. and _action == (Action.EMPTY_LARGE if large else Action.EMPTY_SMALL):
		draw_line(Vector2(x,375),Vector2(x,398),MINT,6.,true)
		draw_arc(Vector2(x,398), 8.+_phase*9., PI, TAU, 13, MINT, 2., true)
	var glass := Rect2(left-3., top-17., 146., capacity*UNIT+19.)
	draw_style_box(_panel(Color("#0b3441"),Color("#5a969e"),9),glass)
	if level > .001:
		var surface := FLOOR_Y - level*UNIT
		var water := PackedVector2Array([Vector2(left,FLOOR_Y)])
		var ripple := PackedVector2Array()
		for j in 29:
			var dx := j*5.
			var wave := 2.3*sin(dx*.084+_clock*2.8+x)+.82*cos(dx*.16-_clock*2.3)
			ripple.append(Vector2(left+dx,surface+wave*minf(level,1.)))
		water.append_array(ripple)
		water.append(Vector2(right,FLOOR_Y))
		draw_colored_polygon(water,Color("#18859f"))
		draw_rect(Rect2(left,surface+level*UNIT*.58,140.,level*UNIT*.42),Color("#166c8666"))
		draw_polyline(ripple, MINT, 3.5, true)
		if level > .6:
			for i in 9:
				var y := FLOOR_Y-6.-fposmod(i*29.+_clock*14.,level*UNIT-15.)
				draw_circle(Vector2(left+15.+(i*19)%107,y), 1.6+i%3, Color("#97efe494"),false,1.2,true)
	draw_rect(Rect2(left+9.,top-9.,7.,capacity*UNIT+3.),Color("#cdf6f32c"))
	for side in [left,right]:
		draw_line(Vector2(side,top-14.),Vector2(side,FLOOR_Y),COPPER,6.)
		draw_line(Vector2(side-1.,top-14.),Vector2(side-1.,FLOOR_Y),GOLD,2.)
	for j in range(1,capacity+1):
		var y := FLOOR_Y-j*UNIT
		var target := large and j == GOAL
		var color := GOLD if target else IVORY
		if target:
			draw_dashed_line(Vector2(left+6.,y),Vector2(right-7.,y),GOLD,2.7,8.)
			_text(Vector2(left-34.,y+7.),"目标",21,GOLD,true)
		draw_line(Vector2(right-26.,y),Vector2(right-5.,y),color,3.,true)
		_text(Vector2(right-42.,y+8.),str(j),22,color,true)
	for y in [top-20., FLOOR_Y-1.]:
		draw_style_box(_panel(COPPER,INK,4), Rect2(left-9.,y,158.,15.))
		draw_line(Vector2(left-7.,y+3.),Vector2(right+7.,y+3.),GOLD,3.)
		for edge in [left,right]:
			draw_circle(Vector2(edge,y+8.),2.6,IVORY)
	var active := _done and large
	var badge := Rect2(x-103.,416.,206.,58.)
	draw_style_box(_panel(Color("#195859") if active else INK, MINT if active else GOLD),badge)
	var reading := "%s  %d / %d 升" % ["大罐" if large else "小罐",roundi(level),capacity]
	_text(Vector2(x,454),reading,25,MINT if active else IVORY,true)

func _wheel(center: Vector2) -> void:
	draw_circle(center,49.,INK,true,-1,true)
	draw_arc(center,45.,0.,TAU,48,COPPER,6.,true)
	draw_arc(center,33.,0.,TAU,48,GOLD,3.,true)
	for i in 8:
		var u := Vector2.UP.rotated(_turn+i*PI/4.)
		var edge := center+u*40.
		draw_line(center,edge,COPPER,6.,true)
		draw_line(edge-u.orthogonal()*9.,edge+u.orthogonal()*9.,GOLD,6.,true)
	draw_circle(center,14.,GOLD,true,-1,true)
	draw_circle(center,8.,SEA,true,-1,true)
	draw_circle(center,4.,MINT,true,-1,true)
