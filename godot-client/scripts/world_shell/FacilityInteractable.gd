class_name ShellFacilityInteractable
extends Interactable
## FacilityInteractable — 36 设施的统一交互、头顶标记与解锁判定。
## 只调用现有 HUD / TeachingDirector / QuestRuntime / GameState / SaveClient API。

const ORIENTATION_QUEST := "quest.shell.orientation"
const CAVE_PORTAL_ID := "portal.volcano.cave"
const CAVE_FALLBACK := Vector3(-55, -4, -22)

var facility: Dictionary = {}
var course_exhibit: Dictionary = {}
var _marker_root: Node3D = null
var _name_label: Label3D = null
var _diamond_label: Label3D = null
var _lock_label: Label3D = null
var _ground_ring: MeshInstance3D = null
var _font: Font = null
var _label_timer := 0.0
var _label_near := true
var _garden_landmark := false

func setup(facility_data: Dictionary) -> void:
	facility = facility_data
	const BENCH := preload("res://scripts/teaching/CourseBench.gd")
	course_exhibit = BENCH.bound_activity(WorldAdapter.spec.get("extensions",{}).get("teaching",{}),str(facility.facilityId)) if facility.visual.kind == "physics-bench" else {}
	_garden_landmark = preload("res://scripts/world_shell/GardenCampus.gd").LANDMARKS.has(facility.visual.kind)
	payload = facility_data
	var interaction: Dictionary = facility.get("interaction", {})
	interaction_id = str(interaction.get("interactableId", facility.get("facilityId", name)))
	display_name = str(facility.get("name", facility.get("shortName", "设施")))
	interaction_range = float(interaction.get("range", 3.0))
	if is_inside_tree():
		if _marker_root == null:
			_build_markers()
		else:
			_refresh_marker_text()
		_update_lock_display()

func _ready() -> void:
	add_to_group("interactable")
	_build_markers()
	_update_lock_display()
	if not GameState.state_changed.is_connected(_on_state_changed):
		GameState.state_changed.connect(_on_state_changed)

func _on_state_changed() -> void:
	_update_lock_display()

func _process(delta: float) -> void:
	_label_timer += delta
	if _label_timer < 0.25 or _name_label == null:
		return
	_label_timer = 0.0
	var avatar := get_tree().get_first_node_in_group("player") as Node3D
	if avatar == null:
		return
	var near := global_position.distance_to(avatar.global_position) < 12.0
	_marker_root.visible = near and (not _garden_landmark or _lock_label.visible)
	if near == _label_near:
		return
	_label_near = near
	var index := int(facility.get("index", 0))
	var short_name := str(facility.get("shortName", display_name))
	if near:
		_name_label.text = "%02d  %s" % [index, short_name]
		_name_label.font_size = 38
	else:
		_name_label.text = "%02d" % index
		_name_label.font_size = 28

# ——————————————————————————————————————————————
# 头顶标记 / 地面光环
# ——————————————————————————————————————————————

func _build_markers() -> void:
	if facility.is_empty() or _marker_root != null:
		return
	var accent := _accent_color()
	var index := int(facility.get("index", 0))
	var short_name := str(facility.get("shortName", display_name))

	_marker_root = Node3D.new()
	_marker_root.name = "FacilityMarker"
	_marker_root.position = Vector3(0.0, 3.0 if _garden_landmark else _marker_height(), 0.0)
	_marker_root.visible = false
	add_child(_marker_root)

	_diamond_label = _make_label("◆", 0.78, accent, 72, 0.016, true)
	_name_label = _make_label("%02d  %s" % [index, short_name], 0.0, Palette.ivory_light(), 38, 0.011, true)
	_lock_label = _make_label("锁", -0.62, Color(0.95, 0.82, 0.48, 1.0), 30, 0.011, true)
	_lock_label.visible = false

	var ring_mesh := TorusMesh.new()
	ring_mesh.inner_radius = 1.30
	ring_mesh.outer_radius = 1.48
	ring_mesh.rings = 28
	ring_mesh.ring_segments = 6
	_ground_ring = MeshInstance3D.new()
	_ground_ring.name = "FacilityGroundRing"
	_ground_ring.mesh = ring_mesh
	_ground_ring.position = Vector3(0.0, 0.09, 0.0)
	_ground_ring.material_override = Palette.material(accent, accent)
	_ground_ring.visible = false
	add_child(_ground_ring)

func _refresh_marker_text() -> void:
	if _name_label == null or _diamond_label == null:
		return
	var index := int(facility.get("index", 0))
	var short_name := str(facility.get("shortName", display_name))
	_name_label.text = "%02d  %s" % [index, short_name]
	_diamond_label.modulate = _accent_color()

func _make_label(text: String, y_offset: float, color: Color, font_size: int, pixel_size: float, billboard: bool) -> Label3D:
	var label := Label3D.new()
	label.text = text
	label.font = _get_font()
	label.font_size = font_size
	label.pixel_size = pixel_size
	label.modulate = color
	label.outline_size = 9
	label.outline_modulate = Color(0.08, 0.10, 0.09, 0.88)
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	label.double_sided = true
	label.no_depth_test = false
	if billboard:
		label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	label.position = Vector3(0.0, y_offset, 0.0)
	_marker_root.add_child(label)
	return label

func _marker_height() -> float:
	var kind := str(facility.get("visual", {}).get("kind", ""))
	match kind:
		"knowledge-tree":
			return 24.5
		"airship":
			return 13.2
		"observatory", "lookout":
			return 13.0
		"world-gate":
			return 10.5
		"lab", "library", "museum", "archive", "warehouse", "greenhouse":
			return 9.0
		"workshop", "assembly", "camp", "gallery", "harbor", "mine", "cave-mouth", "crystal-mine", "volcano-station":
			return 7.0
		_:
			return 5.6

func _update_lock_display() -> void:
	if _lock_label == null:
		return
	var unlocked := _is_unlocked()
	_lock_label.visible = not unlocked
	if _ground_ring != null:
		if unlocked:
			var accent := _accent_color()
			_ground_ring.material_override = Palette.material(accent, accent)
		else:
			_ground_ring.material_override = Palette.material(Palette.stone_dark(), Palette.stone_dark())
	if _name_label != null:
		_name_label.modulate = Palette.ivory_light() if unlocked else Palette.stone()

func _accent_color() -> Color:
	var visual: Dictionary = facility.get("visual", {})
	var raw := str(visual.get("accent", ""))
	if raw == "":
		raw = str(facility.get("accent", ""))
	return Color.from_string(raw, Palette.gold())

func _get_font() -> Font:
	if _font == null:
		_font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
		if _font == null:
			_font = ThemeDB.fallback_font
	return _font

# ——————————————————————————————————————————————
# 提示与交互
# ——————————————————————————————————————————————

func entrance() -> Vector3:
	var pos: Array = facility.get("approach", [])
	if pos.size() < 2:
		return global_position
	return Vector3(pos[0],global_position.y,pos[1])

func get_prompt() -> String:
	var state := _station_state()
	if state.get("mode") == "done":
		return "E " + str(state.get("label","回访导师"))
	if str(state.get("mode", "world")) != "world":
		return str(state.get("label", display_name))
	if not _is_unlocked():
		return "锁：" + _unlock_condition_text()
	if not course_exhibit.is_empty():
		return "E 找导师  ·  " + str(course_exhibit.title)
	const CHALLENGES := preload("res://scripts/world_shell/FieldLab.gd")
	const CARDS := preload("res://scripts/world_shell/ObservationCards.gd")
	var site := int(facility.index)
	if CHALLENGES.TASKS.has(site):
		return "E "+("再试" if GameState.has_flag(CHALLENGES.flag(site)) else "挑战")+"  "+str(CHALLENGES.TASKS[site][0])
	if CARDS.PAGES.has(site):
		return "E "+("回顾" if GameState.has_flag(CARDS.flag(site)) else "观察")+"  "+str(facility.shortName)
	if facility.visual.kind == "maker-space":
		return "E 打开萤灯工坊"
	if facility.visual.kind == "lookout":
		return "E 登上瞭望塔"
	var interaction: Dictionary = facility.get("interaction", {})
	var prompt := str(interaction.get("prompt", ""))
	if prompt == "":
		prompt = "E " + display_name
	return prompt

func interact(player: Node3D) -> void:
	if not _is_unlocked():
		_toast("锁：" + _unlock_condition_text())
		return

	var state := _station_state()
	if state.get("mode") == "done" or (state.get("mode") == "world" and not course_exhibit.is_empty()):
		var map_ui := get_tree().get_first_node_in_group("shell_ui")
		if not _call_ui(map_ui, "open_quests" if state.get("mode") == "done" else "open_lessons", []):
			_toast("按 T 找到导师")
		return
	if str(state.get("mode", "world")) != "world":
		var activity_id := str(facility.get("activityId", ""))
		if activity_id == "":
			activity_id = interaction_id
		var hud := _hud()
		if hud != null and hud.has_method("open_station_activity"):
			hud.call("open_station_activity", activity_id, self)
		else:
			_toast(str(state.get("label", "教学设备")))
		return

	var interaction: Dictionary = facility.get("interaction", {})
	var interaction_type := str(interaction.get("type", ""))
	var ui := get_tree().get_first_node_in_group("shell_ui")

	match interaction_type:
		"open-map":
			if not _call_ui(ui, "open_map", ["explore"]):
				_toast("世界地图尚未就绪")
		"fast-travel":
			if not _call_ui(ui, "open_map", ["fast-travel"]):
				_toast("快速传送图尚未就绪")
		"quest-board":
			if not _call_ui(ui, "open_quests", []):
				_toast("任务面板尚未就绪")
		"shop":
			if not _call_ui(ui, "open_shop", []):
				_toast("商店面板尚未就绪")
		"inventory":
			if not _call_ui(ui, "open_inventory", []):
				_toast("物品栏尚未就绪")
		"achievements":
			if not _call_ui(ui, "open_achievements", []):
				_toast("成就面板尚未就绪")
		"abilities":
			if not _call_ui(ui, "open_abilities", []):
				_toast("能力面板尚未就绪")
		"save":
			SaveClient.request_save()
			_toast("已提交存档")
		"cave":
			_enter_cave(player)
		"resource":
			_gather_resource()
		_:
			if not _call_ui(ui, "open_facility", [facility]):
				_toast("%s 暂不可用" % display_name)

	_dispatch_activity()

func _dispatch_activity() -> void:
	var activity_id := str(facility.get("activityId", ""))
	if activity_id == "":
		return
	var runtime := QuestRuntime.new()
	if not runtime.is_active(ORIENTATION_QUEST) and not runtime.is_completed(ORIENTATION_QUEST):
		runtime.accept_quest(ORIENTATION_QUEST)
	runtime.complete_activity(activity_id)
	SaveClient.mark_dirty()

func _enter_cave(player: Node3D) -> void:
	var destination := CAVE_FALLBACK
	var shell := _shell_data()
	var portals_value: Variant = shell.get("portals", [])
	if typeof(portals_value) == TYPE_ARRAY:
		for portal_value in portals_value:
			if typeof(portal_value) != TYPE_DICTIONARY:
				continue
			var portal: Dictionary = portal_value
			if str(portal.get("portalId", "")) == CAVE_PORTAL_ID:
				destination = _vec3(portal.get("to", []), CAVE_FALLBACK)
				break
	if player != null:
		if player.has_method("teleport"):
			player.call("teleport", destination)
		else:
			player.global_position = destination
	GameState.set_flag("world.shell.cave-found", true)
	SaveClient.mark_dirty()
	_toast("进入地下洞穴")

func _gather_resource() -> void:
	var facility_id := str(facility.get("facilityId", ""))
	var slug := facility_id.get_slice(".", 2)
	if slug == "":
		slug = "resource"
	var item_id := "item.shell." + slug
	var flag := "world.shell.resource." + slug
	if not GameState.has_flag(flag):
		GameState.add_item(item_id)
		GameState.set_flag(flag, true)
		SaveClient.request_save()
		var material_name := preload("res://scripts/world_shell/ShellMapOverlay.gd").item_name(item_id)
		_toast("获得"+material_name+"    ·    按 J 查看萤灯配方")
	else:
		_toast("这里的资源已经采集过了")

func _call_ui(ui: Node, method_name: String, args: Array) -> bool:
	if ui == null or not ui.has_method(method_name):
		return false
	ui.callv(method_name, args)
	return true

# ——————————————————————————————————————————————
# 解锁 / 教学 / 数据辅助
# ——————————————————————————————————————————————

func _is_unlocked() -> bool:
	var unlock: Dictionary = facility.get("unlock", {})
	if unlock.is_empty():
		return true
	if str(unlock.get("state", "unlocked")) == "unlocked":
		return true
	var flag := str(unlock.get("flag", ""))
	if flag != "" and not GameState.has_flag(flag):
		return false
	var quest := str(unlock.get("quest", ""))
	if quest != "" and not QuestRuntime.new().is_completed(quest):
		return false
	if flag == "" and quest == "":
		return false
	return true

func _unlock_condition_text() -> String:
	var unlock: Dictionary = facility.get("unlock", {})
	var condition := str(unlock.get("condition", ""))
	if condition != "":
		return condition
	var quest := str(unlock.get("quest", ""))
	if quest != "":
		var quest_data := WorldAdapter.get_quest(quest)
		var title := str(quest_data.get("title", quest))
		return "完成「%s」" % title
	var flag := str(unlock.get("flag", ""))
	if flag != "":
		return "需要先获得：%s" % flag
	return "尚未解锁"

func _station_state() -> Dictionary:
	var director := _director()
	if director != null and director.has_method("station_state"):
		var result: Variant = director.call("station_state", interaction_id)
		if typeof(result) == TYPE_DICTIONARY:
			return result
	return {"mode": "world"}

func _director() -> Node:
	var hud := _hud()
	if hud == null:
		return null
	var value: Variant = hud.get("teaching")
	if value is Node:
		return value as Node
	return null

func _hud() -> Node:
	if not is_inside_tree():
		return null
	return get_tree().get_first_node_in_group("hud")

func _shell_data() -> Dictionary:
	var shell_value: Variant = WorldAdapter.spec.get("extensions", {}).get("shell", {})
	if typeof(shell_value) == TYPE_DICTIONARY and not (shell_value as Dictionary).is_empty():
		return shell_value
	var bundle_shell: Variant = WorldAdapter.bundle.get("extensions", {}).get("shell", {})
	if typeof(bundle_shell) == TYPE_DICTIONARY:
		return bundle_shell
	return {}

func _vec3(value: Variant, fallback: Vector3) -> Vector3:
	if typeof(value) == TYPE_ARRAY and (value as Array).size() >= 3:
		return Vector3(float(value[0]), float(value[1]), float(value[2]))
	return fallback

func _toast(text: String) -> void:
	var hud := _hud()
	if hud != null and hud.has_method("show_toast"):
		hud.call("show_toast", text)
	else:
		GameState.toast_requested.emit(text)
