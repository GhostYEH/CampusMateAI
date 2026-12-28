class_name Interactable
extends Node3D
## 所有可交互物的基类。InteractionManager 只依赖这些字段，不依赖具体场景。

@export var interaction_id: String = ""
@export var display_name: String = "交互"
@export var interaction_range: float = 2.5
@export var active: bool = true

var payload: Dictionary = {}

func _ready() -> void:
	add_to_group("interactable")
	if interaction_id == "":
		interaction_id = name

func get_prompt() -> String:
	return "E " + display_name

func can_interact(_player: Node3D) -> bool:
	return active and is_inside_tree()

func interact(_player: Node3D) -> void:
	pass

func set_active(value: bool) -> void:
	active = value
