class_name QuestMarker
extends Node3D
## QuestMarker — 由任务状态驱动的轻量世界引导标，不替代任务 UI。

var phase := 0
var text := "!"
var _visual: Node3D
var _font: Font

func setup(marker_phase: int, marker_text: String = "!") -> void:
	phase = marker_phase
	text = marker_text

func _ready() -> void:
	_font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
	_visual = Node3D.new()
	add_child(_visual)
	var diamond := MeshInstance3D.new()
	var mesh := SphereMesh.new()
	mesh.radius = 0.17
	mesh.height = 0.44
	mesh.radial_segments = 4
	mesh.rings = 2
	diamond.mesh = mesh
	diamond.material_override = Palette.material(Palette.gold_light(), Palette.gold(), 1.0, true)
	_visual.add_child(diamond)
	if _font != null:
		Geo.label(_visual, text, Vector3(0, 0.45, 0), Palette.gold_light(), _font, 34, 0.010, 0.0, true)
	_visual.position.y = 0.85

func _process(delta: float) -> void:
	_visual.rotation.y += delta * 1.8
	_visual.position.y = 0.85 + sin(Time.get_ticks_msec() * 0.0025) * 0.10
	visible = _should_show()

func _should_show() -> bool:
	match phase:
		0:
			return not QuestManager.is_completed(QuestManager.Q00)
		1:
			return QuestManager.is_completed(QuestManager.Q00) and not QuestManager.is_completed(QuestManager.Q01)
		2:
			return QuestManager.is_active(QuestManager.Q01) and not QuestManager.is_completed(QuestManager.Q01) and not QuestManager.can_submit_q01()
		3:
			return QuestManager.is_active(QuestManager.Q01) and not GameState.get_objective(QuestManager.Q01, "rowop")
		4:
			return QuestManager.is_active(QuestManager.Q01) and GameState.get_objective(QuestManager.Q01, "rowop") and not GameState.get_objective(QuestManager.Q01, "matrix")
		5:
			return QuestManager.can_submit_q01()
		6:
			return QuestManager.is_completed(QuestManager.Q01)
		_:
			return false
