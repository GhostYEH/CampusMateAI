class_name PortalInteractable
extends Interactable
## 场景传送门交互体。legacy 锁定规则与室内外跳转保持原行为；generic 按 portal.to 数据驱动。

var portal: Dictionary = {}
var portal_id := ""
var target_interior_id := ""
var is_exit := false
var required_quest := ""
var _font: Font
var _ring: MeshInstance3D

func setup(data: Dictionary, exit_portal: bool = false, required: String = "") -> void:
	portal = data
	portal_id = str(data.get("portalId", ""))
	interaction_id = portal_id
	display_name = str(data.get("name", "传送门"))
	interaction_range = 2.8
	is_exit = exit_portal
	required_quest = required
	target_interior_id = str(data.get("to", {}).get("scene", ""))
	payload = {"portal_id": portal_id, "target": target_interior_id}

func _ready() -> void:
	add_to_group("interactable")
	_font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
	_build_visual()

func _build_visual() -> void:
	if WorldAdapter.is_shell():
		return # WorldShellBuilder supplies the landing and portal.
	var accent := Palette.gold_light() if not is_exit else Palette.teal_light()
	var ring := MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = 0.9
	torus.outer_radius = 1.0
	torus.rings = 24
	torus.ring_segments = 8
	ring.mesh = torus
	ring.position.y = 1.55
	ring.rotation_degrees.x = 90.0
	ring.material_override = Palette.material(accent, accent, 1.0, true)
	add_child(ring)
	_ring = ring
	if _font != null:
		Geo.label(self, str(portal.get("interactionText", display_name)), Vector3(0, 2.75, 0), Palette.ivory_light(), _font, 42, 0.009, 0.0, true)

func _process(delta: float) -> void:
	if _ring != null:
		_ring.rotation.y += delta * 0.7

func get_prompt() -> String:
	if is_exit:
		return "E 离开主元展厅" if WorldAdapter.is_legacy() else "E 离开室内"
	if WorldAdapter.is_legacy() and required_quest != "" and not QuestManager.is_completed(required_quest):
		return "门锁：先完成「渡口报到」"
	return "E " + str(portal.get("interactionText", "进入"))

func interact(player: Node3D) -> void:
	if is_exit:
		SceneRouter.exit_interior()
		return
	if WorldAdapter.is_legacy():
		if required_quest != "" and not QuestManager.is_completed(required_quest):
			GameState.toast_requested.emit("东门被秩锁封住。先回渡口找阿岚。")
			return
		var legacy_return := player.global_position + Vector3(2.2, 0, 0)
		legacy_return.y = maxf(0.2, legacy_return.y)
		SceneRouter.enter_interior(portal_id, target_interior_id, legacy_return)
		return

	var to: Dictionary = portal.get("to", {})
	var target_scene := str(to.get("scene", ""))
	var return_position := player.global_position + Vector3(2.2, 0, 0)
	return_position.y = maxf(0.2, return_position.y)
	if target_scene.begins_with("interior."):
		var exit_portal := WorldAdapter.get_portal(str(portal.get("exitPortalId", "")))
		var destination: Dictionary = exit_portal.get("to", {})
		return_position = WorldAdapter.vec3(destination.get("position", []), return_position)
		GameState.set_flag(ActivityRegistry.FLAG_BUILDING_ENTERED, true)
		SceneRouter.enter_interior(portal_id, target_scene, return_position, to)
	else:
		# 同户外场景内的区域传送：按 portal.to.position 移动玩家。
		var target_pos := WorldAdapter.vec3(to.get("position", [0, 0, 0]))
		player.teleport(target_pos)
		GameState.toast_requested.emit("已前往：" + str(portal.get("interactionText", target_scene)))
