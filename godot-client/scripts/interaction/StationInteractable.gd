class_name StationInteractable
extends Interactable
## 教学活动站：legacy 为行变换卡桌 / 矩阵整备台；generic 为 bundle 声明的任意活动站。
## 只负责发起 HUD 活动；判定由 QuestManager（legacy）/ QuestRuntime + ActivityRegistry（generic）完成。

var activity_id := ""
var activity: Dictionary = {}
var _font: Font
var _runtime: QuestRuntime

func setup(data: Dictionary) -> void:
	activity = data
	activity_id = str(data.get("activityId", ""))
	interaction_id = str(data.get("interactableId", activity_id))
	display_name = str(data.get("title", data.get("name", "教学活动")))
	interaction_range = 2.4
	payload = {"activity_id": activity_id}

func _get_runtime() -> QuestRuntime:
	if _runtime == null:
		_runtime = QuestRuntime.new()
	return _runtime

func _ready() -> void:
	add_to_group("interactable")
	_font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
	_build_visual()
	_attach_station_visual()

## 教学设备的状态表现（待机/就绪/完成/复习）由 TeachingDirector 决定；无课程绑定时不挂载。
func _attach_station_visual() -> void:
	if WorldAdapter.is_legacy() or get_node_or_null("ActivityStationVisual") != null:
		return
	var director := get_tree().get_first_node_in_group(TeachingDirector.GROUP)
	if director == null:
		return
	var state: Dictionary = director.call("station_state", interaction_id)
	if str(state.get("mode", "world")) == "world":
		return
	if not ResourceLoader.exists("res://scripts/teaching/ActivityStationVisual.gd"):
		return
	var script: GDScript = load("res://scripts/teaching/ActivityStationVisual.gd")
	if script == null:
		return
	var visual: Node3D = script.new()
	add_child(visual)
	if visual.has_method("setup"):
		visual.call("setup", self, director)

func _build_visual() -> void:
	var accent := Palette.gold_light() if activity_id == "act.01.row-op-sort" else Palette.teal_light()
	var ring := MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = 0.62
	torus.outer_radius = 0.70
	torus.rings = 20
	torus.ring_segments = 8
	ring.mesh = torus
	ring.position.y = 0.06
	ring.rotation_degrees.x = 90.0
	ring.material_override = Palette.material(accent, accent, 1.0, true)
	add_child(ring)
	if _font != null:
		Geo.label(self, display_name, Vector3(0, 1.45, 0), Palette.ivory_light(), _font, 34, 0.008, 0.0, true)

func get_prompt() -> String:
	if WorldAdapter.is_legacy():
		return QuestManager.activity_state_text(activity_id)
	var director := get_tree().get_first_node_in_group(TeachingDirector.GROUP)
	if director != null and director.has_method("station_state"):
		var state: Dictionary = director.call("station_state", interaction_id)
		if str(state.get("mode", "world")) != "world":
			return str(state.get("label", "E 进入教学设备"))
	return _get_runtime().activity_state_text(activity_id)

func interact(player: Node3D) -> void:
	if WorldAdapter.is_legacy():
		if QuestManager.is_completed(QuestManager.Q01):
			GameState.toast_requested.emit("秩记录单已归档；这里可以复习，但不再产生新证据。")
			return
		if not QuestManager.can_use_activity(activity_id):
			GameState.toast_requested.emit("这个教学站还没通电：" + QuestManager.activity_state_text(activity_id))
			return
		var legacy_hud := get_tree().get_first_node_in_group("hud")
		if legacy_hud != null and legacy_hud.has_method("open_activity"):
			legacy_hud.open_activity(activity_id)
		return

	# generic 路径：教学课程绑定由 TeachingDirector 优先解析；其余走原 QuestRuntime 绑定。
	var interactable_id := str(activity.get("interactableId", ""))
	var interactable := WorldAdapter.get_interactable(interactable_id)
	var kind := str(interactable.get("kind", ""))
	if kind == "map-stele":
		GameState.set_flag(ActivityRegistry.FLAG_MAP_INSPECTED, true)
	elif kind == "extension-marker":
		GameState.set_flag(ActivityRegistry.FLAG_EXTENSION_MARKER, true)
	var hud := get_tree().get_first_node_in_group("hud")
	var director := get_tree().get_first_node_in_group(TeachingDirector.GROUP)
	if director != null and director.has_method("station_state"):
		var teaching_state: Dictionary = director.call("station_state", interaction_id)
		if str(teaching_state.get("mode", "world")) != "world":
			if hud != null and hud.has_method("open_station_activity"):
				hud.call("open_station_activity", activity_id, self)
			return
	if ActivityRegistry.resolve_validator(activity).begins_with("experiment.") or activity.get("interaction", {}).get("params", {}).has("cards"):
		GameState.toast_requested.emit("先和导师对话，解锁现场实践。")
		return
	var runtime := _get_runtime()
	var quest_id := runtime._quest_for_activity(activity_id)
	if quest_id != "" and not runtime.is_active(quest_id) and not runtime.is_completed(quest_id):
		GameState.toast_requested.emit("该活动尚未解锁：" + runtime.activity_state_text(activity_id))
		return
	if quest_id != "" and runtime.is_completed(quest_id):
		GameState.toast_requested.emit("任务已完成；这里可以复习，但不再产生新证据。")
		return
	if hud != null and hud.has_method("open_activity"):
		hud.open_activity(activity_id)
