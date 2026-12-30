extends Control
## Compact compass, nearby paths and classroom / journal shortcuts. The atlas still owns travel.
const INK := Color("#0e303bdc")
const INK_DEEP := Color("#0e303b")
const GOLD := Color("#f4cc80")
const IVORY := Color("#fff9e8")
const MINT := Color("#a5ead8")
const BUTTON_SHAPE := preload("res://scripts/ui/ButtonShape.gd")
var ui
var hud
var player: CharacterBody3D
var camera: Camera3D
var radar: Button
var task: Button
var interact: Button
var book: Button
var keys: Label
var _font: Font
var _paths := {}
var _lakes: Array = []
var _timer := .0
var _stroke := .0
var _here := ""
var _goal := {}
var _leg := {}
var _visible := true
var _touch := false
var _finger := -1
var _orbit := -1
var _stick_center := Vector2.ZERO
var _knob := Vector2.ZERO
var _touch_jump: Button
var _title := ""
var _note := ""
var _key_cap: StyleBox
const CLOCK := preload("res://scripts/world_shell/WorldClock.gd")
var _clock: CLOCK
var _time_button: Button
var _speed_button: Button

func setup(owner_ui: CanvasLayer) -> void:
	ui = owner_ui
	hud = get_tree().get_first_node_in_group("hud")
	player = ui.player
	camera = get_viewport().get_camera_3d()
	_font = ui._font
	_key_cap = BUTTON_SHAPE.capsule(ui._style(Color("#254952"),Color("#8ea697")))
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	set_anchors_and_offsets_preset(PRESET_FULL_RECT)
	hud.quest_panel.hide()
	hud.root.get_node("ControlsHint").hide()
	_touch = DisplayServer.is_touchscreen_available()
	for path in ui._paths:
		_store_path(path.points,false)
	for bridge in ui.shell.bridges:
		_store_path(bridge.points,true)
	for id in ui.GARDEN.GARDENS:
		_lakes.append_array(ui.GARDEN.manifest(id).lakes)
	_lakes.append([-158.4,147.6,21.,21.])
	radar = _button("",PRESET_TOP_RIGHT,Rect2(-212,18,190,222),_map,true)
	radar.tooltip_text = "世界地图和快速传送   M"
	task = _button("",PRESET_TOP_LEFT,Rect2(24,24,320,96),ui.open_quests,true)
	task.tooltip_text = "查看旅程任务   J"
	_clock = ui.get_parent().shell_builder.clock
	_time_button = _button("",PRESET_TOP_LEFT,Rect2(24,130,200,44),_clock.next_phase,true)
	_time_button.tooltip_text = "切换时段   L"
	_speed_button = _button("",PRESET_TOP_LEFT,Rect2(224,130,76,44),_clock.toggle_speed,true)
	_speed_button.tooltip_text = "切换时间流速   1× / 12×"
	_button("找人   T",PRESET_BOTTOM_RIGHT,Rect2(-460,-70,112,46),ui.open_lessons)
	book = _button("手账   B",PRESET_BOTTOM_RIGHT,Rect2(-336,-70,178,46),ui.open_book)
	_button("菜单  Esc",PRESET_BOTTOM_RIGHT,Rect2(-146,-70,122,46),ui.menu)
	interact = _button("",PRESET_CENTER_BOTTOM,Rect2(-202,-144,404,56),_act)
	interact.add_theme_font_size_override("font_size",21)
	interact.hide()
	keys = Label.new()
	keys.text = "  WASD  移动     Shift  跑步     空格  跳跃     拖动  转向     滚轮  缩放  "
	keys.add_theme_font_size_override("font_size",16)
	keys.add_theme_color_override("font_color",IVORY)
	keys.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	keys.add_theme_stylebox_override("normal",ui._style(Color("#0d2635ba"),Color("#dfc48644")))
	keys.mouse_filter = MOUSE_FILTER_IGNORE
	add_child(keys)
	_position(keys,PRESET_BOTTOM_LEFT,Rect2(24,-68,551,42))
	_touch_jump = _button("跳",PRESET_BOTTOM_RIGHT,Rect2(-130,-236,88,88),player.hop)
	_touch_jump.add_theme_font_size_override("font_size",28)
	_touch_jump.visible = _touch
	for panel in [hud.toast_panel]:
		panel.add_theme_stylebox_override("panel",ui._style(INK_DEEP,GOLD))
	hud.toast_label.add_theme_color_override("font_color",IVORY)
	_update()

func _button(text: String, preset: int, rect: Rect2, fn: Callable, clear := false) -> Button:
	var b := Button.new()
	b.text = text
	b.mouse_default_cursor_shape = CURSOR_POINTING_HAND
	b.focus_mode = FOCUS_NONE
	b.pressed.connect(fn)
	b.add_theme_font_size_override("font_size",17)
	for k in ["normal","hover","pressed"]:
		var s: StyleBox = StyleBoxEmpty.new() if clear else BUTTON_SHAPE.capsule(ui._style(
			INK if k == "normal" else Color("#216065"),Color("#e3c58788") if k=="normal" else GOLD))
		b.add_theme_stylebox_override(k,s)
	for state in ["font_color","font_hover_color","font_pressed_color"]:
		b.add_theme_color_override(state,IVORY if state=="font_color" else GOLD)
	add_child(b)
	_position(b,preset,rect)
	return b

func _position(c: Control, preset: int, r: Rect2) -> void:
	c.set_anchors_preset(preset)
	c.offset_left = r.position.x
	c.offset_right = r.end.x
	c.offset_top = r.position.y
	c.offset_bottom = r.end.y

func _map() -> void:
	ui.open_map("explore")

func _act() -> void:
	var manager := get_tree().get_first_node_in_group("interaction_manager")
	if manager:
		manager.activate_current()

func _store_path(points: Array, bridge: bool) -> void:
	if points.size()<2: return
	var a := Vector2(points[0][0],points[0][-1])
	for j in range(1,points.size()):
		var p: Array = points[j]
		var b := Vector2(p[0],p[-1])
		if a.distance_squared_to(b)<7. and j<points.size()-1:
			continue
		var steps := maxi(1,ceili(a.distance_to(b)/10.))
		for i in steps:
			var c := a.lerp(b,float(i)/steps)
			var d := a.lerp(b,float(i+1)/steps)
			var cell := Vector2i((c/48.).floor())
			if not _paths.has(cell): _paths[cell] = []
			_paths[cell].append([c,d,bridge])
		a = b

func _process(delta: float) -> void:
	if player == null: return
	_timer += delta
	_stroke += delta
	visible = _visible and player.input_enabled and not camera.overview_enabled and not hud.modal_open()
	if not visible:
		_finger = -1
		_orbit = -1
		player.stick = Vector2.ZERO
	if _timer >= .13:
		_timer = .0
		_update()
	if visible:
		if _stroke > .038:
			queue_redraw()
			_stroke = .0
		var manager := get_tree().get_first_node_in_group("interaction_manager")
		interact.visible = manager != null and manager.current != null
		if interact.visible:
			var prompt: String = ("点按    " if _touch else "E    ")+hud.prompt_label.text.trim_prefix("E ").strip_edges()
			if interact.text != prompt:
				interact.text = prompt
		keys.visible = not _touch and not interact.visible
		_touch_jump.visible = _touch

func _update() -> void:
	var found: String = ui._player_island()
	if found != "":
		_here = found
		GameState.current_scene_id = _here
	var journal = ui.journal
	if journal != null:
		book.text = "B    "+journal.summary_text()
	_goal = ui.guidance()
	_leg = {}
	if not _goal.is_empty():
		_leg = ui.first_crossing(_here,str(_goal.island))
	_title = str(_goal.get("name","群岛漫游"))
	if _leg.is_empty():
		_note = str(_goal.get("hint","探索十二座岛屿"))
	else:
		_note = "途经"+str(_leg.name)
	if _touch:
		_stick_center = Vector2(160,size.y-158) if _finger<0 else _stick_center

func _input(event: InputEvent) -> void:
	if not visible: return
	if event is InputEventScreenTouch:
		_touch = true
		if event.pressed:
			if _time_button.get_rect().has_point(event.position) or _speed_button.get_rect().has_point(event.position):
				return
			if event.position.x < size.x*.38 and event.position.y > size.y*.45:
				_finger = event.index
				_stick_center = event.position
				_knob = Vector2.ZERO
			else:
				_orbit = event.index
		elif event.index == _finger:
			player.stick = Vector2.ZERO
			_finger = -1
			_knob = Vector2.ZERO
		elif event.index == _orbit:
			_orbit = -1
	elif event is InputEventScreenDrag:
		if event.index == _finger:
			_knob = (event.position-_stick_center).limit_length(78.)
			player.stick = _knob/78. if _knob.length() > 9 else Vector2.ZERO
			get_viewport().set_input_as_handled()
		elif event.index == _orbit:
			camera.heading -= .19*event.relative.x
			camera.pitch = clampf(camera.pitch + event.relative.y*.14,10.,62.)
			get_viewport().set_input_as_handled()

func _text(p: Vector2, text: String, pt: int, color: Color, centered := false, w := -1.) -> void:
	if centered:
		p.x -= _font.get_string_size(text,HORIZONTAL_ALIGNMENT_LEFT,-1,pt).x*.5
	draw_string(_font,p,text,HORIZONTAL_ALIGNMENT_LEFT,w,pt,color)

func _star(c: Vector2, radius: float) -> void:
	for i in 8:
		var axis := Vector2.UP.rotated(i*PI/4.)
		var tip := c+axis*radius*(1. if i%2==0 else .69)
		draw_colored_polygon(PackedVector2Array([tip,c+axis.orthogonal()*radius*.17,c-axis.orthogonal()*radius*.17]),GOLD)
	draw_circle(c,radius*.17,IVORY,true,-1,true)

func _draw_time(frame: StyleBoxFlat) -> void:
	draw_style_box(frame,Rect2(24,130,276,44))
	var center := Vector2(50,152)
	var phase := _clock.phase_name()
	var tint := GOLD
	if phase == "夜晚":
		tint = Color("#bbddff")
		draw_circle(center,10.,tint,true,-1.,true)
		draw_circle(center+Vector2(4,-3.5),8.,INK_DEEP,true,-1.,true)
	else:
		if phase in ["日出","日落"]: tint = Color("#ffad73")
		draw_circle(center,6.3,tint,true,-1.,true)
		for i in 8:
			var ray := Vector2.UP.rotated(i*PI/4.)
			draw_line(center+ray*8.4,center+ray*12.,tint,1.9,true)
	var minutes := floori(_clock.hour*60.0)
	_text(Vector2(105,159),"%02d:%02d" % [minutes/60,minutes%60],20,IVORY,true)
	_text(Vector2(161,158),phase,17,tint,true)
	if not _touch:
		draw_style_box(_key_cap,Rect2(188,139,26,26))
		_text(Vector2(201,158),"L",15,GOLD if _time_button.is_hovered() else IVORY,true)
	else:
		draw_polyline(PackedVector2Array([Vector2(197,147),Vector2(202,152),Vector2(197,157)]),tint,1.8,true)
	draw_line(Vector2(225,140),Vector2(225,164),Color("#e3c5877f"))
	var accent := GOLD if _clock.speed > 1 or _speed_button.is_hovered() else MINT
	for dx in [237.,243.]:
		draw_polyline(PackedVector2Array([Vector2(dx,147),Vector2(dx+4,152),Vector2(dx,157)]),accent,1.7,true)
	_text(Vector2(272,158),str(_clock.speed)+"×",17,accent,true)

func _draw() -> void:
	if camera == null or player == null: return
	var origin := Vector2(player.position.x,player.position.z)
	var rotation2 := deg_to_rad(camera.heading)
	var next: Dictionary = _goal if _leg.is_empty() else _leg
	var end := Vector2.ZERO
	var dist := 0
	if not next.is_empty():
		var to: Vector3 = next.point
		end = (Vector2(to.x,to.z)-origin).rotated(rotation2)
		dist = roundi(end.length())
	var frame: StyleBoxFlat = ui._style(INK,GOLD if task.is_hovered() else Color("#d8bd7f9a"))
	frame.set_corner_radius_all(28)
	frame.corner_detail = 12
	draw_style_box(frame,Rect2(24,24,320,96))
	var medallion := Vector2(68,72)
	draw_arc(medallion,27.,0,TAU,48,Color("#aa9566"),1.4,true)
	draw_arc(medallion,24.,0,TAU,48,Color("#dfc5877c"),1.,true)
	_star(medallion,21.)
	_text(Vector2(112,61),_title,21,IVORY,false,186.)
	if not _touch:
		draw_style_box(_key_cap,Rect2(298,39,30,30))
		_text(Vector2(313,60),"J",16,IVORY,true)
	_text(Vector2(112,93),_note,16,GOLD,false,159.)
	if not next.is_empty():
		_text(Vector2(287,93),str(dist)+" m",15,MINT,true)
	var center := Vector2(size.x-115.,110.)
	_radar(center,origin,rotation2,end)
	BUTTON_SHAPE.capsule(frame)
	draw_style_box(frame,Rect2(center.x-94,199,188,36))
	_text(Vector2(center.x,223),"M   "+str(ui._island(_here).get("name","群岛航路")),17,IVORY,true)
	_draw_time(frame)
	if _touch:
		draw_circle(_stick_center,90,Color("#13384077"),true,-1,true)
		draw_arc(_stick_center,87,0.,TAU,60,GOLD,2.,true)
		draw_circle(_stick_center+_knob,35,Color("#fff3c3ac"),true,-1,true)
	elif not next.is_empty() and dist>5 and not camera.is_position_behind(next.point+Vector3.UP*2.):
		var mark := camera.unproject_position(next.point+Vector3.UP*(3.4 if _leg.is_empty() else 2.5))
		if mark.x>348. and mark.x<size.x-229. and mark.y>115. and mark.y<size.y-226. and dist<65:
			mark.y += 3.*sin(Time.get_ticks_msec()*.003)
			draw_circle(mark,12.,INK,true,-1,true)
			draw_arc(mark,11.,0.,TAU,24,GOLD,1.5,true)
			_star(mark,8.)

func _radar(c: Vector2, origin: Vector2, angle: float, end: Vector2) -> void:
	const SCALE := 1.84
	draw_circle(c,87.,INK,true,-1,true)
	draw_arc(c,84.,0.,TAU,96,GOLD,1.5,true)
	draw_circle(c,76.,Color("#416858"),true,-1,true)
	var cell := Vector2i((origin/48.).floor())
	for lake in _lakes:
		var p := Vector2(lake[0],lake[1])
		if p.distance_to(origin)>80: continue
		var outline := PackedVector2Array()
		for j in 24:
			var d := Vector2(lake[2],lake[3])*Vector2.RIGHT.rotated(j*TAU/24.)
			outline.append(((p+d-origin).rotated(angle)*SCALE).limit_length(75.)+c)
		if Geometry2D.triangulate_polygon(outline).size()>0:
			draw_colored_polygon(outline,Color("#347c86"))
	for x in range(-1,2):
		for z in range(-1,2):
			for row in _paths.get(cell+Vector2i(x,z),[]):
				var a: Vector2 = (row[0]-origin).rotated(angle)*SCALE
				var b: Vector2 = (row[1]-origin).rotated(angle)*SCALE
				if a.length_squared()>5476. and b.length_squared()>5476.: continue
				draw_line(c+a.limit_length(74),c+b.limit_length(74),Color("#dbaf77") if row[2] else Color("#bed0ac"),5. if row[2] else 3.,true)
	for j in 32:
		var ray := Vector2.UP.rotated(angle+TAU*j/32.)
		draw_line(c+ray*76.,c+ray*(83. if j%8==0 else 79.),GOLD,1.,true)
	var n := c+Vector2.UP.rotated(angle)*76.
	draw_circle(n,11.,INK_DEEP)
	_text(n+Vector2(0,5),"N",14,IVORY,true)
	for node in ui.shell.facilities + ui.shell.npcAnchors + ui.shell.explorationPoints:
		var loc := Vector2(node.position[0],node.position[2])
		var p := (loc-origin).rotated(angle)*SCALE
		if p.length_squared()>4520. or absf(float(node.position[1])-player.position.y)>8.: continue
		var f: bool = node.has("facilityId")
		draw_circle(c+p,6. if f else 4.,INK_DEEP,true,-1,true)
		draw_circle(c+p,4.5 if f else 3.,IVORY if f else (GOLD if node.has("anchorId") else MINT),true,-1,true)
	for i in ui.journal.locations.size():
		var at: Vector3 = ui.journal.locations[i]
		if absf(at.y-player.position.y)>6. or ui.journal._owned(i): continue
		var p := (Vector2(at.x,at.z)-origin).rotated(angle)*SCALE
		if p.length()<66.:
			_star(c+p,7.)
	if end.length()>1.:
		var goal := c+(end*SCALE).limit_length(66.)
		draw_dashed_line(c,goal,GOLD,2.,4.)
		draw_circle(goal,8.,INK_DEEP,true,-1,true)
		draw_arc(goal,7.,0.,TAU,24,GOLD,1.5,true)
		_star(goal,6.)
	draw_circle(c,11.,INK_DEEP,true,-1,true)
	draw_colored_polygon(PackedVector2Array([c+Vector2(0,-10),c+Vector2(7,6),c+Vector2(0,3),c+Vector2(-7,6)]),IVORY)
