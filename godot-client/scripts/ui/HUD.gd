extends CanvasLayer
## HUD — 任务面板、等距小地图、交互提示、对话、教学活动与调试指标。
## 所有可见文案使用 WorldSpec 的标题/任务名；教学判定只在这里做表现，状态写入 QuestManager。

var root: Control
var theme: Theme
var font: Font
var _player: Node3D

var _quest_expanded := false
var quest_panel: PanelContainer
var quest_title_label: Label
var quest_body_label: Label
var quest_status_label: Label
var prompt_panel: PanelContainer
var prompt_label: Label
var dialogue_panel: PanelContainer
var dialogue_speaker: Label
var dialogue_body: Label
var dialogue_options: HBoxContainer
var activity_panel: PanelContainer
var activity_title: Label
var activity_content: VBoxContainer
var toast_panel: PanelContainer
var toast_label: Label
var toast_timer: Timer
var debug_label: Label
var debug_panel: PanelContainer
var minimap: Control
var mode := "outdoor"
var minigame_open := false

var _matrix: Array = []
var _matrix_labels: Array = []
var _matrix_step := 0
var _matrix_ready := false
var _matrix_pivot_count := 0
var _matrix_status: Label
var _activity_footer: HBoxContainer
var _runtime_instance: QuestRuntime
var _dialogue_state: Dictionary = {}
var _sort_assignments: Dictionary = {}
var _sort_items: Array = []
var _sort_buckets: Array = []
var _numeric_edit: LineEdit
var _choice_selected = ""
var _probe_choice_index := -1
var _generic_activity_id := ""

# —— 教学玩法（Teaching Gameplay）——
var teaching: TeachingDirector
var teaching_dialogue: TeachingDialogueView
var activity_workspace: ActivityWorkspace

func _ready() -> void:
	add_to_group("hud")
	layer = 20
	_load_theme()
	_build_root()
	_build_quest_panel()
	_build_right_panel()
	_build_prompt()
	_build_toast()
	_build_dialogue()
	_build_activity()
	_build_controls()
	_build_teaching()
	QuestManager.quest_updated.connect(_refresh_quest)
	GameState.toast_requested.connect(show_toast)
	_refresh_quest()

func _build_teaching() -> void:
	teaching = TeachingDirector.new()
	teaching.name = "TeachingDirector"
	add_child(teaching)
	teaching.setup(self)
	teaching_dialogue = preload("res://scripts/teaching/WorldConversation.gd").new() if WorldAdapter.is_shell() else TeachingDialogueView.new()
	root.add_child(teaching_dialogue)
	if WorldAdapter.is_shell():
		teaching_dialogue.visibility_changed.connect(func():
			toast_panel.visible = not teaching_dialogue.visible and not toast_timer.is_stopped()
		)
	activity_workspace = ActivityWorkspace.new()
	root.add_child(activity_workspace)
	teaching.lesson_started.connect(_on_lesson_started)
	teaching.step_changed.connect(_on_teaching_step)
	teaching.check_result.connect(_on_teaching_check_result)
	teaching.hint_granted.connect(_on_teaching_hint)
	teaching.lesson_finished.connect(_on_lesson_finished)
	teaching.activity_result.connect(_on_activity_result)
	teaching.activity_hint.connect(_on_activity_hint)
	teaching.world_changed.connect(_refresh_quest)
	teaching_dialogue.advance_requested.connect(teaching.advance)
	teaching_dialogue.check_submitted.connect(_on_teaching_check_submitted)
	teaching_dialogue.hint_requested.connect(func(): teaching.request_hint())
	teaching_dialogue.application_requested.connect(_on_teaching_application_requested)
	teaching_dialogue.finish_requested.connect(teaching.finish_lesson)
	teaching_dialogue.closed.connect(close_modal)
	activity_workspace.submitted.connect(_on_workspace_submitted)
	activity_workspace.hint_requested.connect(func(): teaching.request_activity_hint())
	activity_workspace.closed.connect(close_modal)
	activity_workspace.unsupported.connect(_on_workspace_unsupported)
	print("[Teaching] HUD teaching layer ready lessons=%d" % teaching.lessons().size())
	_attach_world_teaching_visuals()

func _attach_world_teaching_visuals() -> void:
	for node in get_tree().get_nodes_in_group("interactable"):
		if node.has_method("_attach_teaching_visual"):
			node.call("_attach_teaching_visual")
		if node.has_method("_attach_station_visual"):
			node.call("_attach_station_visual")

func _on_lesson_started(lesson: LessonSpec) -> void:
	dialogue_panel.visible = false
	activity_panel.visible = false
	prompt_panel.visible = false
	teaching_dialogue.open_for(lesson, teaching.runtime())
	_set_player_input(false)

func _on_teaching_step(_index: int, step: Dictionary) -> void:
	if not teaching_dialogue.visible:
		return
	teaching_dialogue.show_step(teaching.runtime().step_index, step)

func _on_teaching_check_submitted(option_id: String) -> void:
	teaching.submit_check(option_id)

func _on_teaching_check_result(result: Dictionary) -> void:
	teaching_dialogue.show_check_result(result)

func _on_teaching_hint(hint: Dictionary) -> void:
	teaching_dialogue.show_hint(hint)

func _on_teaching_application_requested() -> void:
	close_modal()

func _on_lesson_finished(lesson: LessonSpec, _summary: Dictionary) -> void:
	teaching_dialogue.close_panel()
	close_modal()
	show_toast(("发现已记入手账 · %s" if WorldAdapter.is_shell() else "本节完成：%s（学习证据已保存）") % lesson.title)
	_refresh_quest()
	_mark_save_dirty()

func _on_activity_result(result: Dictionary) -> void:
	if activity_workspace.visible:
		activity_workspace.show_result(result)

func _on_activity_hint(hint: Dictionary) -> void:
	if activity_workspace.visible:
		activity_workspace.show_hint(hint)

func _on_workspace_submitted(_activity_id: String, payload: Dictionary) -> void:
	teaching.submit_activity(payload)

func _on_workspace_unsupported(activity: Dictionary) -> void:
	var activity_id := str(activity.get("activityId", ""))
	activity_workspace.close_panel()
	if activity_id != "" and not WorldAdapter.get_activity(activity_id).is_empty():
		open_activity.call_deferred(activity_id)

## 教学设备统一入口：先询问 TeachingDirector 是否有课程绑定，再回退到通用活动面板。
func open_station_activity(activity_id: String, station: Node = null) -> void:
	if WorldAdapter.is_legacy() or teaching == null:
		open_activity(activity_id)
		return
	var resolved: Dictionary = teaching.resolve_station(activity_id, station)
	if bool(resolved.get("blocked", false)):
		show_toast(str(resolved.get("reason", "现在还不能使用这台设备。")))
		print("[Teaching] station blocked: " + str(resolved.get("reason", "")))
		return
	if bool(resolved.get("is_lesson", false)):
		var activity: Dictionary = resolved.get("activity", {})
		var context: Dictionary = resolved.get("context", {})
		dialogue_panel.visible = false
		activity_panel.visible = false
		prompt_panel.visible = false
		activity_workspace.open(activity, context)
		if not activity_workspace.visible:
			return
		_set_player_input(false)
		print("[Teaching] open workspace %s" % str(activity.get("activityId", "")))
		return
	open_activity(activity_id)

func _load_theme() -> void:
	font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
	if font == null:
		font = ThemeDB.fallback_font
	theme = Theme.new()
	theme.default_font = font
	theme.default_font_size = 16
	theme.set_color("font_color", "Label", Palette.ink())
	theme.set_color("font_color", "Button", Palette.ink())
	theme.set_font_size("font_size", "Button", 16)
	theme.set_stylebox("normal", "Button", _style(Palette.ivory_light(), Palette.teal(), 0.95))
	theme.set_stylebox("hover", "Button", _style(Palette.teal_light(), Palette.gold(), 0.98))
	theme.set_stylebox("pressed", "Button", _style(Palette.gold_light(), Palette.gold(), 1.0))
	theme.set_stylebox("disabled", "Button", _style(Palette.stone(), Palette.stone_dark(), 0.65))
	theme.set_color("font_disabled_color", "Button", Palette.stone_dark())
	preload("res://scripts/ui/ButtonShape.gd").apply_theme(theme, Palette.teal_dark())

func _build_root() -> void:
	root = Control.new()
	root.name = "HUDRoot"
	root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.theme = theme
	add_child(root)

func _build_quest_panel() -> void:
	quest_panel = PanelContainer.new()
	quest_panel.name = "QuestPanel"
	quest_panel.set_anchors_preset(Control.PRESET_TOP_LEFT)
	quest_panel.position = Vector2(24, 24)
	quest_panel.size = Vector2(252, 86) if WorldAdapter.is_shell() else Vector2(372, 206)
	quest_panel.add_theme_stylebox_override("panel", _style(Color(0.969, 0.949, 0.906, 0.96), Palette.gold(), 0.88))
	root.add_child(quest_panel)

	var margin := MarginContainer.new()
	margin.add_theme_constant_override("margin_left", 16)
	margin.add_theme_constant_override("margin_right", 16)
	margin.add_theme_constant_override("margin_top", 13)
	margin.add_theme_constant_override("margin_bottom", 13)
	quest_panel.add_child(margin)
	var vbox := VBoxContainer.new()
	vbox.add_theme_constant_override("separation", 5)
	margin.add_child(vbox)

	var header := Label.new()
	header.text = "当前任务" if not WorldAdapter.is_legacy() else "秩域巡检 · 当前任务"
	header.add_theme_font_size_override("font_size", 15)
	header.add_theme_color_override("font_color", Palette.teal())
	vbox.add_child(header)
	quest_title_label = Label.new()
	quest_title_label.add_theme_font_size_override("font_size", 26)
	quest_title_label.add_theme_color_override("font_color", Palette.ink())
	vbox.add_child(quest_title_label)
	quest_status_label = Label.new()
	quest_status_label.add_theme_font_size_override("font_size", 13)
	quest_status_label.add_theme_color_override("font_color", Palette.gold())
	vbox.add_child(quest_status_label)
	quest_body_label = Label.new()
	quest_body_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	quest_body_label.custom_minimum_size = Vector2(212,21) if WorldAdapter.is_shell() else Vector2(350, 125)
	quest_body_label.add_theme_font_size_override("font_size", 16)
	quest_body_label.add_theme_color_override("font_color", Palette.ink())
	vbox.add_child(quest_body_label)
	if WorldAdapter.is_shell():
		var bg := _style(Color("#122f3a"), Color("#e8c884"), .84)
		bg.set_border_width_all(0)
		bg.border_width_left = 4
		bg.set_corner_radius_all(5)
		quest_panel.add_theme_stylebox_override("panel", bg)
		header.hide()
		quest_status_label.hide()
		quest_title_label.add_theme_font_size_override("font_size", 20)
		quest_title_label.add_theme_color_override("font_color", Color("#ffe7a4"))
		quest_body_label.add_theme_color_override("font_color", Color("#fff9e9"))

func _build_right_panel() -> void:
	var minimap_panel := PanelContainer.new()
	minimap_panel.name = "MinimapPanel"
	_anchor_top_right(minimap_panel, -244, 24, 220, 220)
	minimap_panel.add_theme_stylebox_override("panel", _style(Color(0.969, 0.949, 0.906, 0.94), Palette.teal(), 0.85))
	root.add_child(minimap_panel)
	var margin := MarginContainer.new()
	margin.add_theme_constant_override("margin_left", 8)
	margin.add_theme_constant_override("margin_right", 8)
	margin.add_theme_constant_override("margin_top", 8)
	margin.add_theme_constant_override("margin_bottom", 8)
	minimap_panel.add_child(margin)
	minimap = Minimap.new()
	minimap.name = "Minimap"
	minimap.custom_minimum_size = Vector2(200, 200)
	margin.add_child(minimap)

	debug_panel = PanelContainer.new()
	debug_panel.name = "DebugPanel"
	_anchor_top_right(debug_panel, -244, 252, 220, 152)
	debug_panel.add_theme_stylebox_override("panel", _style(Color(0.145, 0.157, 0.145, 0.76), Palette.stone(), 0.7))
	debug_panel.visible = false
	root.add_child(debug_panel)
	var debug_margin := MarginContainer.new()
	debug_margin.add_theme_constant_override("margin_left", 10)
	debug_margin.add_theme_constant_override("margin_right", 10)
	debug_margin.add_theme_constant_override("margin_top", 8)
	debug_margin.add_theme_constant_override("margin_bottom", 8)
	debug_panel.add_child(debug_margin)
	debug_label = Label.new()
	debug_label.name = "DebugLabel"
	debug_label.add_theme_font_size_override("font_size", 12)
	debug_label.add_theme_color_override("font_color", Color(0.92, 0.90, 0.82, 1.0))
	debug_label.custom_minimum_size = Vector2(200, 136)
	debug_margin.add_child(debug_label)

func _build_prompt() -> void:
	prompt_panel = PanelContainer.new()
	prompt_panel.name = "PromptPanel"
	prompt_panel.set_anchor(SIDE_LEFT, 0.0)
	prompt_panel.set_anchor(SIDE_RIGHT, 0.0)
	prompt_panel.set_anchor(SIDE_TOP, 1.0)
	prompt_panel.set_anchor(SIDE_BOTTOM, 1.0)
	prompt_panel.offset_left = 24
	prompt_panel.offset_right = 584
	prompt_panel.offset_top = -116
	prompt_panel.offset_bottom = -72
	prompt_panel.add_theme_stylebox_override("panel", _style(Color(0.09, 0.20, 0.19, 0.92), Palette.gold_light(), 0.95))
	root.add_child(prompt_panel)
	var margin := MarginContainer.new()
	margin.add_theme_constant_override("margin_left", 18)
	margin.add_theme_constant_override("margin_right", 18)
	margin.add_theme_constant_override("margin_top", 9)
	margin.add_theme_constant_override("margin_bottom", 9)
	prompt_panel.add_child(margin)
	prompt_label = Label.new()
	prompt_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	prompt_label.add_theme_font_size_override("font_size", 20)
	prompt_label.add_theme_color_override("font_color", Palette.ivory_light())
	margin.add_child(prompt_label)
	prompt_panel.visible = false

func _build_toast() -> void:
	toast_panel = PanelContainer.new()
	toast_panel.name = "ToastPanel"
	toast_panel.set_anchors_preset(Control.PRESET_CENTER_TOP)
	toast_panel.offset_left = -320
	toast_panel.offset_right = 320
	toast_panel.offset_top = 24
	toast_panel.offset_bottom = 80
	toast_panel.add_theme_stylebox_override("panel", _style(Color(0.776, 0.498, 0.176, 0.96), Palette.gold_light(), 0.96))
	root.add_child(toast_panel)
	var margin := MarginContainer.new()
	margin.add_theme_constant_override("margin_left", 18)
	margin.add_theme_constant_override("margin_right", 18)
	margin.add_theme_constant_override("margin_top", 10)
	margin.add_theme_constant_override("margin_bottom", 10)
	toast_panel.add_child(margin)
	toast_label = Label.new()
	toast_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	toast_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	toast_label.add_theme_font_size_override("font_size", 17)
	toast_label.add_theme_color_override("font_color", Palette.ink())
	margin.add_child(toast_label)
	toast_panel.visible = false
	toast_timer = Timer.new()
	toast_timer.one_shot = true
	toast_timer.wait_time = 3.4
	toast_timer.timeout.connect(_hide_toast)
	add_child(toast_timer)

func _build_dialogue() -> void:
	dialogue_panel = PanelContainer.new()
	dialogue_panel.name = "DialoguePanel"
	_anchor_bottom_center(dialogue_panel, 920, 440, 20)
	dialogue_panel.grow_vertical = Control.GROW_DIRECTION_BEGIN
	dialogue_panel.add_theme_stylebox_override("panel", _style(Color(0.969, 0.949, 0.906, 0.985), Palette.gold(), 0.98))
	root.add_child(dialogue_panel)
	var margin := MarginContainer.new()
	margin.add_theme_constant_override("margin_left", 26)
	margin.add_theme_constant_override("margin_right", 26)
	margin.add_theme_constant_override("margin_top", 18)
	margin.add_theme_constant_override("margin_bottom", 18)
	dialogue_panel.add_child(margin)
	var vbox := VBoxContainer.new()
	vbox.add_theme_constant_override("separation", 8)
	margin.add_child(vbox)
	dialogue_speaker = Label.new()
	dialogue_speaker.add_theme_font_size_override("font_size", 25)
	dialogue_speaker.add_theme_color_override("font_color", Palette.teal())
	vbox.add_child(dialogue_speaker)
	dialogue_body = Label.new()
	dialogue_body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	dialogue_body.custom_minimum_size = Vector2(0, 105)
	dialogue_body.add_theme_font_size_override("font_size", 18)
	dialogue_body.add_theme_color_override("font_color", Palette.ink())
	vbox.add_child(dialogue_body)
	var spacer := Control.new()
	spacer.size_flags_vertical = Control.SIZE_EXPAND_FILL
	vbox.add_child(spacer)
	dialogue_options = HBoxContainer.new()
	dialogue_options.add_theme_constant_override("separation", 10)
	dialogue_options.alignment = BoxContainer.ALIGNMENT_END
	vbox.add_child(dialogue_options)
	dialogue_panel.visible = false

func _build_activity() -> void:
	activity_panel = PanelContainer.new()
	activity_panel.name = "ActivityPanel"
	activity_panel.set_anchors_preset(Control.PRESET_CENTER)
	activity_panel.offset_left = -450
	activity_panel.offset_right = 450
	activity_panel.offset_top = -320
	activity_panel.offset_bottom = 320
	activity_panel.add_theme_stylebox_override("panel", _style(Color(0.969, 0.949, 0.906, 0.99), Palette.teal(), 0.99))
	root.add_child(activity_panel)
	var margin := MarginContainer.new()
	margin.add_theme_constant_override("margin_left", 26)
	margin.add_theme_constant_override("margin_right", 26)
	margin.add_theme_constant_override("margin_top", 20)
	margin.add_theme_constant_override("margin_bottom", 20)
	activity_panel.add_child(margin)
	activity_content = VBoxContainer.new()
	activity_content.add_theme_constant_override("separation", 9)
	margin.add_child(activity_content)
	activity_title = Label.new()
	activity_title.add_theme_font_size_override("font_size", 27)
	activity_title.add_theme_color_override("font_color", Palette.teal())
	activity_content.add_child(activity_title)
	activity_panel.visible = false
	_activity_footer = HBoxContainer.new()
	_activity_footer.alignment = BoxContainer.ALIGNMENT_END
	activity_content.add_child(_activity_footer)

func _build_controls() -> void:
	var controls := Label.new()
	controls.name = "ControlsHint"
	controls.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	controls.offset_left = 24
	controls.offset_right = 520
	controls.offset_top = -35 if WorldAdapter.is_shell() else -44
	controls.offset_bottom = -9 if WorldAdapter.is_shell() else -18
	controls.text = "WASD / 方向键 移动    Shift 奔跑    E 交互    Esc 关闭面板"
	controls.add_theme_font_size_override("font_size", 14)
	controls.add_theme_color_override("font_color", Color(0.12, 0.20, 0.18, 0.8))
	if WorldAdapter.is_shell():
		controls.text = "  WASD 移动     Shift 奔跑     E 交互     右键拖动视角     滚轮缩放     J 任务     F4 全景     H 隐藏界面  "
		controls.add_theme_font_size_override("font_size", 16)
		controls.add_theme_color_override("font_color", Color("#fff9ec"))
		controls.add_theme_constant_override("outline_size", 5)
		controls.add_theme_color_override("font_outline_color", Color("#172e38ce"))
	root.add_child(controls)

func _anchor_top_right(control: Control, left: float, top: float, width: float, height: float) -> void:
	control.set_anchor(SIDE_LEFT, 1.0)
	control.set_anchor(SIDE_RIGHT, 1.0)
	control.set_anchor(SIDE_TOP, 0.0)
	control.set_anchor(SIDE_BOTTOM, 0.0)
	control.offset_left = left
	control.offset_right = left + width
	control.offset_top = top
	control.offset_bottom = top + height

func _anchor_bottom_center(control: Control, width: float, height: float, bottom_margin: float) -> void:
	control.set_anchor(SIDE_LEFT, 0.5)
	control.set_anchor(SIDE_RIGHT, 0.5)
	control.set_anchor(SIDE_TOP, 1.0)
	control.set_anchor(SIDE_BOTTOM, 1.0)
	control.offset_left = -width * 0.5
	control.offset_right = width * 0.5
	control.offset_top = -height - bottom_margin
	control.offset_bottom = -bottom_margin

func _style(bg: Color, border: Color, alpha: float = 0.9) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = Color(bg.r, bg.g, bg.b, alpha)
	style.border_color = border
	style.set_border_width_all(2)
	style.set_corner_radius_all(10)
	style.content_margin_left = 4
	style.content_margin_right = 4
	style.content_margin_top = 4
	style.content_margin_bottom = 4
	style.shadow_color = Color(0.05, 0.08, 0.07, 0.26)
	style.shadow_size = 8
	style.shadow_offset = Vector2(0, 4)
	return style

func bind_player(player: Node3D, context_mode: String = "outdoor") -> void:
	_player = player
	mode = context_mode
	if minimap != null and minimap.has_method("set_player"):
		minimap.set_player(player)
	if minimap != null and minimap.has_method("set_mode"):
		minimap.set_mode(context_mode)
	if context_mode == "interior":
		quest_panel.position = Vector2(24, 24)
		if WorldAdapter.is_legacy():
			_show_toast_direct("进入独立室内 Scene：主元展厅")
		else:
			var room := WorldAdapter.get_interior(GameState.current_interior_id)
			_show_toast_direct("进入「%s」" % str(room.get("name", "室内")))

func _refresh_quest() -> void:
	if quest_title_label == null:
		return
	if WorldAdapter.is_legacy():
		quest_title_label.text = QuestManager.get_current_title()
		quest_status_label.text = "状态：" + QuestManager.get_quest_status_text()
		quest_body_label.text = "\n".join(QuestManager.get_current_objective_lines())
	else:
		var runtime := _runtime()
		quest_title_label.text = runtime.get_current_title()
		quest_status_label.text = "状态：" + runtime.get_quest_status_text()
		var lines := runtime.get_current_objective_lines()
		if not WorldAdapter.is_shell() or _quest_expanded:
			quest_body_label.text = "\n".join(lines)
		else:
			var pending := lines.filter(func(line): return line.begins_with("[ ]"))
			var next := str(pending[0]).trim_prefix("[ ] ") if not pending.is_empty() else runtime.get_quest_status_text()
			quest_body_label.text = "%d/%d    %s" % [lines.size()-pending.size(), lines.size(), next] if lines.size() else next

func set_prompt(text: String) -> void:
	if modal_open():
		return
	prompt_label.text = text
	prompt_panel.visible = not WorldAdapter.is_shell()

func clear_prompt() -> void:
	prompt_panel.visible = false

func modal_open() -> bool:
	return dialogue_panel.visible or activity_panel.visible \
		or (teaching_dialogue != null and teaching_dialogue.visible) \
		or (activity_workspace != null and activity_workspace.visible)

func show_toast(text: String) -> void:
	if WorldAdapter.is_shell() and text == "任务开始：初识河湾学苑":
		return
	_show_toast_direct(text)

func _show_toast_direct(text: String) -> void:
	toast_label.text = text
	toast_panel.visible = not (WorldAdapter.is_shell() and teaching_dialogue != null and teaching_dialogue.visible)
	toast_timer.start()

func _hide_toast() -> void:
	toast_panel.visible = false

func _on_accept_q00() -> void:
	print("[Dialog] click accept q00")
	QuestManager.accept_quest(QuestManager.Q00)
	QuestManager.mark_q00_objective("talk_alan")
	close_modal()

func _on_accept_q01() -> void:
	print("[Dialog] click accept q01")
	QuestManager.accept_quest(QuestManager.Q01)
	close_modal()

func _on_submit_q01() -> void:
	print("[Dialog] click submit q01")
	QuestManager.submit_q01()
	close_modal()

func open_info(title: String, body: String) -> void:
	_show_dialogue(title, body, [])

func open_npc_dialogue(npc_id: String) -> void:
	var npc := WorldAdapter.get_npc(npc_id)
	if npc.is_empty():
		return
	var name := str(npc.get("name", "NPC"))
	var role := str(npc.get("role", ""))
	if npc_id == "npc.alan":
		_open_alan_dialogue(name)
	elif npc_id == "npc.cheng":
		_open_cheng_dialogue(name)
	elif npc_id == "npc.zero":
		_show_dialogue(name, "零点在你脚边转了一圈。\n\n「别急着消元。先看清行列，再决定第一步。主元不是第一个非零数，它得站在行阶梯形的台阶上。」\n\n它指向广场西侧的主元展厅。", [
			{"text": "明白了", "callback": close_modal}
		])
	else:
		_show_dialogue(name, "「%s」暂时没有更多可说的。" % role, [])

func _open_alan_dialogue(name: String) -> void:
	if QuestManager.is_completed(QuestManager.Q00):
		_show_dialogue(name, "巡检徽章已经在你身上了。\n\n沿主路向北到主元广场，西侧那座有矩阵浮雕的长厅就是主元展厅。东门已经解锁。\n\n馆里的澄会给你「秩记录单」。先化行阶梯形，再数主元。", [
			{"text": "去主元展厅", "callback": close_modal}
		])
	elif QuestManager.is_active(QuestManager.Q00):
		QuestManager.mark_q00_objective("talk_alan")
		var body := "任务板看过了吗？地图碑在渡口西侧，碑上标着三条设施的方向。\n\n先看目标，再动手。查看地图碑后，巡检徽章就会记录你的第一步。"
		_show_dialogue(name, body, [
			{"text": "我去看地图碑", "callback": close_modal}
		])
	else:
		_show_dialogue(name, "欢迎来到秩域，巡检员。\n\n这里是南岸渡口，秩域的唯一入口。主元广场在北面；主元展厅在广场西侧。\n\n你的第一件事不是消元，而是建立巡检习惯：先看目标，再动手。\n\n接受「渡口报到」，查看西侧地图碑，然后领取巡检徽章。", [
			{"text": "接受巡检任务", "callback": Callable(self, "_on_accept_q00")},
			{"text": "先四处看看", "callback": close_modal}
		])

func _open_cheng_dialogue(name: String) -> void:
	if not QuestManager.is_completed(QuestManager.Q00):
		_show_dialogue(name, "东门还没开。\n\n先去南岸渡口找阿岚，完成「渡口报到」，拿到巡检徽章。秩记录单只发给持证巡检员。", [
			{"text": "回渡口", "callback": close_modal}
		])
		return
	if QuestManager.is_completed(QuestManager.Q01):
		_show_dialogue(name, "秩记录单已经归档。\n\nr(A)=3；主元列是第 1、2、3 列。你用的是行阶梯形，不是“数非零行”的捷径。\n\n这条竖切路线到这里就完整了。后面的增广诊断与可逆性观测台，等你把这张底图走熟再开。", [
			{"text": "完成", "callback": close_modal}
		])
		return
	if QuestManager.get_status(QuestManager.Q01) == "locked" or QuestManager.get_status(QuestManager.Q01) == "available":
		_show_dialogue(name, "你就是阿岚说的巡检员？\n主元展厅是一张会呼吸的秩记录单。\n\n先做两件事：\n1. 在行变换卡桌分拣三类合法行变换；\n2. 在 3×4 矩阵整备台化成行阶梯形，数出主元。\n\n两项都完成，再来找我提交。", [
			{"text": "开始「秩记录单」", "callback": Callable(self, "_on_accept_q01")}
		])
		return
	if QuestManager.can_submit_q01():
		_show_dialogue(name, "我已经看到整备台的主元灯亮了。\n\n把记录单交给我：主元列、主元个数、r(A)，以及你用的行变换。\n\n只要主元个数与所报秩一致，这张记录单就成立。", [
			{"text": "提交秩记录单", "callback": Callable(self, "_on_submit_q01")}
		])
		return
	_show_dialogue(name, "记录单还差内容。\n\n行变换卡桌在展厅中央偏南；3×4 矩阵整备台在西侧。\n\n先分拣，再整备。别把“非零行数”当成“主元数”——化成行阶梯形之后，两者才会一致。", [
		{"text": "继续整备", "callback": close_modal}
	])

func _show_dialogue(speaker: String, body: String, options: Array, npc_id := "") -> void:
	if not npc_id.is_empty() and WorldAdapter.is_shell():
		prompt_panel.hide()
		_set_player_input(false)
		teaching_dialogue.call("open_encounter",npc_id,speaker,body,options)
		return
	_clear_children(dialogue_options)
	dialogue_speaker.text = speaker
	dialogue_body.text = body
	var option_names: Array[String] = []
	for option_value in options:
		if typeof(option_value) != TYPE_DICTIONARY:
			continue
		var option: Dictionary = option_value
		var button := Button.new()
		button.text = str(option.get("text", "继续"))
		option_names.append(button.text)
		button.custom_minimum_size = Vector2(132, 38)
		var callback: Callable = option.get("callback", Callable())
		if callback.is_valid():
			button.pressed.connect(callback)
		else:
			button.pressed.connect(close_modal)
		dialogue_options.add_child(button)
	if options.is_empty():
		var close_button := Button.new()
		close_button.text = "关闭"
		close_button.custom_minimum_size = Vector2(110, 38)
		close_button.pressed.connect(close_modal)
		dialogue_options.add_child(close_button)
	dialogue_panel.visible = true
	prompt_panel.visible = false
	_set_player_input(false)
	print("[Dialog] %s options=%s" % [speaker, str(option_names)])

func close_modal() -> void:
	dialogue_panel.visible = false
	activity_panel.visible = false
	if teaching_dialogue != null:
		teaching_dialogue.close_panel()
	if activity_workspace != null:
		activity_workspace.close_panel()
	if teaching != null:
		teaching.close_activity()
	prompt_panel.visible = false
	_set_player_input(true)
	_refresh_quest()

func _set_player_input(enabled: bool) -> void:
	if _player != null and _player.has_method("set_input_enabled"):
		_player.set_input_enabled(enabled)

func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_cancel") and modal_open():
		close_modal()
		get_viewport().set_input_as_handled()
		return
	if event is InputEventKey and event.pressed and not event.echo and event.physical_keycode == KEY_F3:
		if debug_panel != null:
			debug_panel.visible = not debug_panel.visible
			get_viewport().set_input_as_handled()

func open_activity(activity_id: String) -> void:
	var activity := WorldAdapter.get_activity(activity_id)
	if activity.is_empty():
		return
	if not WorldAdapter.is_legacy():
		_open_generic_activity(activity)
		return
	print("[Activity] open %s" % activity_id)
	dialogue_panel.visible = false
	_clear_children(activity_content)
	activity_title = Label.new()
	activity_title.text = str(activity.get("title", "教学活动"))
	activity_title.add_theme_font_size_override("font_size", 27)
	activity_title.add_theme_color_override("font_color", Palette.teal())
	activity_content.add_child(activity_title)
	var note := Label.new()
	note.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	note.add_theme_font_size_override("font_size", 15)
	note.add_theme_color_override("font_color", Palette.stone_dark())
	note.text = "活动 ID：%s    ·    竖切验收：必须实际完成判定，不播动画代替。" % activity_id
	activity_content.add_child(note)
	if activity_id == "act.01.row-op-sort":
		_build_rowop_activity()
	elif activity_id == "act.02.echelon-console":
		_build_matrix_activity()
	else:
		var label := Label.new()
		label.text = "该活动不在第一版竖切范围。"
		activity_content.add_child(label)
	_activity_footer = HBoxContainer.new()
	_activity_footer.alignment = BoxContainer.ALIGNMENT_END
	activity_content.add_child(_activity_footer)
	activity_panel.visible = true
	prompt_panel.visible = false
	_set_player_input(false)

func _build_rowop_activity() -> void:
	var prompt := Label.new()
	prompt.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	prompt.text = "行变换卡桌上有四张操作卡。请找出不能作为初等行变换的那一张。\n\n提示：初等行变换不改变矩阵的秩。"
	prompt.add_theme_font_size_override("font_size", 18)
	prompt.custom_minimum_size = Vector2(0, 70)
	activity_content.add_child(prompt)
	var status := Label.new()
	status.name = "RowOpStatus"
	status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	status.add_theme_font_size_override("font_size", 17)
	status.add_theme_color_override("font_color", Palette.danger())
	activity_content.add_child(status)
	var choices := [
		"交换两行",
		"某行乘以一个非零数",
		"某行加上另一行的倍数",
		"某行乘以 0"
	]
	for choice in choices:
		var captured_choice: String = str(choice)
		var button := Button.new()
		button.text = choice
		button.custom_minimum_size = Vector2(0, 42)
		button.pressed.connect(Callable(self, "_on_rowop_choice").bind(captured_choice, status))
		activity_content.add_child(button)

func _on_rowop_choice(choice: String, status: Label) -> void:
	if choice == "某行乘以 0":
		QuestManager.complete_activity(QuestManager.ACT_ROWOP)
		status.add_theme_color_override("font_color", Palette.success())
		status.text = "判定正确：把一行乘以 0 会把整行抹掉，可能改变秩；它不是初等行变换。\n行变换分拣完成，矩阵整备台已通电。"
		_add_activity_close_button()
	else:
		status.add_theme_color_override("font_color", Palette.danger())
		status.text = "这张卡是合法的初等行变换。再找一张会改变秩的。"

func _build_matrix_activity() -> void:
	_matrix = [[0.0, 2.0, 1.0, 4.0], [1.0, 1.0, 0.0, 2.0], [2.0, 3.0, 1.0, 5.0]]
	_matrix_step = 0
	_matrix_ready = false
	_matrix_pivot_count = 0
	_matrix_labels.clear()
	var prompt := Label.new()
	prompt.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	prompt.text = "把 3×4 矩阵化成行阶梯形，再数主元。\n\n操作顺序必须保持秩不变：先换行，再消元。"
	prompt.add_theme_font_size_override("font_size", 17)
	activity_content.add_child(prompt)

	var grid := GridContainer.new()
	grid.name = "MatrixGrid"
	grid.columns = 5
	grid.add_theme_constant_override("h_separation", 10)
	grid.add_theme_constant_override("v_separation", 5)
	activity_content.add_child(grid)
	for row in 3:
		var row_label := Label.new()
		row_label.text = "R%d" % (row + 1)
		row_label.add_theme_color_override("font_color", Palette.teal())
		row_label.add_theme_font_size_override("font_size", 18)
		grid.add_child(row_label)
		var row_labels: Array[Label] = []
		for col in 4:
			var value := Label.new()
			value.custom_minimum_size = Vector2(58, 30)
			value.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
			value.add_theme_font_size_override("font_size", 19)
			value.add_theme_color_override("font_color", Palette.ink())
			value.text = _format_num(_matrix[row][col])
			grid.add_child(value)
			row_labels.append(value)
		_matrix_labels.append(row_labels)

	_matrix_status = Label.new()
	_matrix_status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_matrix_status.add_theme_font_size_override("font_size", 16)
	_matrix_status.add_theme_color_override("font_color", Palette.gold())
	_matrix_status.text = "当前：原始矩阵。第一步：把第 1 行换成有非零首元的行。"
	activity_content.add_child(_matrix_status)

	var ops := GridContainer.new()
	ops.columns = 2
	ops.add_theme_constant_override("h_separation", 8)
	ops.add_theme_constant_override("v_separation", 6)
	activity_content.add_child(ops)
	_add_op_button(ops, "交换 R1 与 R2", "swap")
	_add_op_button(ops, "R3 ← R3 − 2R1", "r3_minus_2r1")
	_add_op_button(ops, "R3 ← R3 − 0.5R2", "r3_minus_halfr2")
	_add_op_button(ops, "R2 ← R2 − 2R1", "wrong_r2")
	_add_op_button(ops, "R1 ← 0 · R1", "illegal_scale")
	_add_op_button(ops, "重置矩阵", "reset")
	var calc := Button.new()
	calc.text = "计算主元数"
	calc.custom_minimum_size = Vector2(0, 40)
	calc.pressed.connect(_on_calc_pivots)
	activity_content.add_child(calc)

func _add_op_button(parent: Control, text: String, op: String) -> void:
	var button := Button.new()
	button.text = text
	button.custom_minimum_size = Vector2(0, 38)
	button.pressed.connect(Callable(self, "_on_matrix_op").bind(op))
	parent.add_child(button)

func _on_matrix_op(op: String) -> void:
	if _matrix_ready and op != "reset":
		_matrix_status.text = "矩阵已经化成行阶梯形，直接计算主元数即可。"
		return
	match op:
		"reset":
			_matrix = [[0.0, 2.0, 1.0, 4.0], [1.0, 1.0, 0.0, 2.0], [2.0, 3.0, 1.0, 5.0]]
			_matrix_step = 0
			_matrix_ready = false
			_matrix_pivot_count = 0
			_update_matrix_labels()
			_matrix_status.text = "已重置。第一步：把第 1 行换成有非零首元的行。"
		"swap":
			if _matrix_step == 0:
				var tmp = _matrix[0]
				_matrix[0] = _matrix[1]
				_matrix[1] = tmp
				_matrix_step = 1
				_update_matrix_labels()
				_matrix_status.text = "R1 ↔ R2 完成。现在 R1 的首元在第 1 列。下一步：用 R1 消去 R3 的第 1 列。"
			else:
				_matrix_status.text = "交换顺序不对：先把第一行换成有非零首元的行，再消元。"
		"r3_minus_2r1":
			if _matrix_step == 1:
				for col in 4:
					_matrix[2][col] = _matrix[2][col] - 2.0 * _matrix[0][col]
				_matrix_step = 2
				_update_matrix_labels()
				_matrix_status.text = "R3 ← R3 − 2R1 完成。R3 第 1 列已清零。下一步：把 R3 第 2 列也清零。"
			else:
				_matrix_status.text = "先完成交换，再用 R1 消去 R3 的第 1 列。"
		"r3_minus_halfr2":
			if _matrix_step == 2:
				for col in 4:
					_matrix[2][col] = _matrix[2][col] - 0.5 * _matrix[1][col]
				_matrix_step = 3
				_matrix_ready = true
				_update_matrix_labels()
				_matrix_status.text = "行阶梯形完成。主元分别在第 1、2、3 列。点击「计算主元数」核对。"
			else:
				_matrix_status.text = "现在还不能用 R2 消 R3：先把 R3 的第 1 列用 R1 清零。"
		"wrong_r2":
			_matrix_status.text = "R2 ← R2 − 2R1 会把 R2 的首元破坏掉，阶梯会断。先想清楚哪一行该被消。"
		"illegal_scale":
			_matrix_status.text = "某行乘以 0 不是初等行变换；它可能改变秩。退回上一张合法操作卡。"
	if _matrix_ready:
		_add_matrix_submit_button()

func _update_matrix_labels() -> void:
	for row in 3:
		for col in 4:
			_matrix_labels[row][col].text = _format_num(_matrix[row][col])

func _on_calc_pivots() -> void:
	if not _matrix_ready:
		_matrix_status.text = "还没化成行阶梯形。先按合法行变换把左下角清成 0。"
		return
	var pivot_columns: Array[int] = []
	for row in 3:
		for col in 4:
			if absf(float(_matrix[row][col])) > 0.0001:
				if not pivot_columns.has(col + 1):
					pivot_columns.append(col + 1)
				break
	_matrix_pivot_count = pivot_columns.size()
	_matrix_status.add_theme_color_override("font_color", Palette.success())
	_matrix_status.text = "主元列：%s\n主元个数 = %d；因此 r(A) = %d。\n这与行阶梯形的非零行数一致。" % [str(pivot_columns), _matrix_pivot_count, _matrix_pivot_count]
	_add_matrix_submit_button()

func _add_matrix_submit_button() -> void:
	if _activity_footer == null or _activity_footer.get_child_count() > 0:
		return
	var submit := Button.new()
	submit.text = "提交秩记录（r(A)=3）"
	submit.custom_minimum_size = Vector2(220, 40)
	submit.pressed.connect(_on_submit_matrix)
	_activity_footer.add_child(submit)
	var close := Button.new()
	close.text = "稍后再交"
	close.custom_minimum_size = Vector2(110, 40)
	close.pressed.connect(close_modal)
	_activity_footer.add_child(close)

func _on_submit_matrix() -> void:
	if not _matrix_ready or _matrix_pivot_count != 3:
		_matrix_status.text = "先完成行阶梯形并计算主元数，才能提交。"
		return
	QuestManager.complete_activity(QuestManager.ACT_MATRIX)
	_matrix_status.add_theme_color_override("font_color", Palette.success())
	_matrix_status.text = "秩记录已提交：主元列 1 / 2 / 3，r(A)=3。\n回澄处完成最终确认。"
	get_tree().create_timer(1.2).timeout.connect(close_modal)

func _add_activity_close_button() -> void:
	if _activity_footer == null or _activity_footer.get_child_count() > 0:
		return
	var close := Button.new()
	close.text = "完成，关闭"
	close.custom_minimum_size = Vector2(150, 40)
	close.pressed.connect(close_modal)
	_activity_footer.add_child(close)

func _format_num(value: float) -> String:
	if absf(value - roundf(value)) < 0.0001:
		return str(int(roundf(value)))
	return "%.1f" % value

func _clear_children(node: Node) -> void:
	for child in node.get_children():
		node.remove_child(child)
		child.queue_free()

func _process(_delta: float) -> void:
	if debug_label == null or not debug_label.is_visible_in_tree():
		return
	var fps := Engine.get_frames_per_second()
	var draw_calls := 0
	draw_calls = int(Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME))
	var pos := Vector3.ZERO
	if _player != null and is_instance_valid(_player):
		pos = _player.global_position
	var quest_status_text := QuestManager.get_quest_status_text() if WorldAdapter.is_legacy() else _runtime().get_quest_status_text()
	debug_label.text = "FPS  %d\nDraw %d\nPos  %.1f, %.1f\nQuest  %s\nWorld  %s\nMode  %s" % [
		fps, draw_calls, pos.x, pos.z,
		quest_status_text,
		WorldAdapter.get_world_id(),
		mode
	]

# —— generic 模式：数据驱动对话与活动（legacy 路径不受影响） ——

func _runtime() -> QuestRuntime:
	if _runtime_instance == null:
		_runtime_instance = QuestRuntime.new()
	return _runtime_instance

func _mark_save_dirty() -> void:
	var save_client := get_node_or_null("/root/SaveClient")
	if save_client != null:
		save_client.request_save()

func open_generic_dialogue(npc_id: String) -> void:
	var npc := WorldAdapter.get_npc(npc_id)
	if npc.is_empty():
		return
	if WorldAdapter.is_shell() and npc_id=="npc.anchor.central.guide" and LessonLibrary.for_npc(WorldAdapter.get_world_id(),npc_id)==null:
		prompt_panel.visible = false
		_set_player_input(false)
		teaching_dialogue.call("open_gate")
		return
	if teaching != null and teaching.try_open_npc(npc_id):
		if not teaching_dialogue.visible:
			var lesson := teaching.active_lesson()
			if lesson != null:
				teaching_dialogue.open_for(lesson, teaching.runtime())
				_set_player_input(false)
		return
	var rules: Dictionary = npc.get("interactionRules", {})
	var dialogue_id := str(rules.get("dialogueId", ""))
	var dialogue := WorldAdapter.get_dialogue(dialogue_id)
	if dialogue.is_empty():
		var extensions: Dictionary = npc.get("extensions", {}); var bark := str(extensions.get("intro", ""))
		var barks: Array = npc.get("barks", [])
		if bark == "" and barks.size() > 0: bark = str(barks[0])
		if bark == "": bark = str(npc.get("title", npc.get("name", "")))
		var options: Array = [_quest_offer_option(npc)]
		if WorldAdapter.is_shell() and teaching_dialogue != null and teaching_dialogue.has_method("open_directions"):
			options.push_front({"text":"附近有线索吗？","callback":_ask_local.bind(npc_id)})
		_show_dialogue(str(npc.get("name", "NPC")), bark, options,npc_id)
		return
	_dialogue_state = {"dialogue": dialogue, "npcId": npc_id}
	_show_generic_node(str(dialogue.get("startNodeId", "")))

func _ask_local(npc_id: String) -> void:
	dialogue_panel.visible = false
	_set_player_input(false)
	teaching_dialogue.call("open_directions",npc_id)

func _show_generic_node(node_id: String) -> void:
	var dialogue: Dictionary = _dialogue_state.get("dialogue", {})
	var nodes: Array = dialogue.get("nodes", [])
	var node: Dictionary = {}
	for node_value in nodes:
		if typeof(node_value) == TYPE_DICTIONARY and str(node_value.get("nodeId", "")) == node_id:
			node = node_value
			break
	if node.is_empty():
		close_modal()
		return
	var speaker := str(node.get("speaker", ""))
	var body := str(node.get("text", ""))
	var options: Array = []
	var choices: Array = node.get("choices", [])
	for choice_value in choices:
		if typeof(choice_value) != TYPE_DICTIONARY:
			continue
		var choice: Dictionary = choice_value
		options.append({
			"text": str(choice.get("text", "继续")),
			"callback": Callable(self, "_on_generic_choice").bind(choice.get("effects", []), str(choice.get("next", "")))
		})
	if choices.is_empty():
		var next_id := str(node.get("next", ""))
		if next_id != "":
			options.append({"text": "继续", "callback": Callable(self, "_on_generic_next").bind(next_id)})
		else:
			var npc := WorldAdapter.get_npc(str(_dialogue_state.get("npcId", "")))
			options.append(_quest_offer_option(npc))
	_show_dialogue(speaker, body, options,str(_dialogue_state.get("npcId","")))

func _on_generic_choice(effects: Array, next_id: String) -> void:
	for effect_value in effects:
		if typeof(effect_value) == TYPE_DICTIONARY and str(effect_value.get("type", "")) == "set-flag":
			GameState.set_flag(str(effect_value.get("target", "")), effect_value.get("value", true))
	_mark_save_dirty()
	if next_id != "":
		_show_generic_node(next_id)
	else:
		var npc := WorldAdapter.get_npc(str(_dialogue_state.get("npcId", "")))
		_show_dialogue(str(npc.get("name", "NPC")), "对话结束。", [_quest_offer_option(npc)],str(_dialogue_state.get("npcId","")))

func _on_generic_next(next_id: String) -> void:
	if next_id != "":
		_show_generic_node(next_id)

func _quest_offer_option(npc: Dictionary) -> Dictionary:
	var quest_ids: Array = npc.get("questIds", [])
	if quest_ids.is_empty():
		return {"text": "结束", "callback": close_modal}
	var first_id := str(quest_ids[0])
	var runtime := _runtime()
	if runtime.is_completed(first_id):
		return {"text": "结束", "callback": close_modal}
	if runtime.is_active(first_id):
		return {"text": "继续", "callback": close_modal}
	var quest := WorldAdapter.get_quest(first_id)
	return {"text": "接取任务：" + str(quest.get("title", first_id)), "callback": Callable(self, "_on_generic_accept_quest").bind(first_id)}

func _on_generic_accept_quest(quest_id: String) -> void:
	_runtime().accept_quest(quest_id)
	_mark_save_dirty()
	close_modal()

# —— generic 活动面板 ——

func _open_generic_activity(activity: Dictionary) -> void:
	_dialogue_state = {}
	_generic_activity_id = str(activity.get("activityId", ""))
	_clear_children(activity_content)
	activity_title.text = str(activity.get("title", "教学活动"))
	activity_title.add_theme_color_override("font_color", Palette.teal())
	var interaction: Dictionary = activity.get("interaction", {})
	var params: Dictionary = interaction.get("params", {})
	var validator := ActivityRegistry.resolve_validator(activity)

	var note := Label.new()
	note.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	note.add_theme_font_size_override("font_size", 14)
	note.add_theme_color_override("font_color", Palette.stone_dark())
	note.text = "活动 ID：%s    判定器：%s" % [str(activity.get("activityId", "")), validator]
	activity_content.add_child(note)

	var feedback := Label.new()
	feedback.name = "GenericFeedback"
	feedback.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	feedback.custom_minimum_size = Vector2(0, 56)
	feedback.add_theme_font_size_override("font_size", 16)
	feedback.add_theme_color_override("font_color", Palette.gold())
	activity_content.add_child(feedback)

	_activity_footer = HBoxContainer.new()
	_activity_footer.alignment = BoxContainer.ALIGNMENT_END
	var _match_key := validator if ActivityRegistry.is_known(validator) else str(interaction.get("type", validator))
	match _match_key:
		"sort":
			_build_generic_sort(activity, params, feedback)
		"numeric-input":
			_build_generic_numeric(params, feedback)
		"choice":
			_build_generic_choice(params, feedback)
		"dialogue.flags":
			_build_generic_flags(params, feedback)
		"template.orientation":
			_build_generic_orientation(activity, params, feedback)
		"template.extension-marker":
			_build_generic_extension_marker(activity, feedback)
		"template.slot-probe":
			_build_generic_slot_probe(activity, feedback)
		_:
			_build_generic_degraded(activity, feedback)

	activity_content.add_child(_activity_footer)
	var close := Button.new()
	close.text = "关闭"
	close.custom_minimum_size = Vector2(120, 40)
	close.pressed.connect(close_modal)
	_activity_footer.add_child(close)

	activity_panel.visible = true
	prompt_panel.visible = false
	_set_player_input(false)

func _build_generic_sort(activity: Dictionary, params: Dictionary, feedback: Label) -> void:
	_sort_items = params.get("items", [])
	_sort_buckets = params.get("buckets", [])
	_sort_assignments = {}
	if _sort_items.is_empty() or _sort_buckets.is_empty():
		_build_generic_degraded(activity, feedback)
		return
	var buckets: Array = _sort_buckets
	for item_value in _sort_items:
		if typeof(item_value) != TYPE_DICTIONARY:
			continue
		var item: Dictionary = item_value
		var item_id := str(item.get("id", ""))
		_sort_assignments[item_id] = str(buckets[0].get("id", ""))
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 10)
		var label := Label.new()
		label.text = str(item.get("label", item_id))
		label.custom_minimum_size = Vector2(220, 38)
		label.add_theme_font_size_override("font_size", 16)
		row.add_child(label)
		var bucket_label := Label.new()
		bucket_label.name = "BucketLabel"
		bucket_label.custom_minimum_size = Vector2(180, 38)
		bucket_label.add_theme_font_size_override("font_size", 15)
		row.add_child(bucket_label)
		var cycle := Button.new()
		cycle.text = "切换分组"
		cycle.custom_minimum_size = Vector2(120, 38)
		cycle.pressed.connect(Callable(self, "_on_sort_cycle").bind(item_id, bucket_label, buckets))
		row.add_child(cycle)
		activity_content.add_child(row)
		_refresh_sort_label(item_id, bucket_label, buckets)
	var submit := Button.new()
	submit.text = "提交分拣"
	submit.custom_minimum_size = Vector2(160, 40)
	submit.pressed.connect(Callable(self, "_on_submit_sort").bind(activity, feedback))
	_activity_footer.add_child(submit)

func _on_sort_cycle(item_id: String, bucket_label: Label, buckets: Array) -> void:
	var current := str(_sort_assignments.get(item_id, ""))
	var index := 0
	for i in buckets.size():
		if str(buckets[i].get("id", "")) == current:
			index = (i + 1) % buckets.size()
			break
	_sort_assignments[item_id] = str(buckets[index].get("id", ""))
	_refresh_sort_label(item_id, bucket_label, buckets)

func _refresh_sort_label(item_id: String, bucket_label: Label, buckets: Array) -> void:
	var current := str(_sort_assignments.get(item_id, ""))
	for bucket_value in buckets:
		if str(bucket_value.get("id", "")) == current:
			bucket_label.text = "→ " + str(bucket_value.get("label", current))
			return
	bucket_label.text = "→ " + current

func _on_submit_sort(activity: Dictionary, feedback: Label) -> void:
	_submit_generic_activity(activity, {"assignments": _sort_assignments.duplicate()}, feedback)

func _build_generic_numeric(params: Dictionary, feedback: Label) -> void:
	var prompt := Label.new()
	prompt.text = "请输入数值（目标值由活动参数给出）："
	prompt.add_theme_font_size_override("font_size", 16)
	activity_content.add_child(prompt)
	_numeric_edit = LineEdit.new()
	_numeric_edit.custom_minimum_size = Vector2(220, 40)
	_numeric_edit.placeholder_text = "数值"
	_numeric_edit.add_theme_font_size_override("font_size", 18)
	activity_content.add_child(_numeric_edit)
	var submit := Button.new()
	submit.text = "提交数值"
	submit.custom_minimum_size = Vector2(160, 40)
	submit.pressed.connect(Callable(self, "_on_submit_numeric").bind(feedback))
	_activity_footer.add_child(submit)

func _on_submit_numeric(feedback: Label) -> void:
	var activity_id := str(_generic_activity_id)
	var activity := WorldAdapter.get_activity(activity_id)
	var raw := _numeric_edit.text.strip_edges()
	var value := 0.0
	if raw != "":
		value = float(raw)
	_submit_generic_activity(activity, {"value": value}, feedback)

func _build_generic_choice(params: Dictionary, feedback: Label) -> void:
	var options: Array = params.get("options", [])
	_choice_selected = ""
	if options.is_empty():
		_build_generic_degraded(WorldAdapter.get_activity(_generic_activity_id), feedback)
		return
	for option_value in options:
		if typeof(option_value) != TYPE_DICTIONARY:
			continue
		var option: Dictionary = option_value
		var button := Button.new()
		button.text = str(option.get("text", option.get("id", "选项")))
		button.custom_minimum_size = Vector2(0, 40)
		var option_id := str(option.get("id", ""))
		button.pressed.connect(Callable(self, "_on_choice_picked").bind(option_id, button))
		activity_content.add_child(button)
	var submit := Button.new()
	submit.text = "确认选择"
	submit.custom_minimum_size = Vector2(160, 40)
	submit.pressed.connect(Callable(self, "_on_submit_choice").bind(feedback))
	_activity_footer.add_child(submit)

func _on_choice_picked(option_id: String, button: Button) -> void:
	_choice_selected = option_id
	for sibling in button.get_parent().get_children():
		if sibling is Button:
			sibling.modulate = Color.WHITE
	button.modulate = Palette.gold_light()

func _on_submit_choice(feedback: Label) -> void:
	var activity_id := str(_generic_activity_id)
	var activity := WorldAdapter.get_activity(activity_id)
	_submit_generic_activity(activity, {"choiceId": _choice_selected}, feedback)

func _build_generic_flags(params: Dictionary, feedback: Label) -> void:
	var required: Array = params.get("requiredFlags", [])
	var prompt := Label.new()
	prompt.text = "核对前置条件标记：" + ", ".join(required)
	prompt.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	prompt.add_theme_font_size_override("font_size", 16)
	activity_content.add_child(prompt)
	var submit := Button.new()
	submit.text = "核对条件"
	submit.custom_minimum_size = Vector2(160, 40)
	submit.pressed.connect(Callable(self, "_on_submit_flags").bind(feedback))
	_activity_footer.add_child(submit)

func _on_submit_flags(feedback: Label) -> void:
	var activity_id := str(_generic_activity_id)
	var activity := WorldAdapter.get_activity(activity_id)
	_submit_generic_activity(activity, {"flags": GameState.flags.duplicate()}, feedback)

func _build_generic_orientation(activity: Dictionary, params: Dictionary, feedback: Label) -> void:
	var required: Array = params.get("requiredFlags", [ActivityRegistry.FLAG_TALKED, ActivityRegistry.FLAG_MAP_INSPECTED, ActivityRegistry.FLAG_BUILDING_ENTERED])
	var labels := {
		ActivityRegistry.FLAG_TALKED: "与引导员交谈",
		ActivityRegistry.FLAG_MAP_INSPECTED: "查看地图碑",
		ActivityRegistry.FLAG_BUILDING_ENTERED: "进入任一建筑"
	}
	for flag in required:
		var key := str(flag)
		var done := GameState.has_flag(key)
		var row := Label.new()
		row.text = ("✓ " if done else "□ ") + str(labels.get(key, key))
		row.add_theme_font_size_override("font_size", 16)
		row.add_theme_color_override("font_color", Palette.success() if done else Palette.stone_dark())
		activity_content.add_child(row)
	var submit := Button.new()
	submit.text = "核对基础循环"
	submit.custom_minimum_size = Vector2(160, 40)
	submit.pressed.connect(Callable(self, "_on_submit_flags").bind(feedback))
	_activity_footer.add_child(submit)

func _build_generic_extension_marker(activity: Dictionary, feedback: Label) -> void:
	var note := Label.new()
	note.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	note.text = "走到东侧扩展台地，查看扩展地块标记后再提交。"
	note.add_theme_font_size_override("font_size", 15)
	activity_content.add_child(note)
	var submit := Button.new()
	submit.text = "确认已到达标记"
	submit.custom_minimum_size = Vector2(180, 40)
	submit.pressed.connect(Callable(self, "_on_submit_extension_marker").bind(feedback))
	_activity_footer.add_child(submit)

func _on_submit_extension_marker(feedback: Label) -> void:
	GameState.set_flag(ActivityRegistry.FLAG_EXTENSION_MARKER, true)
	var activity := WorldAdapter.get_activity(_generic_activity_id)
	_submit_generic_activity(activity, {"flags": GameState.flags.duplicate()}, feedback)

func _build_generic_slot_probe(activity: Dictionary, feedback: Label) -> void:
	var probe := ActivityRegistry.resolve_slot_probe(activity)
	var prompt := Label.new()
	prompt.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	prompt.text = str(probe.get("prompt", "选择正确的知识类型："))
	prompt.add_theme_font_size_override("font_size", 16)
	activity_content.add_child(prompt)
	var options: Array = probe.get("options", [])
	_probe_choice_index = -1
	if options.is_empty():
		_build_generic_degraded(activity, feedback)
		return
	for index in options.size():
		var option_text := str(options[index])
		var button := Button.new()
		button.text = option_text
		button.custom_minimum_size = Vector2(0, 40)
		var idx := index
		button.pressed.connect(Callable(self, "_on_probe_picked").bind(idx, button))
		activity_content.add_child(button)
	var submit := Button.new()
	submit.text = "提交校准"
	submit.custom_minimum_size = Vector2(160, 40)
	submit.pressed.connect(Callable(self, "_on_submit_probe").bind(feedback))
	_activity_footer.add_child(submit)

func _on_probe_picked(idx: int, button: Button) -> void:
	_probe_choice_index = idx
	for sibling in button.get_parent().get_children():
		if sibling is Button:
			sibling.modulate = Color.WHITE
	button.modulate = Palette.gold_light()

func _on_submit_probe(feedback: Label) -> void:
	var activity := WorldAdapter.get_activity(_generic_activity_id)
	_submit_generic_activity(activity, {"choiceIndex": _probe_choice_index}, feedback)
func _build_generic_degraded(activity: Dictionary, feedback: Label) -> void:
	var note := Label.new()
	note.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	note.add_theme_font_size_override("font_size", 15)
	note.text = "该活动的交互形态 / 判定器尚未在运行时接入，按降级记录处理，不产生临场判分。"
	activity_content.add_child(note)
	var submit := Button.new()
	submit.text = "完成（降级记录）"
	submit.custom_minimum_size = Vector2(180, 40)
	submit.pressed.connect(Callable(self, "_complete_generic_degraded").bind(activity, feedback))
	_activity_footer.add_child(submit)

func _submit_generic_activity(activity: Dictionary, payload: Dictionary, feedback: Label) -> void:
	var activity_id := str(activity.get("activityId", ""))
	var result := ActivityRegistry.validate(activity, payload)
	if bool(result.get("ok", false)):
		var evidence: Dictionary = result.get("evidence", {})
		GameState.complete_activity_state(activity_id, evidence)
		_runtime().complete_activity(activity_id)
		_mark_save_dirty()
		feedback.add_theme_color_override("font_color", Palette.success())
		feedback.text = str(result.get("feedback", "活动完成。"))
	else:
		feedback.add_theme_color_override("font_color", Palette.danger())
		feedback.text = str(result.get("feedback", "未通过，请再试一次。"))

func _complete_generic_degraded(activity: Dictionary, feedback: Label) -> void:
	var activity_id := str(activity.get("activityId", ""))
	var validator := ActivityRegistry.resolve_validator(activity)
	GameState.complete_activity_state(activity_id, {"degraded": true, "validator": validator})
	_runtime().complete_activity(activity_id)
	_mark_save_dirty()
	feedback.add_theme_color_override("font_color", Palette.gold())
	feedback.text = "已按降级记录入账：" + validator
