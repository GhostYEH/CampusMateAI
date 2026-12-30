class_name NPCInteractable
extends Interactable
## NPC 交互体：外观由 bundle 的 placeholder 描述驱动；不伪造角色 GLB，缺失模型用程序化占位体。
## legacy 对话走 HUD 硬编码回退；generic 读 spec.dialogues[] 与 interactionRules.dialogueId。

var npc: Dictionary = {}
var npc_id := ""
var _marker: Node3D
var _ring: MeshInstance3D
var _caption: Label3D
var _font: Font
var _character_model: Node3D
var _player: Node3D
var _marker_delay := 0.0
var _in_shell := false
var teaching_visual: Node3D

func setup(data: Dictionary) -> void:
	npc = data
	npc_id = str(data.get("npcId", ""))
	interaction_id = npc_id
	display_name = str(data.get("name", "NPC"))
	var rules: Dictionary = data.get("interactionRules", {})
	interaction_range = float(rules.get("range", 2.5))
	payload = {"npc_id": npc_id}

func _ready() -> void:
	_in_shell = WorldAdapter.is_shell()
	_font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
	_build_visual()
	add_to_group("interactable")
	_attach_teaching_visual()

## 教师 NPC 的教学表现层（角色 GLB、朝向、说话/阶段徽标）由 TeachingDirector 决定是否挂载。
func _attach_teaching_visual() -> void:
	if WorldAdapter.is_legacy() or teaching_visual != null:
		return
	# 只有数据里真实存在的课程包才挂教学表现层；不要让每个 NPC 触发 fallback 编译。
	if not _has_real_lesson():
		return
	var director := get_tree().get_first_node_in_group(TeachingDirector.GROUP)
	if director == null:
		return
	var state: Dictionary = director.call("npc_state", npc_id)
	if state.is_empty():
		return
	if not ResourceLoader.exists("res://scripts/teaching/NPCTeachingVisual.gd"):
		return
	var script: GDScript = load("res://scripts/teaching/NPCTeachingVisual.gd")
	if script == null:
		return
	teaching_visual = script.new()
	add_child(teaching_visual)
	if teaching_visual.has_method("setup"):
		teaching_visual.call("setup", self, npc, director)

func _build_visual() -> void:
	var placeholder: Dictionary = npc.get("placeholder", {})
	var appearance: Dictionary = npc.get("appearance", {}); var body_color := _hex_color(str(placeholder.get("color", appearance.get("bodyColor", "#288278"))), Palette.teal())
	var accent := _hex_color(str(placeholder.get("accent", appearance.get("accentColor", "#C67F2D"))), Palette.gold())
	var height := float(placeholder.get("height", appearance.get("height", 1.72)))
	var body_height := maxf(0.75, height - 0.55)

	var body := MeshInstance3D.new()
	body.name = "NpcBody"
	var capsule := CapsuleMesh.new()
	capsule.radius = 0.32
	capsule.height = body_height
	body.mesh = capsule
	body.position.y = body_height * 0.5 + 0.05
	body.material_override = Palette.material(body_color)
	add_child(body)

	var head := MeshInstance3D.new()
	head.name = "NpcHead"
	var sphere := SphereMesh.new()
	sphere.radius = 0.26
	sphere.height = 0.52
	head.mesh = sphere
	head.position.y = body_height + 0.25
	head.material_override = Palette.material(Palette.ivory_light())
	add_child(head)

	var visor := MeshInstance3D.new()
	visor.name = "NpcVisor"
	var visor_mesh := BoxMesh.new()
	visor_mesh.size = Vector3(0.36, 0.12, 0.08)
	visor.mesh = visor_mesh
	visor.position = Vector3(0, body_height + 0.27, -0.22)
	visor.material_override = Palette.material(accent)
	add_child(visor)
	_try_spawn_character_model()

	var ring := MeshInstance3D.new()
	var ring_mesh := TorusMesh.new()
	ring_mesh.inner_radius = 0.42
	ring_mesh.outer_radius = 0.48
	ring_mesh.rings = 16
	ring_mesh.ring_segments = 8
	ring.mesh = ring_mesh
	_ring = ring
	ring.position.y = 0.04
	if not WorldAdapter.is_shell():
		ring.rotation_degrees.x = 90.0
	ring.material_override = Palette.material(accent, accent, 1.0, true)
	add_child(ring)

	var collision := StaticBody3D.new()
	collision.name = "NpcCollision"
	var collision_shape := CollisionShape3D.new()
	var capsule_shape := CapsuleShape3D.new()
	capsule_shape.radius = 0.32
	capsule_shape.height = maxf(1.0, body_height)
	collision_shape.shape = capsule_shape
	collision_shape.position.y = body_height * 0.5
	collision.add_child(collision_shape)
	add_child(collision)

	if _font != null:
		var caption := Geo.label(self, str(npc.get("name", "NPC")), Vector3(0, height + 0.42, 0), Palette.ivory_light(), _font, 42, 0.008, 0.0, true)
		_caption = caption
		if WorldAdapter.is_shell():
			caption.visibility_range_begin = 8.5
			caption.visibility_range_end = 26.
			if npc_id.begins_with("npc.ambient."):
				caption.hide()
				ring.hide()

	_marker = Node3D.new()
	_marker.name = "NpcMarker"
	_marker.position = Vector3(0, height + 0.95, 0)
	if WorldAdapter.is_shell() and npc_id.begins_with("npc.ambient."):
		_marker.hide()
	add_child(_marker)
	var diamond := MeshInstance3D.new()
	var diamond_mesh := SphereMesh.new()
	diamond_mesh.radius = 0.14
	diamond_mesh.height = 0.36
	diamond_mesh.radial_segments = 4
	diamond_mesh.rings = 2
	diamond.mesh = diamond_mesh
	diamond.material_override = Palette.material(Palette.gold_light(), Palette.gold(), 1.0, true)
	_marker.add_child(diamond)
	if _font != null:
		Geo.label(_marker, "!", Vector3(0, 0.36, 0), Palette.gold_light(), _font, 34, 0.01, 0.0, true)

	var facing_value: Variant = npc.get("location", {}).get("facing", npc.get("facing", [0, 0, 1]))
	if typeof(facing_value) == TYPE_ARRAY and facing_value.size() >= 3:
		rotation.y = atan2(float(facing_value[0]), float(facing_value[2]))

## 优先使用 NPC 数据里的角色 GLB；缺失才保留胶囊占位体。
## 只负责静态 idle 表现，教学层 NPCTeachingVisual 发现已有模型时会跳过重复加载。
func _try_spawn_character_model() -> void:
	if get_node_or_null("CharacterModel") != null:
		return
	var extensions: Dictionary = npc.get("extensions", {})
	var asset_id := str(extensions.get("characterAssetId", ""))
	if asset_id == "":
		return
	var path := WorldAdapter.get_asset_path(asset_id)
	if not ResourceLoader.exists(path):
		push_warning("[NPC] 角色 GLB 缺失: %s" % asset_id)
		return
	var packed: PackedScene = load(path)
	if packed == null:
		return
	var instance := packed.instantiate()
	if instance == null:
		return
	var model_root := Node3D.new()
	model_root.name = "CharacterModel"
	add_child(model_root)
	model_root.add_child(instance)
	if WorldAdapter.is_shell():
		preload("res://scripts/world_shell/RiverLanterns.gd").light_character(instance)
	_character_model = model_root
	for node_name in ["NpcBody", "NpcHead", "NpcVisor"]:
		var placeholder := get_node_or_null(node_name)
		if placeholder is MeshInstance3D:
			(placeholder as MeshInstance3D).visible = false
	var players := instance.find_children("*", "AnimationPlayer", true, false)
	if not players.is_empty():
		var animation := players[0] as AnimationPlayer
		for anim_name in ["idle", "walk"]:
			if animation.has_animation(anim_name):
				animation.play(anim_name)
				break
		if animation.current_animation == "":
			var names := animation.get_animation_list()
			if not names.is_empty():
				animation.play(str(names[0]))

func _process(delta: float) -> void:
	if not is_instance_valid(_player):
		_player = get_tree().get_first_node_in_group("player") as Node3D
	var to_player := _player.global_position - global_position if _player != null else Vector3.ZERO
	# Allow for the entire camera boom (35 m) plus the marker's draw range (41 m).
	# Keep elapsed time so distant markers resume at the correct phase on a jump.
	if _marker != null and _marker.visible:
		_marker_delay += delta
		if not _in_shell or to_player.length_squared() < 85.0 * 85.0:
			_marker.rotation.y += _marker_delay * 1.6
			_marker_delay = 0.
			_marker.position.y = float(npc.get("placeholder", {}).get("height", 1.72)) + 0.95 + sin(Time.get_ticks_msec() * 0.002) * 0.06
	if _character_model != null and _player != null:
		var yaw := _character_model.rotation.y
		if Vector2(to_player.x, to_player.z).length_squared() < 6.5 * 6.5:
			var target_yaw := atan2(to_player.x, to_player.z) - rotation.y
			_character_model.rotation.y = lerp_angle(yaw, target_yaw, clampf(delta * 4.0, 0.0, 1.0))
		elif yaw != 0.0:
			_character_model.rotation.y = 0.0 if absf(yaw) < .0001 else lerp_angle(yaw, 0.0, clampf(delta * 2.0, 0.0, 1.0))

func set_conversation(active: bool) -> void:
	if not _in_shell: return
	var marked := not active and not npc_id.begins_with("npc.ambient.")
	_marker.visible = marked
	_ring.visible = marked
	if _caption != null: _caption.visible = marked
	if teaching_visual != null:
		teaching_visual.set_conversation(active)

func get_prompt() -> String:
	var prefix := "E 与%s交谈" % str(npc.get("name", "NPC"))
	if not WorldAdapter.is_legacy() and _has_real_lesson():
		var director := get_tree().get_first_node_in_group(TeachingDirector.GROUP)
		if director != null and director.has_method("npc_state"):
			var state: Dictionary = director.call("npc_state", npc_id)
			if not state.is_empty():
				return str(state.get("label", prefix))
	if WorldAdapter.is_legacy():
		var role := str(npc.get("role", ""))
		if role == "quest-giver" and not QuestManager.is_completed(QuestManager.Q00):
			return prefix + " · 任务"
		if role == "teacher":
			if QuestManager.get_status(QuestManager.Q01) == "locked":
				return prefix + " · 锁"
			if QuestManager.can_submit_q01():
				return prefix + " · 提交记录单"
		return prefix
	var quest_ids: Array = npc.get("questIds", [])
	for quest_id in quest_ids:
		var runtime := QuestRuntime.new()
		if not runtime.is_completed(str(quest_id)):
			return prefix + " · 任务"
	return prefix

func interact(_player: Node3D) -> void:
	var hud := get_tree().get_first_node_in_group("hud")
	if hud == null:
		return
	if WorldAdapter.is_legacy():
		if hud.has_method("open_npc_dialogue"):
			hud.open_npc_dialogue(npc_id)
	else:
		GameState.set_flag(ActivityRegistry.FLAG_TALKED, true)
		if hud.has_method("open_generic_dialogue"):
			hud.open_generic_dialogue(npc_id)

func _has_real_lesson() -> bool:
	return LessonLibrary.for_npc(WorldAdapter.get_world_id(), npc_id) != null

func _hex_color(hex: String, fallback: Color) -> Color:
	if hex.begins_with("#"):
		return Color(hex)
	return fallback
