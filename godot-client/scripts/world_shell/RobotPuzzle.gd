extends Control
## A short program has two views. The dotted path previews the valid prefix.
## During execution the rover and the highlighted instruction share a clock.
signal solved

const START := Vector2i(0, 4)
const BATTERY := Vector2i(2, 2)
const FINISH := Vector2i(5, 0)
const GRID := Rect2i(0, 0, 6, 5)
const CRATES := [
	Vector2i(0, 2), Vector2i(1, 3), Vector2i(1, 0),
	Vector2i(2, 1), Vector2i(3, 3), Vector2i(4, 0), Vector2i(5, 2),
]
const MAX_STEPS := 12
const STEP_TIME := .31
const PITCH := 85.
const ORIGIN := Vector2(65, 83)
const INK := Color("#102f38")
const PANEL := Color("#183e49")
const TILE := Color("#28535b")
const IVORY := Color("#fff5d7")
const GOLD := Color("#f1ca80")
const MINT := Color("#89e4c9")
const CORAL := Color("#fc8d6d")
const MUTED := Color("#abccc8")

var _face: Font
var _commands: Array[Vector2i] = []
var _path: Array[Vector2i] = [START]
var _buttons: Array[Button] = []
var _run: Button
var _elapsed := 0.
var _phase := 0.
var _idle_time := 0.
var _index := 0
var _error_index := -1
var _running := false
var _charged := false
var _finished := false
var _message := ""
var _styles := {}

func setup(face: Font) -> void:
	_face = face
	mouse_filter = MOUSE_FILTER_STOP
	for row in [[Vector2(726,271),Vector2i.UP,"上"], [Vector2(640,342),Vector2i.LEFT,"左"],
			[Vector2(726,342),Vector2i.DOWN,"下"], [Vector2(812,342),Vector2i.RIGHT,"右"]]:
		var b := _button(row[0],60,"",_append.bind(row[1]))
		b.tooltip_text = "向"+str(row[2])+"走一格"
		b.draw.connect(_button_arrow.bind(b, row[1]))
	_button(Vector2(962,271),160,"撤销",_undo)
	_button(Vector2(962,342),160,"重置",_reset)
	_run = _button(Vector2(821,452),442,"运行程序   Enter",_toggle,true)
	_refresh()

func _style(bg: Color, border: Color, radius: int = 10) -> StyleBoxFlat:
	var key := [bg, border, radius]
	if not _styles.has(key):
		var style := StyleBoxFlat.new()
		style.set_corner_radius_all(radius)
		style.set_border_width_all(2)
		style.bg_color = bg
		style.border_color = border
		_styles[key] = style
	return _styles[key]

func _button(center: Vector2, width: float, title: String, fn: Callable, primary := false) -> Button:
	var b := Button.new()
	b.text = title
	b.position = center - Vector2(width*.5,30)
	b.size = Vector2(width,60)
	b.focus_mode = FOCUS_NONE
	b.mouse_default_cursor_shape = CURSOR_POINTING_HAND
	b.add_theme_font_override("font", _face)
	b.add_theme_font_size_override("font_size",24)
	var fill := GOLD if primary else TILE
	var rim := IVORY if primary else Color("#528080")
	for state in ["normal","hover","pressed","disabled"]:
		var shade := fill
		if state == "hover": shade = fill.lightened(.14)
		if state == "pressed": shade = fill.darkened(.14)
		if state == "disabled": shade = PANEL
		b.add_theme_stylebox_override(state,_style(shade, rim if state != "disabled" else TILE, 30))
	for prop in ["font_color","font_hover_color","font_pressed_color"]:
		b.add_theme_color_override(prop, INK if primary else IVORY)
	b.add_theme_color_override("font_disabled_color", MUTED)
	b.pressed.connect(fn)
	add_child(b)
	if not primary: _buttons.append(b)
	return b

func _refresh() -> void:
	for button in _buttons:
		button.disabled = _running or _finished
	_run.disabled = _finished or _commands.is_empty()
	_run.text = "已抵达终点" if _finished else ("停止运行" if _running else "运行程序   Enter")
	queue_redraw()

func _input(event: InputEvent) -> void:
	if not is_visible_in_tree() or is_queued_for_deletion() or _finished or not is_instance_valid(_run):
		return
	if not (event is InputEventKey) or not event.pressed or event.echo:
		return
	if event.ctrl_pressed or event.meta_pressed or event.alt_pressed:
		return
	match event.keycode:
		KEY_UP, KEY_W: _append(Vector2i.UP)
		KEY_DOWN, KEY_S: _append(Vector2i.DOWN)
		KEY_RIGHT, KEY_D: _append(Vector2i.RIGHT)
		KEY_LEFT, KEY_A: _append(Vector2i.LEFT)
		KEY_BACKSPACE: _undo()
		KEY_R: _reset()
		KEY_ENTER, KEY_KP_ENTER: _toggle()
		_: return
	get_viewport().set_input_as_handled()

func _append(direction: Vector2i) -> void:
	if _running or _finished: return
	if _commands.size() >= MAX_STEPS:
		_message = "已排满 12 步，可以撤销或重置。"
		queue_redraw()
		return
	_commands.append(direction)
	_compile()

func _undo() -> void:
	if _running or _finished or _commands.is_empty(): return
	_commands.pop_back()
	_compile()

func _reset() -> void:
	if _running or _finished: return
	_commands.clear()
	_compile()

func _compile() -> void:
	_path.assign([START])
	_index = 0
	_elapsed = 0.
	_charged = false
	_message = ""
	_error_index = -1
	for i in _commands.size():
		var pos: Vector2i = _path[-1] + _commands[i]
		if not GRID.has_point(pos) or pos in CRATES:
			_error_index = i
			_message = "第 %d 步%s，可以撤销修改。" % [i+1, "撞上货箱" if pos in CRATES else "越出跑道"]
			break
		_path.append(pos)
	_refresh()

func _toggle() -> void:
	if _finished or _commands.is_empty(): return
	if _running:
		_running = false
		_compile()
		return
	_index = 0
	_elapsed = 0.
	_charged = false
	_running = true
	_refresh()

func _process(delta: float) -> void:
	if not is_visible_in_tree() or _finished or not is_instance_valid(_run): return
	_phase = fmod(_phase+delta,TAU)
	if not _running:
		_idle_time += delta
		if _idle_time < 1./24.: return
		_idle_time = 0.
	if _running:
		_elapsed += delta
		while _elapsed >= STEP_TIME:
			_elapsed -= STEP_TIME
			if _index == _error_index:
				_running = false
				_refresh()
				break
			_index += 1
			if _path[_index] == BATTERY: _charged = true
			if _index == _commands.size():
				_running = false
				_finished = _charged and _path[-1] == FINISH
				if not _charged:
					_message = "还缺电池，先经过闪电标记。"
				elif not _finished:
					_message = "已取电池，再走到方格旗。"
				_refresh()
				if _finished:
					set_process_input(false)
					set_process(false)
					solved.emit()
					return
				break
	queue_redraw()

func _point(p: Vector2i) -> Vector2:
	return ORIGIN + Vector2(p)*PITCH

func _line_text(at: Vector2, text: String, color: Color, pt: int = 22) -> void:
	draw_string(_face,at,text,HORIZONTAL_ALIGNMENT_LEFT,-1,pt,color)

func _arrow(canvas: CanvasItem, center: Vector2, direction: Vector2i, tint: Color, length: float) -> void:
	var along := Vector2(direction)*length
	var side := along.orthogonal()*.67
	var tip := center+along
	canvas.draw_line(center-along,tip,tint,4.,true)
	canvas.draw_polyline(PackedVector2Array([tip-along*.69+side,tip,tip-along*.69-side]),tint,4.,true)

func _button_arrow(b: Button, direction: Vector2i) -> void:
	_arrow(b,b.size*.5,direction,MUTED if b.disabled else IVORY,15.)

func _draw() -> void:
	if not _face: return
	_grid()
	_line_text(Vector2(600,33),"避开货箱，先取电池，再到终点。",IVORY,25)
	_line_text(Vector2(600,72),"行动指令",MINT)
	draw_string(_face,Vector2(902,72),"%02d / 12 步" % _commands.size(),HORIZONTAL_ALIGNMENT_RIGHT,140,22,GOLD)
	for i in MAX_STEPS:
		var p := Vector2(636+74*(i%6),112+62*floori(i/6.))
		var fill := PANEL
		var border := TILE
		if i < _commands.size():
			fill = TILE
			border = MUTED.darkened(.48)
		if i < _index: border = MINT
		if _running and i == _index: border = GOLD
		if i == _error_index: border = CORAL
		draw_style_box(_style(fill,border),Rect2(p-Vector2(33,26),Vector2(66,52)))
		if i < _commands.size():
			_arrow(self,p,_commands[i],CORAL if i == _error_index else IVORY,11.)
		else:
			draw_circle(p,2.5,Color("#527578"))
	_line_text(Vector2(600,228),"方向键或点按箭头，每次走一格",MUTED,21)
	var hint := "虚线预览路线，运行后检查结果。"
	var color := MUTED
	if _finished:
		hint = "电池已送达，程序执行成功！"
		color = MINT
	elif _running:
		hint = "执行第 %d 步     %s" % [_index+1, "已取电池" if _charged else "寻找电池"]
		color = GOLD
	elif not _message.is_empty():
		hint = _message
		color = CORAL if _error_index >= 0 else GOLD
	_line_text(Vector2(600,406),hint,color)

func _grid() -> void:
	draw_style_box(_style(Color("#0d2934"),TILE,20),Rect2(0,0,555,508))
	for x in [17,538]:
		for y in [17,491]:
			draw_circle(Vector2(x,y),4.,Color("#69867c"))
			draw_line(Vector2(x-2,y),Vector2(x+2,y),PANEL,2.)
	for j in GRID.size.y:
		for i in GRID.size.x:
			var pos := Vector2i(i,j)
			var p := _point(pos)
			var fill := PANEL if (i+j)%2 else Color("#1d464f")
			var border := TILE
			if pos == START or pos == FINISH: border = GOLD
			if pos == BATTERY: border = MINT
			draw_style_box(_style(fill,border,12),Rect2(p-Vector2.ONE*40,Vector2.ONE*80))
			if pos in CRATES: _crate(p)
	var rover := _point(_path[_index])
	var t := clampf(_elapsed/STEP_TIME,0.,1.)
	if _running:
		var move := Vector2(_commands[_index])
		rover += move*(sin(t*PI)*15. if _index == _error_index else smoothstep(0.,1.,t)*PITCH)
	for i in range(1,_path.size()):
		var a := _point(_path[i-1])
		var b := _point(_path[i])
		if i <= _index:
			draw_line(a,b,MINT,5.,true)
			draw_circle(b,6.,MINT,true,-1.,true)
		else:
			for n in range(5):
				draw_circle(a.lerp(b,n*.2),3.1,Color("#b1ede186"),true,-1.,true)
	if _running and _index != _error_index:
		draw_line(_point(_path[_index]),rover,MINT,5.,true)
	if not _charged: _battery(_point(BATTERY))
	if not _finished: _flag(_point(FINISH))
	_rover(rover)
	_line_text(Vector2(37,35),"测试跑道",MUTED)
	_line_text(Vector2(466,35),"终点",GOLD)
	_line_text(Vector2(43,494),"起点",GOLD)
	draw_set_transform(Vector2(193,486),0,Vector2.ONE*.37)
	_battery(Vector2.ZERO)
	draw_set_transform(Vector2.ZERO)
	_line_text(Vector2(212,494),"电池已取" if _charged else "电池",MINT)
	draw_set_transform(Vector2(447,486),0,Vector2.ONE*.37)
	_crate(Vector2.ZERO)
	draw_set_transform(Vector2.ZERO)
	_line_text(Vector2(467,494),"货箱",CORAL)

func _crate(p: Vector2) -> void:
	draw_style_box(_style(Color("#693f35"),Color("#d78b60"),7),Rect2(p-Vector2(26,23),Vector2(52,54)))
	for i in [-1,1]:
		draw_line(p+Vector2(-20,20*i),p+Vector2(20,-20*i),Color("#be7352"),6.,true)
	draw_style_box(_style(Color("#bc694e"),Color("#e79764"),5),Rect2(p-Vector2(27,29),Vector2(54,11)))
	for x in [-21,21]:
		for y in [-13,24]: draw_circle(p+Vector2(x,y),2.,GOLD)

func _battery(p: Vector2) -> void:
	var glow := (1.+sin(_phase*4.))*.5
	draw_circle(p,29.+5.*glow,Color("#89e4c925"))
	draw_rect(Rect2(p-Vector2(8,27),Vector2(16,5)),MINT)
	draw_style_box(_style(Color("#216666"),MINT,7),Rect2(p-Vector2(17,22),Vector2(34,46)))
	var bolt := PackedVector2Array()
	for d in [Vector2(4,-17),Vector2(-11,3),Vector2(-2,3),Vector2(-4,18),Vector2(11,-3),Vector2(3,-3)]:
		bolt.append(p+d)
	draw_colored_polygon(bolt,GOLD)

func _flag(p: Vector2) -> void:
	draw_set_transform(p)
	draw_line(Vector2(-15,-26),Vector2(-15,23),GOLD,4.)
	draw_line(Vector2(-26,24),Vector2(-4,24),GOLD,4.)
	for i in 4:
		for j in 3:
			draw_rect(Rect2(-13+9*i,-24+9*j,9,9),IVORY if (i+j)%2 else INK)
	draw_set_transform(Vector2.ZERO)

func _rover(p: Vector2) -> void:
	var charge := GOLD if _charged else MINT
	draw_set_transform(p+Vector2(0,26),0,Vector2(1.,.28))
	draw_circle(Vector2.ZERO,29.,Color("#00192390"))
	draw_set_transform(p+Vector2(0,sin(_phase*4.)*1.6))
	for side in [-1,1]:
		draw_style_box(_style(INK,Color("#789697"),4),Rect2(side*14-6,12,12,16))
		draw_circle(Vector2(side*25,-5),7.,GOLD)
	draw_line(Vector2(0,-20),Vector2(0,-30),IVORY,3.)
	draw_circle(Vector2(0,-31),4.,charge)
	draw_style_box(_style(Color("#db9243"),GOLD,6),Rect2(-16,5,32,16))
	draw_style_box(_style(Color("#e9a242"),GOLD,11),Rect2(-25,-22,50,34))
	draw_style_box(_style(INK,Color("#5c675c"),10),Rect2(-21,-17,42,24))
	for x in [-8,8]:
		draw_line(Vector2(x,-9),Vector2(x,-2),charge,4.,true)
	draw_circle(Vector2(0,16),3.,charge)
	draw_set_transform(Vector2.ZERO)
