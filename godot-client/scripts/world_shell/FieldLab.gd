extends ColorRect
## Shared frame for optional, world-only challenges. Lesson-bound interactions
## are resolved first by FacilityInteractable and TeachingDirector.
signal leave
signal travel(index: int)

const TASKS := {
	10: ["钟摆校准",preload("res://scripts/world_shell/PendulumPuzzle.gd"),"pendulum"],
	15: ["编程跑道",preload("res://scripts/world_shell/RobotPuzzle.gd"),"robot"],
	16: ["水量调度",preload("res://scripts/world_shell/WaterPuzzle.gd"),"water"],
}
const BADGE := "item.shell.inventor-badge"
const PAPER := Color("#fff5d7")
const MINT := Color("#89e4c9")
const GOLD := Color("#f1ca80")
const FRAME_SIZE := Vector2(1120,728)
var _panel: Panel
var _footer: Label
var _next_button: Button
var _face: Font
var _index: int
var _finished := false
var puzzle: Control

static func flag(index: int) -> String:
	return "world.shell.lab."+str(TASKS[index][2])

static func count_complete() -> int:
	var count := 0
	for key in TASKS:
		if GameState.has_flag(flag(key)): count += 1
	return count

static func next_stop() -> int:
	for key in TASKS:
		if not GameState.has_flag(flag(key)): return key
	return 0

func setup(index: int, face: Font) -> void:
	_index = index
	_face = face
	color = Color("#041d28ad")
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	_panel = Panel.new()
	var frame := StyleBoxFlat.new()
	frame.bg_color = Color("#102f38")
	frame.border_color = Color("#b59a62")
	frame.set_border_width_all(2)
	frame.set_corner_radius_all(24)
	frame.shadow_size = 16
	frame.shadow_color = Color("#03101844")
	_panel.add_theme_stylebox_override("panel",frame)
	_panel.size = FRAME_SIZE
	add_child(_panel)
	resized.connect(_layout)
	_layout()
	_label("第 %02d 站" % index,Rect2(33,18,114,62),24,GOLD)
	_label(str(TASKS[index][0]),Rect2(160,12,358,70),35,PAPER)
	_label("河湾学苑    /    发明家挑战",Rect2(625,17,298,62),21,MINT)
	_button("退出",Rect2(950,20,140,59),leave.emit)
	puzzle = TASKS[index][1].new()
	puzzle.name = "Experiment"
	puzzle.position = Vector2(30,100)
	puzzle.size = Vector2(1060,508)
	_panel.add_child(puzzle)
	puzzle.connect("solved",_on_solved,CONNECT_ONE_SHOT)
	puzzle.call("setup",face)
	var rule := ColorRect.new()
	rule.color = Color("#355962")
	rule.position = Vector2(30,631)
	rule.size = Vector2(1060,1)
	_panel.add_child(rule)
	_footer = _label("",Rect2(34,640,805,68),21,Color("#bfdbd7"))
	_footer.text = "实验记录    %d / 3       通过三项挑战，获得小小发明家徽章。" % count_complete()
	if GameState.has_flag(flag(_index)):
		_footer.text = "已通过这一站    ·    可以反复练习，原有记录会保留。"
	_next_button = _button("继续探索",Rect2(855,648,235,61),_advance)
	_next_button.hide()

func _layout() -> void:
	var room := size - Vector2(36,30)
	var fit := minf(1., minf(room.x/FRAME_SIZE.x,room.y/FRAME_SIZE.y))
	_panel.scale = Vector2.ONE*maxf(.05,fit)
	_panel.position = (size-FRAME_SIZE*_panel.scale)*.5

func _label(text_value: String, rect: Rect2, pt: int, tint: Color) -> Label:
	var label := Label.new()
	label.position = rect.position
	label.size = rect.size
	label.text = text_value
	label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	label.add_theme_color_override("font_color",tint)
	label.add_theme_font_override("font",_face)
	label.add_theme_font_size_override("font_size",pt)
	_panel.add_child(label)
	return label

func _button(text_value: String, rect: Rect2, action: Callable) -> Button:
	var button := Button.new()
	button.position = rect.position
	button.size = rect.size
	button.text = text_value
	button.focus_mode = Control.FOCUS_NONE
	button.mouse_default_cursor_shape = CURSOR_POINTING_HAND
	button.add_theme_font_size_override("font_size",22)
	button.pressed.connect(action)
	_panel.add_child(button)
	return button

func _on_solved() -> void:
	if _finished or not is_inside_tree() or is_queued_for_deletion(): return
	_finished = true
	var fresh := not GameState.has_flag(flag(_index))
	var earned := false
	if fresh: GameState.set_flag(flag(_index))
	if count_complete() == TASKS.size() and not GameState.has_item(BADGE):
		GameState.add_item(BADGE)
		earned = true
	if fresh or earned: SaveClient.request_save()
	var remaining := next_stop()
	_footer.add_theme_color_override("font_color",GOLD)
	if earned:
		_footer.text = "三项挑战全部通过！小小发明家徽章已放入物品栏。"
	else:
		_footer.text = "校验成功    ·    实验记录   %d / 3" % count_complete()
	if remaining != 0:
		_next_button.text = "去 %02d 号  ·  %s" % [remaining,TASKS[remaining][0]]
	_next_button.show()

func _advance() -> void:
	if not _finished: return
	var remaining := next_stop()
	if remaining == 0:
		leave.emit()
	else:
		travel.emit(remaining)
