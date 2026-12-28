class_name InspectInteractable
extends Interactable
## 调查点：任务板、地图碑、主元墙。可附带一个 quest.00 目标标记。

var inspect_body := ""
var quest_objective_key := ""
var quest_id := ""
var _font: Font

func setup_from_data(data: Dictionary, body_text: String, objective_key: String = "", objective_quest: String = "") -> void:
	interaction_id = str(data.get("interactableId", ""))
	display_name = str(data.get("name", "调查点"))
	interaction_range = 2.6
	inspect_body = body_text
	quest_objective_key = objective_key
	quest_id = objective_quest
	payload = {"inspect": interaction_id}

func _ready() -> void:
	add_to_group("interactable")
	_font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
	_build_visual()

func _build_visual() -> void:
	var ring := MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = 0.48
	torus.outer_radius = 0.55
	torus.rings = 18
	torus.ring_segments = 8
	ring.mesh = torus
	ring.position.y = 0.05
	ring.rotation_degrees.x = 90.0
	ring.material_override = Palette.material(Palette.gold_light(), Palette.gold(), 1.0, true)
	add_child(ring)
	if _font != null:
		Geo.label(self, display_name, Vector3(0, 1.1, 0), Palette.ivory_light(), _font, 30, 0.008, 0.0, true)

func get_prompt() -> String:
	return "E 查看 · " + display_name

func interact(_player: Node3D) -> void:
	var hud := get_tree().get_first_node_in_group("hud")
	if hud != null and hud.has_method("open_info"):
		hud.open_info(display_name, inspect_body)
	if quest_objective_key != "" and quest_id != "":
		QuestManager.mark_q00_objective(quest_objective_key)
