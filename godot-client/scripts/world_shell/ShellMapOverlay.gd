class_name ShellMapOverlay
extends CanvasLayer
## ShellMapOverlay — 河湾学苑固定世界的 36 设施小地图 + 完整世界地图 + 设施索引。
## 所有岛屿/设施/NPC/桥梁/传送坐标来自 WorldAdapter.spec.extensions.shell；
## 小地图和大地图使用同一个世界 XZ → 地图投影，不另存坐标。

const HIGHLANDS := preload("res://scripts/world_shell/Highlands.gd")
const GARDEN := preload("res://scripts/world_shell/GardenCampus.gd")
const NATURE := preload("res://scripts/world_shell/NatureWilds.gd")
var _paths: Array = []
const CARDS := preload("res://scripts/world_shell/ObservationCards.gd")
const FIELD_LAB := preload("res://scripts/world_shell/FieldLab.gd")
const BUTTON_SHAPE := preload("res://scripts/ui/ButtonShape.gd")
var _lab: Control
const WORLD_QUEST := "quest.shell.orientation"

var player: Node3D
var shell: Dictionary = {}
var _font: Font
var _pulse := 0.0
var _last_redraw := 0.0
var _zoom := 1.0
var _pan := Vector2.ZERO
var _filter := "all"
var _selected_facility_id := ""
var _tracked_facility_id := ""
var _map_mode := "explore"
var _dragging := false
var _drag_moved := 0.0

var _root: Control
var _mini_canvas
var journal
var _pinned := {}
var _graph := {}
var _land := {}
var _last_island := ""
var _page := ""
const PREFERENCES := "user://hewang-display.cfg"
var _standard_msaa: Viewport.MSAA
var _muted := false
enum Quality { STANDARD, FINE, ECONOMY }
const QUALITY_NAMES := ["标准","精细","流畅"]
const QUALITY_NOTES := ["原分辨率，动态光影","原分辨率，高清阴影，显存占用较高","降低分辨率，保留近景动态阴影"]
var _quality := Quality.STANDARD
var _map_canvas
var _full_root: Control
var _info_modal: Control
var _info_body: VBoxContainer
var _list_box: VBoxContainer
var _info_title: Label
var _info_meta: Label
var _info_desc: Label
var _info_tags: Label
var _travel_button: Button
var _track_button: Button
var _hint_label: Label

func setup(player_node: Node3D) -> void:
	player = player_node
	add_to_group("shell_ui")
	layer = 25
	shell = WorldAdapter.spec.get("extensions", {}).get("shell", {})
	if typeof(shell) != TYPE_DICTIONARY or shell.is_empty():
		visible = false
		return
	_font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
	var hud := get_tree().get_first_node_in_group("hud")
	if _font == null and hud != null and hud.get("font") is Font:
		_font = hud.get("font") as Font
	if _font == null:
		_font = ThemeDB.fallback_font
	_paths = shell.paths.filter(func(p): return not WorldShellBuilder.has_custom_terrain(p.islandId))
	for id in GARDEN.GARDENS:
		for points in GARDEN.manifest(id).paths:
			_paths.append({"points":points})
	# 自然岛步道由 NatureWilds 烘焙，地图用同一份点列，避免步道与图面错位。
	_paths.append_array(NATURE.map_paths())
	for id in HIGHLANDS.BIOMES:
		_paths.append_array(HIGHLANDS.paths(id))
	_build_routes()
	_standard_msaa = get_viewport().msaa_3d
	_restore_settings()
	_build_ui()
	set_process(true)
	print("[ShellMap] ready facilities=%d islands=%d" % [shell.get("facilities", []).size(), shell.get("islands", []).size()])

func _process(delta: float) -> void:
	_pulse += delta
	if is_instance_valid(_scope):
		_scope_angle += (float(Input.is_key_pressed(KEY_LEFT))-float(Input.is_key_pressed(KEY_RIGHT)))*delta*1.5
		_scope.rotation.y = lerp_angle(_scope.rotation.y,_scope_angle,1.-exp(-6.*delta))
	if _map_canvas != null and _map_canvas.is_visible_in_tree() and _pulse-_last_redraw > .04:
		_last_redraw = _pulse
		_map_canvas.queue_redraw()

func _unhandled_input(event: InputEvent) -> void:
	if _full_root == null or _info_modal == null:
		return
	if not (event is InputEventKey) or not event.pressed or event.echo:
		return
	var key := (event as InputEventKey).keycode
	if journal.is_open():
		if key in [KEY_ESCAPE, KEY_B]:
			journal.close_journal()
			get_viewport().set_input_as_handled()
		return
	if is_modal_open():
		if key in [KEY_ESCAPE,KEY_M] or (_page=="courses" and key==KEY_T) or (_page=="quests" and key==KEY_J):
			close_map()
			get_viewport().set_input_as_handled()
		return
	if not player.get("input_enabled") or get_tree().get_first_node_in_group("hud").modal_open():
		return
	var cam := get_viewport().get_camera_3d()
	if cam.get("overview_enabled"): return
	match key:
		KEY_M: open_map()
		KEY_B: open_book()
		KEY_T: open_lessons()
		KEY_J: open_quests()
		KEY_ESCAPE: menu()
		KEY_H: set_minimap_visible(not _mini_canvas._visible)
		KEY_L:
			if event.is_command_or_control_pressed() or event.alt_pressed: return
			get_parent().shell_builder.clock.next_phase()
		KEY_C:
			var goal := guidance()
			if goal.is_empty():
				cam.call("snap_to_target")
			else:
				var leg := first_crossing(_player_island(),goal.island)
				cam.call("face",leg.get("point",goal.point))
		_: return
	get_viewport().set_input_as_handled()

# ——————————————————————————————————————————————
# UI 构建
# ——————————————————————————————————————————————

func _build_ui() -> void:
	_root = Control.new()
	_root.name = "ShellMapRoot"
	_root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var theme := Theme.new()
	theme.default_font = _font
	theme.default_font_size = 17
	for state in ["normal","hover","pressed","disabled"]:
		var tone := Color("#205258") if state == "normal" else (Color("#9ba9a0") if state=="disabled" else Color("#337b76"))
		var frame := _style(tone,Color("#d6b775") if state == "hover" else Color("#467976"))
		theme.set_stylebox(state,"Button",frame)
	BUTTON_SHAPE.apply_theme(theme, Color("#d6b775"))
	for key in ["font_color","font_hover_color","font_pressed_color","font_focus_color"]:
		theme.set_color(key,"Button",Color("#fff6dd"))
	theme.set_color("font_color","Label",Color("#194349"))
	_root.theme = theme
	add_child(_root)
	journal = preload("res://scripts/world_shell/DiscoveryJournal.gd").new()
	journal.name = "DiscoveryJournal"
	add_child(journal)
	journal.setup(player,shell)
	journal.track_requested.connect(pin)
	_build_minimap()
	_build_full_map()
	_build_info_modal()

func set_minimap_visible(value: bool) -> void:
	_mini_canvas._visible = value

func _build_minimap() -> void:
	_mini_canvas = preload("res://scripts/world_shell/VoyageHUD.gd").new()
	_mini_canvas.name = "ShellMinimapPanel"
	_root.add_child(_mini_canvas)
	_mini_canvas.setup(self)

func _build_full_map() -> void:
	_full_root = Control.new()
	_full_root.name = "ShellFullMap"
	_full_root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_full_root.mouse_filter = Control.MOUSE_FILTER_STOP
	_full_root.visible = false
	_root.add_child(_full_root)
	var dim := ColorRect.new()
	dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	dim.color = Color(0.06, 0.09, 0.09, 0.62)
	dim.mouse_filter = Control.MOUSE_FILTER_STOP
	_full_root.add_child(dim)
	var panel := PanelContainer.new()
	panel.set_anchors_preset(Control.PRESET_FULL_RECT)
	panel.offset_left = 42
	panel.offset_top = 26
	panel.offset_right = -42
	panel.offset_bottom = -26
	panel.add_theme_stylebox_override("panel", _style(Color(0.965, 0.945, 0.900, 0.985), Palette.gold(), 1.0))
	_full_root.add_child(panel)
	var margin := MarginContainer.new()
	margin.add_theme_constant_override("margin_left", 16)
	margin.add_theme_constant_override("margin_right", 16)
	margin.add_theme_constant_override("margin_top", 12)
	margin.add_theme_constant_override("margin_bottom", 12)
	panel.add_child(margin)
	var outer := VBoxContainer.new()
	outer.add_theme_constant_override("separation", 8)
	margin.add_child(outer)
	var header := HBoxContainer.new()
	outer.add_child(header)
	var title := Label.new()
	title.text = "河湾学苑    /    群岛地图"
	title.add_theme_font_size_override("font_size", 25)
	title.add_theme_color_override("font_color", Palette.teal_dark())
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	header.add_child(title)
	_hint_label = Label.new()
	_hint_label.text = "滚轮缩放 · 拖拽平移 · 点击设施查看详情 · Esc 关闭"
	_hint_label.add_theme_font_size_override("font_size", 16)
	_hint_label.add_theme_color_override("font_color", Palette.stone_dark())
	header.add_child(_hint_label)
	var close_button := Button.new()
	close_button.text = "关闭"
	close_button.custom_minimum_size = Vector2(72, 30)
	close_button.pressed.connect(close_map)
	header.add_child(close_button)
	var body := HBoxContainer.new()
	body.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body.add_theme_constant_override("separation", 12)
	outer.add_child(body)
	var map_box := VBoxContainer.new()
	map_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	map_box.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body.add_child(map_box)
	_map_canvas = MapCanvas.new()
	_map_canvas.name = "ShellFullMapCanvas"
	_map_canvas.clip_contents = true
	_map_canvas.overlay = self
	_map_canvas.large = true
	_map_canvas.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_map_canvas.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_map_canvas.custom_minimum_size = Vector2(640, 420)
	map_box.add_child(_map_canvas)
	var legend := Label.new()
	legend.text = "编号   设施       金点   导师       菱形   传送门       绿点   探索点       实线   桥梁       三角   当前位置"
	legend.add_theme_font_size_override("font_size", 15)
	legend.add_theme_color_override("font_color", Palette.stone_dark())
	map_box.add_child(legend)
	var sidebar := VBoxContainer.new()
	sidebar.custom_minimum_size = Vector2(380, 0)
	sidebar.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body.add_child(sidebar)
	var side_title := Label.new()
	side_title.text = "选择目的地"
	side_title.add_theme_font_size_override("font_size", 20)
	side_title.add_theme_color_override("font_color", Palette.teal())
	sidebar.add_child(side_title)
	var filters := GridContainer.new()
	filters.columns = 3
	sidebar.add_child(filters)
	_add_filter_button(filters, "all", "全部")
	for category in shell.get("categories", []):
		if typeof(category) == TYPE_DICTIONARY:
			_add_filter_button(filters, str(category.get("categoryId", "")), str(category.get("label", "")))
	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.custom_minimum_size = Vector2(0, 160)
	sidebar.add_child(scroll)
	_list_box = VBoxContainer.new()
	_list_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_list_box.add_theme_constant_override("separation", 2)
	scroll.add_child(_list_box)
	var info_panel := PanelContainer.new()
	info_panel.custom_minimum_size = Vector2(0, 208)
	info_panel.add_theme_stylebox_override("panel", _style(Color(0.99, 0.975, 0.94, 1.0), Palette.teal_light(), 1.0))
	sidebar.add_child(info_panel)
	var info_margin := MarginContainer.new()
	info_margin.add_theme_constant_override("margin_left", 10)
	info_margin.add_theme_constant_override("margin_right", 10)
	info_margin.add_theme_constant_override("margin_top", 8)
	info_margin.add_theme_constant_override("margin_bottom", 8)
	info_panel.add_child(info_margin)
	var info_box := VBoxContainer.new()
	info_box.add_theme_constant_override("separation", 4)
	info_margin.add_child(info_box)
	_info_title = Label.new()
	_info_title.text = "点击地图或列表中的设施"
	_info_title.add_theme_font_size_override("font_size", 18)
	_info_title.add_theme_color_override("font_color", Palette.teal_dark())
	info_box.add_child(_info_title)
	_info_meta = Label.new()
	_info_meta.add_theme_font_size_override("font_size", 15)
	_info_meta.add_theme_color_override("font_color", Palette.gold())
	info_box.add_child(_info_meta)
	_info_desc = Label.new()
	_info_desc.add_theme_color_override("font_color", Palette.ink())
	_info_desc.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_info_desc.custom_minimum_size = Vector2(0, 52)
	_info_desc.add_theme_font_size_override("font_size", 16)
	info_box.add_child(_info_desc)
	_info_tags = Label.new()
	_info_tags.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_info_tags.add_theme_font_size_override("font_size", 15)
	_info_tags.add_theme_color_override("font_color", Palette.stone_dark())
	info_box.add_child(_info_tags)
	var actions := HBoxContainer.new()
	actions.add_theme_constant_override("separation", 6)
	info_box.add_child(actions)
	_track_button = Button.new()
	_track_button.text = "定位追踪"
	_track_button.custom_minimum_size = Vector2(130, 39)
	_track_button.pressed.connect(_on_track_pressed)
	actions.add_child(_track_button)
	_travel_button = Button.new()
	_travel_button.text = "快速传送"
	_travel_button.custom_minimum_size = Vector2(130, 39)
	_travel_button.pressed.connect(_on_travel_pressed)
	actions.add_child(_travel_button)
	_rebuild_list()
	_select_facility(_quest_facility_id())

func _add_filter_button(container: GridContainer, filter_id: String, label: String) -> void:
	var button := Button.new()
	button.text = label
	button.custom_minimum_size = Vector2(112, 27)
	button.add_theme_font_size_override("font_size", 15)
	button.pressed.connect(func(): _set_filter(filter_id))
	container.add_child(button)

func _build_info_modal() -> void:
	_info_modal = Control.new()
	_info_modal.name = "ShellInfoModal"
	_info_modal.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_info_modal.mouse_filter = Control.MOUSE_FILTER_STOP
	_info_modal.visible = false
	_root.add_child(_info_modal)
	var dim := ColorRect.new()
	dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	dim.color = Color(0.06, 0.09, 0.09, 0.58)
	dim.mouse_filter = Control.MOUSE_FILTER_STOP
	_info_modal.add_child(dim)
	var panel := PanelContainer.new()
	panel.set_anchors_preset(Control.PRESET_CENTER)
	panel.offset_left = -330
	panel.offset_right = 330
	panel.offset_top = -240
	panel.offset_bottom = 240
	panel.add_theme_stylebox_override("panel", _style(Color(0.97, 0.955, 0.92, 1.0), Palette.gold(), 1.0))
	_info_modal.add_child(panel)
	var margin := MarginContainer.new()
	margin.add_theme_constant_override("margin_left", 18)
	margin.add_theme_constant_override("margin_right", 18)
	margin.add_theme_constant_override("margin_top", 14)
	margin.add_theme_constant_override("margin_bottom", 14)
	panel.add_child(margin)
	var vbox := VBoxContainer.new()
	vbox.add_theme_constant_override("separation", 8)
	margin.add_child(vbox)
	var close_button := Button.new()
	close_button.text = "关闭"
	close_button.custom_minimum_size = Vector2(80, 30)
	close_button.size_flags_horizontal = Control.SIZE_SHRINK_END
	close_button.pressed.connect(close_info)
	vbox.add_child(close_button)
	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	vbox.add_child(scroll)
	_info_body = VBoxContainer.new()
	_info_body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_info_body.add_theme_constant_override("separation", 6)
	scroll.add_child(_info_body)

# ——————————————————————————————————————————————
# 地图控制
# ——————————————————————————————————————————————

func open_map(mode: String = "explore") -> void:
	if shell.is_empty() or _full_root == null:
		return
	_page = "map"
	_map_mode = mode
	_close_info_only()
	_full_root.visible = true
	_set_player_input(false)
	_rebuild_list()
	var next := _tracked_facility_id if _tracked_facility_id != "" else _quest_facility_id()
	if next != "":
		_selected_facility_id = next
	if _selected_facility_id == "":
		_selected_facility_id = shell.facilities[0].facilityId
	_select_facility(_selected_facility_id)
	if _hint_label != null:
		_hint_label.text = "快速传送：点击设施后按「快速传送」" if mode == "fast-travel" else "滚轮缩放 · 拖拽平移 · 点击设施查看详情 · Esc 关闭"

func close_map() -> void:
	_exit_lab()
	_exit_panorama()
	_page = ""
	_dragging = false
	_close_info_only()
	if _full_root != null:
		_full_root.visible = false
	_set_player_input(true)

func _exit_lab() -> void:
	if is_instance_valid(_lab):
		_lab.hide()
		_lab.queue_free()
		_lab = null

func _start_lab(index: int) -> void:
	if is_instance_valid(_lab): return
	_close_info_only()
	_full_root.hide()
	_set_player_input(false)
	_page = "lab"
	var challenge := FIELD_LAB.new()
	_lab = challenge
	_root.add_child(challenge)
	challenge.leave.connect(close_map)
	challenge.travel.connect(_travel_lab)
	challenge.setup(index,_font)

func _travel_lab(index: int) -> void:
	var f := _site(index)
	if f.is_empty() or not _is_unlocked(f): return
	_exit_lab()
	_travel_to_facility(str(f.facilityId))

func open_lab_index() -> void:
	var lines := []
	var actions := []
	for index in FIELD_LAB.TASKS:
		var done := GameState.has_flag(FIELD_LAB.flag(index))
		var f := _site(index)
		var title: String = FIELD_LAB.TASKS[index][0]
		lines.append(("◆  " if done else "◇  ")+"%02d   %s    ·    %s" % [index,title,f.shortName])
		actions.append({"label":"去"+title,"callback":_travel_lab.bind(index)})
	open_info("发明家挑战    %d / 3" % FIELD_LAB.count_complete(),"选择实验，抵达后按 E 或点按交互。三项全部通过可获小小发明家徽章。",lines,actions)

func _field_note(index: int, answer := -1) -> void:
	var page: Array = CARDS.PAGES[index]
	var solved := GameState.has_flag(CARDS.flag(index))
	var first := not solved
	if answer >= 0 and first:
		solved = CARDS.respond(index,answer)
	var f := _site(index)
	var amount := CARDS.count_complete()
	var place := "%02d  %s    ·    观察记录   %d / %d" % [index,f.shortName,amount,CARDS.PAGES.size()]
	open_info(str(page[0]),place,[])
	for line in [page[1],page[2]]:
		var label := Label.new()
		label.text = line
		label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		label.add_theme_font_size_override("font_size",19)
		label.add_theme_color_override("font_color",Palette.teal_dark())
		_info_body.add_child(label)
	for i in 3:
		var option := Button.new()
		var correct: bool = solved and i == page[4]
		option.text = ("   ✓   " if correct else "   "+["A","B","C"][i]+"   ")+str(page[3][i])
		option.alignment = HORIZONTAL_ALIGNMENT_LEFT
		option.custom_minimum_size.y = 46
		option.disabled = solved or i == answer
		option.add_theme_font_size_override("font_size",19)
		option.add_theme_color_override("font_disabled_color",Color("#fff5d7") if correct else Color("#436163"))
		var shade := Color("#24756b") if correct else (Color("#efd6c4") if not solved else Color("#e1e6d9"))
		option.add_theme_stylebox_override("disabled",BUTTON_SHAPE.capsule(_style(shade,Color("#bfbd9c"))))
		option.pressed.connect(_field_note.bind(index,i))
		_info_body.add_child(option)
	var detail := Label.new()
	detail.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	detail.add_theme_color_override("font_color",Color("#83502d"))
	detail.text = "选一个答案，记录你的发现。" if answer < 0 else "这个选项和线索不符。再读一遍题目，换一个试试。"
	if solved:
		detail.text = str(page[5])
		if first and amount == CARDS.PAGES.size():
			GameState.toast_requested.emit("获得河湾观察员徽章，已放入物品栏")
	_info_body.add_child(detail)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation",10)
	_info_body.add_child(row)
	var next := CARDS.next_stop(index)
	var actions := [["返回探索",close_map],["找人问问",open_lessons]]
	if solved and next: actions.append(["前往 %02d 号" % next,_travel_to_facility.bind(_site(next).facilityId)])
	for entry in actions:
		var button := Button.new()
		button.text = entry[0]
		button.custom_minimum_size = Vector2(143,44)
		button.pressed.connect(entry[1])
		row.add_child(button)

func open_facility(facility: Dictionary) -> void:
	var site := int(facility.index)
	if site == 1:
		open_info("欢迎来到河湾学苑","从双塔出发，选择你想走的第一条路。",[
			"心里有个问题？按 T 找阿禾，走到身边按 E 或点按交互按钮跟他聊。",
			"想动手试试，去校准钟摆、给机器人编程，或在水车旁量水。",
			"想自由探索，按 M 选地点，按 C 面向目标。集齐六处到访记录，解锁飞艇。"
		],[{"label":"找人问问","callback":open_lessons},{"label":"发明家挑战","callback":open_lab_index},{"label":"查看任务","callback":open_quests}])
		return
	if CARDS.PAGES.has(site):
		_field_note(site)
		return
	if FIELD_LAB.TASKS.has(int(facility.index)):
		_start_lab(int(facility.index))
		return
	if facility.visual.kind == "maker-space":
		open_crafting()
		return
	if facility.visual.kind == "lookout":
		_panorama()
		return
	var category := _category(str(facility.get("categoryId", "")))
	var island := _island(str(facility.get("islandId", "")))
	var unlocked := _is_unlocked(facility)
	var status := "开放" if unlocked else "锁定"
	var lines: Array = [
		str(facility.get("description", "")),
		"%s    ·    %s    ·    %s" % [island.name, category.label, status],
		"按 T 选一个人，到他身边按 E 交谈。",
	]
	if not unlocked:
		var unlock: Dictionary = facility.get("unlock", {})
		lines.append("解锁条件：%s" % str(unlock.get("condition", "课程层解锁")))
	var actions: Array = [
		{"label": "找人问问", "callback": open_lessons},
		{"label": "打开世界地图", "callback": Callable(self, "open_map").bind("explore")},
	]
	actions.append({"label":"查看手账","callback":open_book})
	open_info("%02d  %s" % [int(facility.get("index", 0)), str(facility.get("name", ""))], "群岛见闻", lines, actions)

func _travel_to_facility(facility_id: String) -> void:
	_selected_facility_id = facility_id
	close_info()
	_on_travel_pressed()

func open_info(title: String, subtitle: String, lines: Array, actions: Array = []) -> void:
	_page = "info"
	_full_root.visible = false
	_info_modal.visible = true
	_set_player_input(false)
	for child in _info_body.get_children():
		_info_body.remove_child(child)
		child.queue_free()
	_info_body.get_parent().scroll_vertical = 0
	var title_label := Label.new()
	title_label.text = title
	title_label.add_theme_font_size_override("font_size", 23)
	title_label.add_theme_color_override("font_color", Palette.teal_dark())
	_info_body.add_child(title_label)
	if subtitle != "":
		var sub := Label.new()
		sub.text = subtitle
		sub.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		sub.add_theme_font_size_override("font_size", 14)
		sub.add_theme_color_override("font_color", Palette.gold())
		_info_body.add_child(sub)
	for line_value in lines:
		var line := Label.new()
		line.text = str(line_value)
		line.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		line.add_theme_font_size_override("font_size", 15)
		line.add_theme_color_override("font_color", Palette.ink())
		_info_body.add_child(line)
	if not actions.is_empty():
		var box := HBoxContainer.new()
		box.add_theme_constant_override("separation", 8)
		_info_body.add_child(box)
		for action_value in actions:
			if typeof(action_value) != TYPE_DICTIONARY:
				continue
			var action: Dictionary = action_value
			var button := Button.new()
			button.text = str(action.get("label", "执行"))
			button.custom_minimum_size = Vector2(138, 40)
			var callback: Variant = action.get("callback")
			if callback is Callable:
				button.pressed.connect(callback as Callable)
			box.add_child(button)

func close_info() -> void:
	_info_modal.visible = false
	if not _full_root.visible:
		_set_player_input(true)

func _close_info_only() -> void:
	_info_modal.visible = false

func is_modal_open() -> bool:
	return is_instance_valid(_lab) or is_instance_valid(_scope) or (_full_root != null and _full_root.visible) or (_info_modal != null and _info_modal.visible)

func track_facility(facility_id: String) -> void:
	_pinned = {}
	journal.selected = -1
	_tracked_facility_id = facility_id
	var facility := _facility(facility_id)
	if not facility.is_empty():
		GameState.toast_requested.emit("已标记目标：%02d %s" % [int(facility.get("index", 0)), str(facility.get("shortName", facility.get("name", "")))])
	close_map()

func _set_player_input(enabled: bool) -> void:
	if player == null or not is_instance_valid(player):
		return
	if player.has_method("set_input_enabled"):
		player.call("set_input_enabled", enabled)
	elif player.get("input_enabled") != null:
		player.set("input_enabled", enabled)

func _set_filter(filter_id: String) -> void:
	_filter = filter_id
	for f in shell.facilities:
		if _filter == "all" or _filter == f.categoryId:
			_select_facility(f.facilityId)
			break
	_list_box.get_parent().scroll_vertical = 0
	_rebuild_list()

func _rebuild_list() -> void:
	if _list_box == null:
		return
	for child in _list_box.get_children():
		child.queue_free()
	var facilities: Array = shell.get("facilities", [])
	facilities = facilities.duplicate()
	facilities.sort_custom(func(a, b): return int(a.get("index", 0)) < int(b.get("index", 0)))
	for facility_value in facilities:
		if typeof(facility_value) != TYPE_DICTIONARY:
			continue
		var facility: Dictionary = facility_value
		if _filter != "all" and str(facility.get("categoryId", "")) != _filter:
			continue
		var button := Button.new()
		button.text = "%02d  %s" % [int(facility.get("index", 0)), str(facility.get("shortName", facility.get("name", "")))]
		button.alignment = HORIZONTAL_ALIGNMENT_LEFT
		button.custom_minimum_size = Vector2(0, 32)
		button.add_theme_font_size_override("font_size", 16)
		var color := _category_color(str(facility.get("categoryId", "")))
		var row := StyleBoxFlat.new()
		row.bg_color = Color("#f6f2e7")
		row.border_color = color
		row.border_width_left = 4
		button.add_theme_stylebox_override("normal", BUTTON_SHAPE.capsule(row))
		button.add_theme_color_override("font_color", Palette.ink() if _is_unlocked(facility) else Palette.stone_dark())
		button.pressed.connect(_select_facility.bind(str(facility.get("facilityId", ""))))
		_list_box.add_child(button)

func _select_facility(facility_id: String) -> void:
	if facility_id == "":
		return
	_selected_facility_id = facility_id
	var facility := _facility(facility_id)
	if facility.is_empty():
		return
	var category := _category(str(facility.get("categoryId", "")))
	var island := _island(str(facility.get("islandId", "")))
	var unlocked := _is_unlocked(facility)
	_info_title.text = "%02d  %s" % [int(facility.get("index", 0)), str(facility.get("name", ""))]
	_info_meta.text = "%s · %s · %s" % [str(category.get("label", "")), str(island.get("name", "")), "开放" if unlocked else "锁定"]
	_info_meta.add_theme_color_override("font_color", Palette.gold() if unlocked else Palette.stone_dark())
	_info_desc.text = str(facility.get("description", ""))
	# A course can repurpose a workshop. Describe the activity the learner
	# will actually find, keeping the original description in free exploration.
	const BENCH := preload("res://scripts/teaching/CourseBench.gd")
	var activity := BENCH.station_activity(WorldAdapter.spec.get("extensions",{}).get("teaching",{}),facility_id)
	if not activity.is_empty():
		_info_title.text = "%02d  %s" % [int(facility.index),str(facility.shortName)]
		var params: Dictionary = activity.get("interaction",{}).get("params",{})
		_info_desc.text = str(activity.get("title",facility.shortName))
		if params.has("variable") and params.has("observable"):
			_info_desc.text += "  ·  " + str(params.variable) + " → " + str(params.observable)
		else:
			_info_desc.text += "  ·  和导师交谈后到这里试一试"
	_info_tags.text = "距此约 %d 米    ·    可追踪路线或传送至入口" % roundi(player.global_position.distance_to(WorldAdapter.vec3(facility.position))) if unlocked else ""
	if not unlocked:
		var unlock: Dictionary = facility.get("unlock", {})
		_info_tags.text += "\n解锁：%s" % str(unlock.get("condition", "课程层解锁"))
	_track_button.visible = true
	_travel_button.visible = true
	_travel_button.disabled = not unlocked
	_info_title.add_theme_color_override("font_color", _category_color(str(facility.get("categoryId", ""))) if unlocked else Palette.stone_dark())
	if _map_canvas != null:
		_map_canvas.queue_redraw()

func _on_track_pressed() -> void:
	if _selected_facility_id != "":
		track_facility(_selected_facility_id)

func _on_travel_pressed() -> void:
	var facility := _facility(_selected_facility_id)
	if facility.is_empty() or not _is_unlocked(facility):
		GameState.toast_requested.emit("该设施尚未解锁")
		return
	var island := _island(str(facility.get("islandId", "")))
	if island.is_empty():
		return
	# Fast travel respects unlocks and lands at the door, including on cross-island trips.
	var destination := entrance(facility)
	_arrive(destination, WorldAdapter.vec3(facility.position), str(facility.shortName), str(facility.visual.kind))
	if _pinned.is_empty() and _tracked_facility_id != "":
		_tracked_facility_id = ""


# ——————————————————————————————————————————————
# 绘制
# ——————————————————————————————————————————————

func _draw_map(canvas: Control, large: bool) -> void:
	var size := canvas.size
	if size.x < 20.0 or size.y < 20.0:
		return
	canvas.draw_rect(Rect2(Vector2.ZERO, size), Color(0.945, 0.925, 0.875, 1.0), true)
	canvas.draw_rect(Rect2(Vector2(4, 4), size - Vector2(8, 8)), Color(0.973, 0.958, 0.918, 1.0), true)
	canvas.draw_rect(Rect2(Vector2(4, 4), size - Vector2(8, 8)), Palette.stone_dark(), false, 1.0)
	var projection := _projection(size, large)
	var bounds: Dictionary = _map_bounds()
	# 经纬网格
	var grid_color := Color(0.55, 0.50, 0.40, 0.10)
	var step_world := 20.0
	var bx0 := float(bounds["x"][0])
	var bx1 := float(bounds["x"][1])
	var bz0 := float(bounds["z"][0])
	var bz1 := float(bounds["z"][1])
	var gx: float = floorf(bx0 / step_world) * step_world
	while gx <= bx1:
		var a := _world_to_map(Vector2(gx, bz0), projection)
		var b := _world_to_map(Vector2(gx, bz1), projection)
		canvas.draw_line(a, b, grid_color, 1.0)
		gx += step_world
	var gz: float = floorf(bz0 / step_world) * step_world
	while gz <= bz1:
		var a := _world_to_map(Vector2(bx0, gz), projection)
		var b := _world_to_map(Vector2(bx1, gz), projection)
		canvas.draw_line(a, b, grid_color, 1.0)
		gz += step_world
	# 岛屿
	for island_value in shell.get("islands", []):
		if typeof(island_value) != TYPE_DICTIONARY:
			continue
		var island: Dictionary = island_value
		if str(island.get("kind", "")) == "underground":
			continue
		var polygon := _packed_polygon(island.get("polygon", []))
		if polygon.size() < 3:
			continue
		var screen := PackedVector2Array()
		for point in polygon:
			screen.append(_world_to_map(point, projection))
		var fill := _color(str(island.get("mapColor", "#7FA96B")), Palette.lawn())
		fill.a = 0.62 if str(island.get("kind", "")) != "crystal" else 0.42
		_draw_filled_polygon(canvas, screen, fill)
		canvas.draw_polyline(screen + PackedVector2Array([screen[0]]), Palette.stone_dark(), 2.0 if large else 1.0)
		if str(island.get("kind", "")) == "crystal":
			_draw_dashed_polygon(canvas, screen, Color(0.62, 0.52, 0.92, 0.9), 5.0)
	# 道路
	for path_value in _paths:
		if typeof(path_value) != TYPE_DICTIONARY:
			continue
		var path: Dictionary = path_value
		var points: Array = path.get("points", [])
		if points.size() < 2:
			continue
		var screen := PackedVector2Array()
		for point_value in points:
			screen.append(_world_to_map(Vector2(float(point_value[0]), float(point_value[1])), projection))
		var width := 2.6 if large else 1.2
		if str(path.get("kind", "")) == "main":
			width += 0.8
		canvas.draw_polyline(screen, Color(0.54, 0.45, 0.31, 0.45), width)
	# 桥
	for bridge_value in shell.get("bridges", []):
		if typeof(bridge_value) != TYPE_DICTIONARY:
			continue
		var bridge: Dictionary = bridge_value
		var points: Array = bridge.get("points", [])
		if points.size() < 2:
			continue
		var screen := PackedVector2Array()
		for point_value in points:
			screen.append(_world_to_map(Vector2(float(point_value[0]), float(point_value[2])), projection))
		var color := Color(0.42, 0.31, 0.19, 0.95)
		if str(bridge.get("kind", "")).begins_with("stone"):
			color = Color(0.48, 0.45, 0.39, 0.95)
		canvas.draw_polyline(screen, color, 4.0 if large else 2.0)
		if large:
			for point in [screen[0], screen[screen.size() - 1]]:
				canvas.draw_circle(point, 3.0, color)
	# 传送门：紫色菱形 + 虚线
	for portal_value in shell.get("portals", []):
		if typeof(portal_value) != TYPE_DICTIONARY:
			continue
		var portal: Dictionary = portal_value
		var from_value: Array = portal.get("from", [0, 0, 0])
		var to_value: Array = portal.get("to", [0, 0, 0])
		var from_screen := _world_to_map(Vector2(float(from_value[0]), float(from_value[2])), projection)
		var to_screen := _world_to_map(Vector2(float(to_value[0]), float(to_value[2])), projection)
		if large:
			_draw_dashed_line(canvas, from_screen, to_screen, Color(0.55, 0.44, 0.82, 0.55), 5.0)
		_draw_diamond(canvas, from_screen, 5.0 if large else 3.0, Color(0.54, 0.44, 0.82, 1.0))
	# NPC
	for anchor_value in (shell.get("npcAnchors", []) if large else []):
		if typeof(anchor_value) != TYPE_DICTIONARY:
			continue
		var anchor: Dictionary = anchor_value
		var p: Array = anchor.get("position", [0, 0, 0])
		var screen := _world_to_map(Vector2(float(p[0]), float(p[2])), projection)
		canvas.draw_circle(screen, 3.0 if large else 1.8, Color(0.82, 0.62, 0.24, 0.95))
		canvas.draw_circle(screen, 1.2 if large else 0.7, Color(0.98, 0.93, 0.82, 1.0))
	# 非编号探索点（小星点；发现后变金色）
	for point_value in (shell.get("explorationPoints", []) if large else []):
		if typeof(point_value) != TYPE_DICTIONARY:
			continue
		var point: Dictionary = point_value
		var p: Array = point.get("position", [0, 0, 0])
		var screen := _world_to_map(Vector2(float(p[0]), float(p[2])), projection)
		var discovered := GameState.has_flag(str(point.get("flag", "")))
		var color := Color(0.98, 0.82, 0.38, 0.95) if discovered else Color(0.36, 0.72, 0.68, 0.95)
		canvas.draw_circle(screen, 4.2 if large else 2.4, Color(0.98, 0.95, 0.88, 0.95))
		canvas.draw_circle(screen, 3.0 if large else 1.6, color)
		canvas.draw_circle(screen, 1.0 if large else 0.6, Color(0.99, 0.97, 0.90, 1.0))
	# Render the island captions over paths, leaving room around each pin.
	for island in shell.islands:
		if island.kind == "underground":
			continue
		var label_pos := _island_label(island) + _label_offset(island.kind)
		var center := _world_to_map(label_pos, projection)
		var font_size := 16 if large else 9
		if large:
			_draw_text(canvas, center + Vector2(0, -4), str(island.get("name", "")), font_size, Palette.ink(), true)
	# 设施
	var quest_facility := _quest_facility_id()
	for facility_value in shell.get("facilities", []):
		if typeof(facility_value) != TYPE_DICTIONARY:
			continue
		var facility: Dictionary = facility_value
		if _filter != "all" and str(facility.get("categoryId", "")) != _filter:
			if large:
				continue
		var p: Array = facility.get("mapPosition", [0, 0])
		var screen := _world_to_map(Vector2(float(p[0]), float(p[1])), projection)
		var color := _category_color(str(facility.get("categoryId", "")))
		var unlocked := _is_unlocked(facility)
		var radius := 11.0 if large else 1.8
		if not unlocked:
			color = Color(0.48, 0.47, 0.44, 0.55)
		canvas.draw_circle(screen, radius + 1.2, Color(0.98, 0.95, 0.88, 0.9))
		canvas.draw_circle(screen, radius, color)
		if not unlocked:
			var lock := screen + Vector2(9.,-8.)
			canvas.draw_circle(lock,6.7,Color("#f9edd1"))
			canvas.draw_arc(lock-Vector2(0,1.),2.5,PI,TAU,12,Palette.teal_dark(),1.5,true)
			canvas.draw_rect(Rect2(lock + Vector2(-3.5,-1.),Vector2(7.,5.)),Palette.teal_dark(),true)
		if large or _zoom > 1.25:
			var number := "%02d" % int(facility.get("index", 0))
			_draw_text(canvas, screen + Vector2(0, 4), number, 13 if large else 7, Palette.ivory_light(), true)
		if str(facility.get("facilityId", "")) == quest_facility:
			var pulse := 1.0 + sin(_pulse * 4.0) * 0.18
			canvas.draw_arc(screen, (radius + 6.0) * pulse, 0.0, TAU, 28, Palette.gold_light(), 2.4, true)
		if str(facility.get("facilityId", "")) == _tracked_facility_id:
			canvas.draw_arc(screen, radius + 4.0, 0.0, TAU, 24, Palette.teal_light(), 2.2, true)
		if str(facility.get("facilityId", "")) == _selected_facility_id:
			canvas.draw_arc(screen, radius + 6.0, 0.0, TAU, 24, Color(0.98, 0.98, 0.94, 1.0), 2.0, true)
	# 玩家
	if player != null and is_instance_valid(player):
		var pp := Vector2(player.global_position.x, player.global_position.z)
		var screen := _world_to_map(pp, projection)
		var facing := Vector2(0, -1)
		if player.has_method("get_facing"):
			var f: Variant = player.call("get_facing")
			if f is Vector3:
				facing = Vector2(f.x, f.z)
		if facing.length() < 0.01:
			facing = Vector2(0, -1)
		facing = facing.normalized()
		var right := Vector2(-facing.y, facing.x)
		var points := PackedVector2Array([
			screen + facing * 8.0,
			screen - facing * 5.0 + right * 5.0,
			screen - facing * 2.0,
			screen - facing * 5.0 - right * 5.0,
		])
		canvas.draw_colored_polygon(points, Palette.teal_dark())
		canvas.draw_polyline(points + PackedVector2Array([points[0]]), Palette.ivory_light(), 1.4)
	# 罗盘 / 图例
	var compass := Vector2(size.x - 26, 24)
	canvas.draw_line(compass + Vector2(0, 10), compass + Vector2(0, -10), Palette.teal_dark(), 2.0)
	canvas.draw_colored_polygon(PackedVector2Array([compass + Vector2(0, -14), compass + Vector2(-4, -8), compass + Vector2(4, -8)]), Palette.teal_dark())
	_draw_text(canvas, compass + Vector2(0, 22), "N", 11, Palette.teal_dark(), true)
	if large:
		if not _pinned.is_empty():
			var spot: Vector3 = _pinned.point
			var point := _world_to_map(Vector2(spot.x,spot.z),projection)
			_draw_diamond(canvas,point,10.,Color("#d78118"))
			_draw_text(canvas,point-Vector2(0,15),_pinned.name,16,Palette.teal_dark(),true)

func _label_offset(kind: String) -> Vector2:
	return {"hub":Vector2(-31,-51), "snow":Vector2(5,-23), "volcano":Vector2(-20,-22),
		"science":Vector2(-6,-51), "workshop":Vector2(68,8),"nature":Vector2(-1,6),
		"history":Vector2(-4,16),"knowledge":Vector2(-49,-15),"airship":Vector2(-57,0),
		"crystal":Vector2(2,-22),"rest":Vector2(-10,27)}.get(kind,Vector2.ZERO)

func _projection(canvas_size: Vector2, large: bool) -> Dictionary:
	var bounds := _map_bounds()
	var pad := 22.0 if large else 10.0
	var zoom := _zoom if large else 1.0
	var pan := _pan if large else Vector2.ZERO
	var world_size := Vector2(bounds.x[1] - bounds.x[0], bounds.z[1] - bounds.z[0])
	var available := canvas_size - Vector2(pad * 2.0, pad * 2.0)
	var scale := minf(available.x / maxf(world_size.x, 1.0), available.y / maxf(world_size.y, 1.0)) * zoom
	var offset := Vector2(pad + (available.x - world_size.x * scale) * 0.5, pad + (available.y - world_size.y * scale) * 0.5) + pan
	return {"scale": scale, "offset": offset, "bounds": bounds}

func _world_to_map(point: Vector2, projection: Dictionary) -> Vector2:
	var bounds: Dictionary = projection["bounds"]
	var scale := float(projection["scale"])
	var offset: Vector2 = projection["offset"]
	return offset + Vector2(point.x - float(bounds.x[0]), point.y - float(bounds.z[0])) * scale

func _map_to_world(point: Vector2, projection: Dictionary) -> Vector2:
	var bounds: Dictionary = projection["bounds"]
	var scale := maxf(float(projection["scale"]), 0.001)
	var offset: Vector2 = projection["offset"]
	return Vector2(float(bounds.x[0]), float(bounds.z[0])) + (point - offset) / scale

func _on_map_input(event: InputEvent, large: bool) -> void:
	if not large:
		if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
			open_map("explore")
			get_viewport().set_input_as_handled()
		return
	if event is InputEventMouseButton:
		if event.button_index == MOUSE_BUTTON_WHEEL_UP and event.pressed:
			_zoom = clampf(_zoom * 1.12, 0.8, 2.4)
			get_viewport().set_input_as_handled()
		elif event.button_index == MOUSE_BUTTON_WHEEL_DOWN and event.pressed:
			_zoom = clampf(_zoom / 1.12, 0.8, 2.4)
			get_viewport().set_input_as_handled()
		elif event.button_index == MOUSE_BUTTON_LEFT:
			if event.pressed:
				_dragging = true
				_drag_moved = 0.0
			else:
				if _dragging and _drag_moved < 6.0:
					_pick_facility(event.position)
				_dragging = false
			get_viewport().set_input_as_handled()
	elif event is InputEventMouseMotion and _dragging:
		_pan += event.relative
		_drag_moved += event.relative.length()
		get_viewport().set_input_as_handled()
	if _map_canvas != null:
		_map_canvas.queue_redraw()

func _pick_facility(mouse: Vector2) -> void:
	var projection := _projection(_map_canvas.size, true)
	var best := ""
	var best_distance := 18.0
	for facility_value in shell.get("facilities", []):
		if typeof(facility_value) != TYPE_DICTIONARY:
			continue
		var facility: Dictionary = facility_value
		var p: Array = facility.get("mapPosition", [0, 0])
		var screen := _world_to_map(Vector2(float(p[0]), float(p[1])), projection)
		var distance := screen.distance_to(mouse)
		if distance < best_distance:
			best_distance = distance
			best = str(facility.get("facilityId", ""))
	if best != "":
		_select_facility(best)
	else:
		var world := _map_to_world(mouse, projection)
		for island_value in shell.get("islands", []):
			if typeof(island_value) != TYPE_DICTIONARY:
				continue
			var island: Dictionary = island_value
			var polygon := _packed_polygon(island.get("polygon", []))
			if polygon.size() >= 3 and Geometry2D.is_point_in_polygon(world, polygon):
				var facilities: Array = shell.get("facilities", []).filter(func(f): return str(f.get("islandId", "")) == str(island.get("islandId", "")))
				if not facilities.is_empty():
					_select_facility(str(facilities[0].get("facilityId", "")))
				break

# ——————————————————————————————————————————————
# 任务目标 / 查询
# ——————————————————————————————————————————————

func _quest_facility_id() -> String:
	var director := get_tree().get_first_node_in_group("teaching_director")
	if director != null and director.has_method("is_teaching") and bool(director.call("is_teaching")) and not director.runtime().completed_flag:
		var lesson: Variant = director.call("active_lesson")
		if lesson != null:
			var runtime: Variant = director.call("runtime")
			if runtime != null and str(runtime.call("current_kind")) == "application" and not runtime.application_done:
				var station: Dictionary = lesson.get("station")
				var interactable_id := str(station.get("interactableId", ""))
				for facility_value in shell.get("facilities", []):
					if typeof(facility_value) == TYPE_DICTIONARY and str(facility_value.get("interaction", {}).get("interactableId", "")) == interactable_id:
						return str(facility_value.get("facilityId", ""))
			var npc_id := str(lesson.get("npc_id"))
			for anchor_value in shell.get("npcAnchors", []):
				if typeof(anchor_value) == TYPE_DICTIONARY and str(anchor_value.get("anchorId", "")) == npc_id:
					return str(anchor_value.get("linkedFacilityId", ""))
	var pending := _next_invitation()
	if not pending.is_empty():
		return str(pending.linkedFacilityId)
	var targets: Dictionary = shell.get("questTargets", {})
	var quest := WorldAdapter.get_quest(WORLD_QUEST)
	for objective_value in quest.get("objectives", []):
		if typeof(objective_value) != TYPE_DICTIONARY:
			continue
		var objective: Dictionary = objective_value
		var oid := str(objective.get("objectiveId", ""))
		if oid == "" or GameState.get_objective(WORLD_QUEST, oid):
			continue
		var target: Dictionary = targets.get(oid, {})
		if not target.is_empty():
			return str(target.get("facilityId", ""))
	return ""

func _facility(facility_id: String) -> Dictionary:
	for facility_value in shell.get("facilities", []):
		if typeof(facility_value) == TYPE_DICTIONARY and str(facility_value.get("facilityId", "")) == facility_id:
			return facility_value
	return {}

func _island(island_id: String) -> Dictionary:
	for island_value in shell.get("islands", []):
		if typeof(island_value) == TYPE_DICTIONARY and str(island_value.get("islandId", "")) == island_id:
			return island_value
	return {}

func _category(category_id: String) -> Dictionary:
	for category_value in shell.get("categories", []):
		if typeof(category_value) == TYPE_DICTIONARY and str(category_value.get("categoryId", "")) == category_id:
			return category_value
	return {}

func _category_color(category_id: String) -> Color:
	var colors: Dictionary = shell.get("map", {}).get("categoryColors", {})
	return _color(str(colors.get(category_id, "#C67F2D")), Palette.gold())

func _is_unlocked(facility: Dictionary) -> bool:
	var unlock: Dictionary = facility.get("unlock", {})
	if unlock.is_empty() or str(unlock.get("state", "unlocked")) == "unlocked":
		return true
	var flag := str(unlock.get("flag", ""))
	if flag != "" and not GameState.has_flag(flag):
		return false
	var quest := str(unlock.get("quest", ""))
	if quest != "" and not QuestRuntime.new().is_completed(quest):
		return false
	return flag != "" or quest != ""

func _map_bounds() -> Dictionary:
	var bounds: Dictionary = shell.get("map", {}).get("bounds", {"x": [-88, 94], "z": [-76, 82]})
	return bounds

func _island_label(island: Dictionary) -> Vector2:
	var labels: Array = island.get("labels", [])
	if not labels.is_empty() and typeof(labels[0]) == TYPE_DICTIONARY:
		var p: Array = labels[0].get("position", [0, 0])
		return Vector2(float(p[0]), float(p[1]))
	var c: Array = island.get("center", [0, 0, 0])
	return Vector2(float(c[0]), float(c[2]))

func _player_island() -> String:
	if player == null: return ""
	var p := player.global_position
	var near := ""
	var score := INF
	for id in _land:
		var district: Dictionary = _land[id]
		var dy := absf(p.y-float(district.topY))
		if dy < score and Geometry2D.is_point_in_polygon(Vector2(p.x,p.z), district.outline):
			near = id
			score = dy
	if near != "": _last_island = near
	return _last_island

# ——————————————————————————————————————————————
# 设施面板入口
# ———————————————————————————————————————————————

func open_quests() -> void:
	var director := get_tree().get_first_node_in_group("teaching_director")
	if director and director.is_teaching() and not director.runtime().completed_flag:
		var lesson: LessonSpec = director.active_lesson()
		var stage: LessonRuntime = director.runtime()
		var visit_site := stage.current_kind() == "application" and not stage.application_done
		var encounter: Dictionary = lesson.data.get("encounter",{})
		var action := "回访导师" if stage.application_done else "继续交谈"
		var target := visit_mentor.bind(lesson.npc_id)
		var task := "回去分享你的发现，听听导师怎么说。" if stage.application_done else "找到导师，按 E 继续交谈。"
		if visit_site:
			action = "去现场"
			target = visit_practice.bind(_quest_facility_id())
			task = str(encounter.get("mission", "到现场按 E 完成任务。"))
		open_info(lesson.title, str(encounter.get("location",lesson.station_name())),[task],[
			{"label":action,"callback":target},{"label":"找伙伴","callback":open_lessons},
			{"label":"学苑探索","callback":_open_orientation}])
		_page = "quests"
		return
	if not _next_invitation().is_empty():
		open_lessons()
		_page = "quests"
		return
	_open_orientation()

func _open_orientation() -> void:
	var q := WorldAdapter.get_quest(WORLD_QUEST)
	var lines: Array = []
	for obj in q.objectives:
		var f := _facility(shell.questTargets[obj.objectiveId].facilityId)
		var done := GameState.get_objective(WORLD_QUEST,obj.objectiveId)
		var label := "露天剧场" if f.index == 3 else str(f.shortName)
		lines.append(("◆    " if done else "◇    ") + "%02d   %s   ·   %s" % [int(f.index),label,_island(f.islandId).name])
	lines.append("集齐六处到访记录即可领取探索者徽章，解锁飞艇。")
	open_info("初识河湾学苑","在以下六处按 E 交互，顺序由你决定。",lines,[
		{"label":"查看群岛地图","callback":open_map},{"label":"找岛上的伙伴","callback":open_lessons},
		{"label":"萤灯配方","callback":open_crafting},{"label":"发明家挑战","callback":open_lab_index}])
	_page = "quests"

const ITEMS := {"observer-badge":"河湾观察员徽章","inventor-badge":"小小发明家徽章","explorer-badge":"探索者徽章","ore-fragment":"矿石碎片","sample-vial":"采样瓶","gear-scrap":"旧齿轮","lantern-oil":"灯油","old-map":"旧航图","resource-gathering":"森林样本","mine":"火山岩","energy-crystal":"能量晶体","travel-notes":"旅行笔记","brass-compass":"黄铜罗盘","river-medal":"群岛纪念章","firefly":"机械萤灯"}

static func item_name(id: String) -> String:
	return ITEMS.get(id.trim_prefix("item.shell."),id if not id.contains(".") else "旅行纪念品")

func _souvenir_cost() -> int:
	return (1 if GameState.has_item("item.shell.travel-notes") else 0)+(3 if GameState.has_item("item.shell.brass-compass") else 0)+(6 if GameState.has_item("item.shell.river-medal") else 0)

func open_shop() -> void:
	var actions := []
	var lines := []
	for item in [["travel-notes",1],["brass-compass",3],["river-medal",6]]:
		var id := "item.shell."+str(item[0])
		var price := int(item[1])
		lines.append("%s    ·    %d 枚星币%s" % [item_name(id),price,"    已兑换" if GameState.has_item(id) else ""])
		if not GameState.has_item(id):
			actions.append({"label":"兑换"+item_name(id),"callback":_buy_item.bind(id,price)})
	var balance: int = journal._count - _souvenir_cost()
	open_info("河湾集市    /    星币  %d" % balance,"每收集一枚印记，获得一枚星币。纪念品可在菜单的物品栏查看。",lines,actions)

func _buy_item(id: String, cost: int) -> void:
	if GameState.has_item(id): return
	if journal._count - _souvenir_cost() < cost:
		open_info("星币不足","先去寻找金色印记吧。",[],[{"label":"查看手账","callback": open_book},{"label":"返回集市","callback": open_shop}])
		return
	GameState.add_item(id)
	SaveClient.request_save()
	open_shop()

func open_inventory() -> void:
	var lines: Array = []
	for item_id in GameState.inventory:
		lines.append("◆    "+item_name(item_id))
	if lines.is_empty(): lines.append("还没有藏品。去采集自然样本，或在河湾集市兑换纪念品。")
	open_info("随身物品","星币   %d     ·     已收集  %d 件" % [journal._count - _souvenir_cost(),GameState.inventory.size()],lines,[{"label":"机械萤灯","callback":open_crafting}])

const FIREFLY := "item.shell.firefly"
const RECIPE := [19,31,33]
var _scope: Camera3D
var _scope_toolbar: HBoxContainer
var _scope_angle := 0.

func _panorama() -> void:
	if is_instance_valid(_scope): return
	_set_player_input(false)
	_page = "lookout"
	_scope = Camera3D.new()
	_scope.name = "LookoutCamera"
	player.get_parent().add_child(_scope)
	_scope.far = 410.
	_scope.fov = 58.
	_scope.global_position = WorldAdapter.vec3(_site(26).position)+Vector3(-.2,15.7,1.0)
	_scope_angle = 2.22
	_scope.rotation = Vector3(-.25,_scope_angle,0.)
	_scope.make_current()
	_scope_toolbar = HBoxContainer.new()
	_root.add_child(_scope_toolbar)
	_scope_toolbar.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	_scope_toolbar.position = Vector2(_root.size.x*.5-244.,_root.size.y-104.)
	_scope_toolbar.add_theme_constant_override("separation",12)
	for step in [-1,0,1]:
		var b := Button.new()
		b.custom_minimum_size = Vector2(154,53)
		b.text = ["向左看","离开瞭望塔","向右看"][step+1]
		b.add_theme_stylebox_override("normal",BUTTON_SHAPE.capsule(_style(Color("#14363c"),Color("#dcad67"))))
		b.pressed.connect(close_map if step==0 else _turn_scope.bind(step))
		_scope_toolbar.add_child(b)

func _turn_scope(step: int) -> void:
	_scope_angle -= step*PI/4.

func _exit_panorama() -> void:
	if not is_instance_valid(_scope): return
	_scope.clear_current()
	_scope.queue_free()
	_scope = null
	_scope_toolbar.queue_free()
	_scope_toolbar = null
	_mini_canvas.camera.make_current()

func _site(index: int) -> Dictionary:
	for f in shell.facilities:
		if f.index == index: return f
	return {}

func _ingredient(index: int) -> String:
	return "item.shell."+str(_site(index).facilityId).get_slice(".",2)

func _missing_part() -> int:
	for part in RECIPE:
		if not GameState.has_item(_ingredient(part)): return part
	return 0

func open_crafting() -> void:
	if GameState.has_item(FIREFLY):
		var resting := GameState.has_flag("world.shell.firefly-resting")
		open_info("机械萤灯","小小的萤灯记住了你的脚步。",["状态    ·    "+("收在背包中" if resting else "正在跟随你探索群岛")],
			[{"label":"放出萤灯" if resting else "收回萤灯","callback":_toggle_firefly}])
		return
	var lines := []
	for part in RECIPE:
		var id := _ingredient(part)
		var f := _site(part)
		lines.append(("◆   " if GameState.has_item(id) else "◇   ")+item_name(id)+"     ·     %02d   %s" % [int(f.index),f.shortName])
	var action: Dictionary
	var index := _missing_part()
	if index == 33 and not _is_unlocked(_site(index)):
		lines.append("先从 34 号洞口进入地下，找到通往隐晶岛的传送门。")
		index = 34
	if not index and _at_bench():
		action = {"label":"组装萤灯","callback":_assemble}
	else:
		if not index: index = 30
		var f := _site(index)
		action = {"label":"前往 %02d 号" % index,"callback":_travel_to_facility.bind(f.facilityId)}
	open_info("萤灯工坊","在三个采集点按 E 收集样本，回到 30 号工坊，制作一只会跟随你的机械萤灯。",lines,
		[action,{"label":"查看地图","callback":open_map}])

func _at_bench() -> bool:
	return player.global_position.distance_to(entrance(_site(30))) < 3.1 or player.global_position.distance_to(WorldAdapter.vec3(_site(30).position))<5.3

func _assemble() -> void:
	if GameState.has_item(FIREFLY) or _missing_part()!=0 or not _at_bench():
		open_crafting()
		return
	GameState.add_item(FIREFLY)
	SaveClient.request_save()
	close_map()
	GameState.toast_requested.emit("机械萤灯已点亮    ·    可在物品栏收回")

func _toggle_firefly() -> void:
	if not GameState.has_item(FIREFLY): return
	var key := "world.shell.firefly-resting"
	GameState.set_flag(key,not GameState.has_flag(key))
	SaveClient.request_save()
	close_map()

func open_achievements() -> void:
	var lore := 0
	for point in shell.explorationPoints:
		if GameState.has_flag(point.flag): lore += 1
	var lines := ["群岛印记    %d / 12" % journal._count, "探索见闻    %d / %d" % [lore,shell.explorationPoints.size()],"发现与任务记录    %d 条" % GameState.evidence.size()]
	lines.append("发明家挑战    %d / 3" % FIELD_LAB.count_complete())
	lines.append("观察记录    %d / %d    ·    全部答对可获得河湾观察员徽章" % [CARDS.count_complete(),CARDS.PAGES.size()])
	for rank in ["溪岸旅人","群岛领航员","河湾探险家"]:
		if GameState.has_item(rank): lines.append("◆   "+rank)
	var actions := [{"label":"打开手账","callback":open_book},{"label":"发明家挑战","callback":open_lab_index}]
	var remaining := CARDS.next_stop(0)
	if remaining:
		actions.append({"label":"继续观察","callback":_travel_to_facility.bind(_site(remaining).facilityId)})
	open_info("成就与收藏","收集 3、6、12 枚印记可获得称号。",lines,actions)

func open_abilities() -> void:
	var lines: Array = []
	var director := get_tree().get_first_node_in_group("teaching_director")
	if director:
		for lesson in director.lessons():
			var progress := GameState.get_lesson_progress(lesson.lesson_id)
			lines.append("%s   ·   %s" % [str(lesson.title),"已完成" if progress.get("completed",false) else ("待探索" if progress.is_empty() else "正在学习")])
	open_info("知识之树","听过线索、到现场试过，记得回来聊聊你的发现。",lines,[{"label":"找人问问","callback":open_lessons}])

# ——————————————————————————————————————————————
# 绘制工具
# ——————————————————————————————————————————————

func _draw_filled_polygon(canvas: Control, polygon: PackedVector2Array, color: Color) -> void:
	var indices := Geometry2D.triangulate_polygon(polygon)
	if indices.is_empty():
		return
	var index := 0
	while index + 2 < indices.size():
		var tri := PackedVector2Array([polygon[indices[index]], polygon[indices[index + 1]], polygon[indices[index + 2]]])
		canvas.draw_colored_polygon(tri, color)
		index += 3

func _draw_dashed_polygon(canvas: Control, polygon: PackedVector2Array, color: Color, dash: float) -> void:
	for index in polygon.size():
		_draw_dashed_line(canvas, polygon[index], polygon[(index + 1) % polygon.size()], color, dash)

func _draw_dashed_line(canvas: Control, a: Vector2, b: Vector2, color: Color, dash: float) -> void:
	var length := a.distance_to(b)
	if length < 1.0:
		return
	var direction := (b - a) / length
	var covered := 0.0
	while covered < length:
		var start := a + direction * covered
		var end := a + direction * minf(covered + dash * 0.55, length)
		canvas.draw_line(start, end, color, 1.6, true)
		covered += dash

func _draw_diamond(canvas: Control, center: Vector2, radius: float, color: Color) -> void:
	var points := PackedVector2Array([center + Vector2(0, -radius), center + Vector2(radius, 0), center + Vector2(0, radius), center + Vector2(-radius, 0)])
	canvas.draw_colored_polygon(points, color)
	canvas.draw_polyline(points + PackedVector2Array([points[0]]), Palette.ivory_light(), 1.0)

func _draw_text(canvas: Control, position: Vector2, text: String, font_size: int, color: Color, centered: bool) -> void:
	if text == "" or _font == null:
		return
	var draw_pos := position
	if centered:
		var text_size := _font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size)
		draw_pos.x -= text_size.x * 0.5
	canvas.draw_string_outline(_font, draw_pos + Vector2(1, 1), text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size, 2, Color(0.05, 0.07, 0.06, 0.28) if color.v>.8 else Color(1.,.98,.92,.93))
	canvas.draw_string(_font, draw_pos, text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size, color)

func _packed_polygon(value: Variant) -> PackedVector2Array:
	var result := PackedVector2Array()
	if typeof(value) != TYPE_ARRAY:
		return result
	for point_value in value:
		if typeof(point_value) == TYPE_ARRAY and (point_value as Array).size() >= 2:
			result.append(Vector2(float(point_value[0]), float(point_value[1])))
	return result

func _color(value: Variant, fallback: Color) -> Color:
	var text := str(value)
	if text.begins_with("#"):
		return Color(text)
	return fallback

func _style(bg: Color, border: Color, alpha: float = 1.0) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = Color(bg.r, bg.g, bg.b, bg.a * alpha)
	style.border_color = border
	style.set_border_width_all(1)
	style.set_corner_radius_all(10)
	style.content_margin_left = 4
	style.content_margin_right = 4
	style.content_margin_top = 4
	style.content_margin_bottom = 4
	return style

# 内嵌地图控件：只负责绘制与输入转发。
class MapCanvas extends Control:
	var overlay: Node
	var large := false

	func _ready() -> void:
		mouse_filter = Control.MOUSE_FILTER_STOP
		resized.connect(queue_redraw)

	func _draw() -> void:
		if overlay != null and overlay.has_method("_draw_map"):
			overlay.call("_draw_map", self, large)

	func _gui_input(event: InputEvent) -> void:
		if overlay != null and overlay.has_method("_on_map_input"):
			overlay.call("_on_map_input", event, large)

# Movement destinations and routes are calculated from the live world bundle.
func _build_routes() -> void:
	for district in shell.islands:
		_land[district.islandId] = {"outline":_packed_polygon(district.polygon),"topY":district.topY}
		_graph[district.islandId] = []
	for b in shell.bridges:
		var pts := PackedVector3Array()
		for point in b.points:
			pts.append(WorldAdapter.vec3(point))
		_graph[b.islandA].append({"dest":b.islandB,"point":pts[0],"via":pts,"name":b.label})
		pts = pts.duplicate()
		pts.reverse()
		_graph[b.islandB].append({"dest":b.islandA,"point":pts[0],"via":pts,"name":b.label})
	for t in shell.portals:
		_graph[t.islandFrom].append({"dest":t.islandTo,"point":WorldAdapter.vec3(t.from),"name":t.name})

func first_crossing(origin: String, end: String) -> Dictionary:
	if origin == end or not _graph.has(origin):
		return {}
	var queue := [origin]
	var first := {origin:{}}
	while not queue.is_empty():
		var id: String = queue.pop_front()
		for edge in _graph[id]:
			if first.has(edge.dest):
				continue
			first[edge.dest] = edge if origin == id else first[id]
			if edge.dest == end:
				var result: Dictionary = first[end].duplicate()
				if result.has("via"):
					result.point = _bridge_waypoint(result.via)
				return result
			queue.append(edge.dest)
	return {}

# Walk each switchback in order. At a corner, advance as soon as the
# player is within a few steps, so the compass never points back down the stairs.
func _bridge_waypoint(points: PackedVector3Array) -> Vector3:
	var nearest := 6.
	var index := 0
	for i in range(1,points.size()):
		var p := Geometry3D.get_closest_point_to_segment(player.global_position,points[i-1],points[i])
		var d := player.global_position.distance_to(p)
		if d <= nearest:
			nearest = d
			index = i
	if index+1 < points.size() and player.global_position.distance_to(points[index]) < 3.3:
		index += 1
	return points[index]

func entrance(f: Dictionary) -> Vector3:
	var pos := WorldAdapter.vec3(f.position)
	if f.visual.kind == "world-gate":
		return pos+Vector3(-1.82,0,2.51)
	if f.visual.kind == "lab":
		return pos+Vector3(-3.19,0,2.87)
	if f.visual.kind == "workshop":
		return pos+Vector3(-2.8,0,-3.46)
	return Vector3(f.approach[0],pos.y,f.approach[1])

func _arrive(at: Vector3, aim: Vector3, title: String, kind := "") -> void:
	var query := PhysicsRayQueryParameters3D.create(at+Vector3.UP*1.75,at-Vector3.UP*2.4,1,[player.get_rid()])
	var floor_hit := player.get_world_3d().direct_space_state.intersect_ray(query)
	if not floor_hit.is_empty():
		at.y = floor_hit.position.y
	close_map()
	player.call("teleport",at)
	var camera := get_viewport().get_camera_3d()
	camera.call("face",aim,kind)
	GameState.current_scene_id = _player_island()
	SaveClient.request_save()
	GameState.toast_requested.emit("已抵达   "+title)

func open_book() -> void:
	if is_modal_open(): close_map()
	journal.open_journal()

func pin(point: Vector3, title: String, island: String) -> void:
	_pinned = {"point":point,"name":title,"island":island,"hint":"寻找金色印记"}
	_tracked_facility_id = ""
	GameState.toast_requested.emit("正在追踪   "+title)

func clear_target() -> void:
	_pinned = {}
	_tracked_facility_id = ""
	journal.selected = -1

func _next_invitation() -> Dictionary:
	var studio: Dictionary = WorldAdapter.spec.extensions.get("teaching",{}).get("studio",{})
	for stop in studio.get("itinerary",[]):
		if not stop.has("npcId") or GameState.get_lesson_progress(str(stop.lessonId)).get("completed",false): continue
		for a in shell.npcAnchors:
			if a.anchorId == stop.npcId: return a
	return {}

func guidance() -> Dictionary:
	if not _pinned.is_empty():
		return _pinned
	var director := get_tree().get_first_node_in_group("teaching_director")
	var has_class: bool = director != null and director.is_teaching() and not director.runtime().completed_flag
	if _tracked_facility_id == "" and has_class:
		var lesson: LessonSpec = director.active_lesson()
		var experiment: bool = director.runtime().current_kind() == "application" and not director.runtime().application_done
		if not experiment:
			for anchor in shell.npcAnchors:
				if anchor.anchorId == lesson.npc_id:
					return {"point":WorldAdapter.vec3(anchor.position),"name":anchor.name,"island":anchor.islandId,"hint":"带发现回来" if director.runtime().application_done else "继续交谈"}
	if _tracked_facility_id == "" and not has_class:
		var next := _next_invitation()
		if not next.is_empty():
			return {"point":WorldAdapter.vec3(next.position),"name":next.name,"island":next.islandId,"hint":"可选线索 · T 找人"}
	var fid := _tracked_facility_id if _tracked_facility_id != "" else _quest_facility_id()
	var f := _facility(fid)
	if f.is_empty(): return {}
	var dest := entrance(f)
	if _tracked_facility_id != "" and player.global_position.distance_to(dest)<2.8:
		_tracked_facility_id = ""
	var hint := "追踪目的地"
	if _tracked_facility_id == "":
		var count := 0
		for oid in shell.questTargets:
			if GameState.get_objective(WORLD_QUEST,oid): count += 1
		hint = "现场探索" if has_class else "初识学苑   %d / %d" % [count,shell.questTargets.size()]
	var name_value: String = f.shortName
	if f.visual.kind=="world-gate": name_value = "前往世界之门"
	if f.visual.kind=="amphitheater": name_value = "前往露天剧场"
	return {"point":dest,"name":name_value,"hint":hint,"island":f.islandId}

func welcome_explorer() -> bool:
	var studio: Dictionary = WorldAdapter.spec.extensions.get("teaching",{}).get("studio",{})
	var visits: Array = studio.get("itinerary",[])
	if OS.has_feature("web") and not visits.is_empty() and visits[0].has("npcId"):
		var fresh: Variant = JavaScriptBridge.eval("new URLSearchParams(window.location.search).get('meet')",true)
		if str(fresh)=="1":
			# 首帧前会恢复出生点，显式选择「去见导师」要等玩家落地后再带路。
			await get_tree().process_frame
			await get_tree().physics_frame
			var arrived := visit_mentor(str(visits[0].npcId))
			JavaScriptBridge.eval("""(()=>{const u=new URL(window.location.href);u.searchParams.delete('meet');window.history.replaceState(null,'',u.href)})()""",true)
			return arrived
	if visits.is_empty():
		GameState.toast_requested.emit("按 T 找到阿禾，告诉他你想学什么。也可以直接出发探索。")
	elif GameState.get_lesson_progress(str(visits[0].lessonId)).is_empty():
		GameState.toast_requested.emit("按 T 找%s交谈，或者自己四处逛逛。" % str(visits[0].teacher))
	return false

func visit_mentor(id: String) -> bool:
	for a in shell.npcAnchors:
		if a.anchorId==id:
			var site := _facility(str(a.linkedFacilityId))
			if not site.is_empty() and _is_unlocked(site):
				_visit_teacher(a)
				return true
			break
	return false

func visit_practice(id: String) -> void:
	clear_target()
	_travel_to_facility(id)

func observation_status(id: String) -> String:
	var site := _facility(id)
	if site.is_empty() or not _is_unlocked(site): return ""
	var index := int(site.index)
	if FIELD_LAB.TASKS.has(index):
		return "seen" if GameState.has_flag(FIELD_LAB.flag(index)) else "open"
	if CARDS.PAGES.has(index):
		return "seen" if GameState.has_flag(CARDS.flag(index)) else "open"
	return ""

func open_lessons() -> void:
	var director := get_tree().get_first_node_in_group("teaching_director")
	open_info("岛上的伙伴","想从哪里开始都可以。到达后按 E 交谈，离开后线索会保留。",[],[])
	_page = "courses"
	var gate := Button.new()
	gate.text = "世界之门   ·   找阿禾聊聊想学的课题"
	gate.custom_minimum_size.y = 46
	gate.pressed.connect(visit_mentor.bind("npc.anchor.central.guide"))
	_info_body.add_child(gate)
	var total := 0
	if director:
		for lesson in director.lessons():
			for anchor in shell.npcAnchors:
				if anchor.anchorId != lesson.npc_id: continue
				var label := Label.new()
				var contact: Dictionary = lesson.data.get("encounter",{})
				label.text = str(lesson.title) + ("    ·    "+str(contact.mission) if contact.has("mission") else "")
				label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
				label.add_theme_font_size_override("font_size",22)
				_info_body.add_child(label)
				var progress := GameState.get_lesson_progress(lesson.lesson_id)
				var status := "已回访" if progress.get("completed",false) else ("待初见" if progress.is_empty() else ("带发现回来" if progress.get("applicationDone",false) else "已有线索"))
				var row := HBoxContainer.new()
				var location := Label.new()
				location.text = "%s   ·   %s   ·   %s" % [_island(anchor.islandId).name,anchor.name,status]
				location.size_flags_horizontal = Control.SIZE_EXPAND_FILL
				row.add_child(location)
				var btn := Button.new()
				btn.text = "去见面"
				if director.active_lesson()==lesson and director.runtime().current_kind()=="application" and not director.runtime().application_done:
					var site := Button.new()
					site.text = "去"+lesson.station_name()
					site.pressed.connect(visit_practice.bind(_quest_facility_id()))
					row.add_child(site)
				btn.custom_minimum_size = Vector2(130,43)
				btn.pressed.connect(_visit_teacher.bind(anchor))
				row.add_child(btn)
				_info_body.add_child(row)
				_info_body.add_child(HSeparator.new())
				total += 1

func _visit_teacher(anchor: Dictionary) -> void:
	clear_target()
	var npc := WorldAdapter.vec3(anchor.position)
	var offset := Vector3(-1.8,0,-.4) if anchor.anchorId=="npc.anchor.chemistry.mentor" else Vector3(1.5,0,1.54)
	if anchor.anchorId=="npc.anchor.physics.mentor": offset = Vector3(-1.9,0,1.0)
	_arrive(npc+offset,npc,str(anchor.name),"mentor")
	player.call("set_facing",-offset)

func menu() -> void:
	open_info("河湾学苑","点击画质切换   ·   "+QUALITY_NOTES[_quality],[
		"WASD 或方向键移动，Shift 奔跑，空格跳跃。拖动鼠标转向，滚轮缩放，Q / R 旋转，C 朝向目标。",
		"E 交互，T 找人，B 手账，M 地图，J 任务，H 隐藏界面，Esc 返回。触屏可用左侧摇杆移动，右侧滑动转向。",
		"走近金色印记可自动收集。在地图中选择可用地点，即可传送到设施入口。"
	],[{"label":"开启声音" if _muted else "静音","callback":_toggle_sound},
		{"label":"画质   "+QUALITY_NAMES[_quality],"callback":_toggle_detail},
		{"label":"返回出生点","callback":_home}])
	var more := HBoxContainer.new()
	more.add_theme_constant_override("separation",8)
	_info_body.add_child(more)
	for entry in [["物品",open_inventory],["成就",open_achievements],["发明家挑战",open_lab_index],["保存进度",_save_now],["取消追踪",_unpin]]:
		var btn := Button.new()
		btn.text = entry[0]
		btn.custom_minimum_size = Vector2(113,38)
		btn.pressed.connect(entry[1])
		more.add_child(btn)

func _unpin() -> void:
	clear_target()
	close_map()

func _home() -> void:
	clear_target()
	var point := WorldAdapter.vec3(_island("island.central").arrival)
	_arrive(point,point+Vector3(.585,0,-.811),"中央枢纽岛")
	var cam := get_viewport().get_camera_3d()
	cam.set("pitch",22.)
	cam.set("distance",14.)
	cam.call("snap_to_target")

func _save_now() -> void:
	SaveClient.request_save()
	close_map()
	GameState.toast_requested.emit("已提交保存请求")

# Device preferences stay independent of the learner's course and world saves.
func _restore_settings() -> void:
	if not FileAccess.file_exists(PREFERENCES): return
	var file := ConfigFile.new()
	if file.load(PREFERENCES) != OK: return
	if file.get_value("display","economy",false) == true:
		_quality = Quality.ECONOMY
	elif file.get_value("display","fine_shadows",false) == true and _supports_fine():
		_quality = Quality.FINE
	_muted = file.get_value("audio","muted",false) == true
	if _quality != Quality.STANDARD: _apply_detail()
	if _muted: _apply_sound()

func _save_settings() -> void:
	var file := ConfigFile.new()
	file.set_value("display","economy",_quality == Quality.ECONOMY)
	file.set_value("display","fine_shadows",_quality == Quality.FINE)
	file.set_value("audio","muted",_muted)
	if file.save(PREFERENCES) != OK:
		GameState.toast_requested.emit("偏好设置暂时只在本次游玩生效")

func _supports_fine() -> bool:
	if not OS.has_feature("web"): return true
	var limit: Variant = JavaScriptBridge.eval("""(() => {
		const gl = document.querySelector('canvas')?.getContext('webgl2');
		return gl ? Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)) : 0;
	})()""",true)
	return limit != null and int(limit) >= 4096

func _apply_detail() -> void:
	var economy := _quality == Quality.ECONOMY
	get_tree().call_group(&"river_meadows", &"set_detail", _quality)
	get_viewport().msaa_3d = Viewport.MSAA_DISABLED if economy else _standard_msaa
	var sun := get_parent().get_node_or_null("WorldShellBuilder/ShellSun") as DirectionalLight3D
	if sun: WorldShellBuilder.set_shadow_range(sun, economy)
	get_viewport().scaling_3d_scale = .78 if economy else 1.
	var size := 1024 if economy else (4096 if _quality == Quality.FINE else 2048)
	RenderingServer.directional_shadow_atlas_set_size(size, economy)
	print("[GardenQuality] ",QUALITY_NAMES[_quality]," shadow=",size," msaa=",get_viewport().msaa_3d," scale=",get_viewport().scaling_3d_scale)

func _exit_tree() -> void:
	if _quality != Quality.STANDARD:
		# Match the standard atlas depth when the player returns outdoors.
		RenderingServer.directional_shadow_atlas_set_size(2048, false)

func _apply_sound() -> void:
	AudioServer.set_bus_mute(0,_muted)
	if OS.has_feature("web"): JavaScriptBridge.eval("window.riverSound?.mute("+str(_muted)+")")

func _toggle_detail() -> void:
	match _quality:
		Quality.STANDARD: _quality = Quality.FINE if _supports_fine() else Quality.ECONOMY
		Quality.FINE: _quality = Quality.ECONOMY
		Quality.ECONOMY: _quality = Quality.STANDARD
	_apply_detail()
	_save_settings()
	menu()

func _toggle_sound() -> void:
	_muted = not _muted
	_apply_sound()
	_save_settings()
	menu()
