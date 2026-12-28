extends Node
## InteractionManager — 只负责“最近可交互物 + E 键”。
## 它不直接改任务状态；具体交互由各 Interactable 子类处理。

var player: Node3D
var current: Interactable
var _hud: Node
var _last_reported := ""
var _checked_from := Vector3.INF
var _idle_time := 0.0

func _ready() -> void:
	add_to_group("interaction_manager")

func _process(delta: float) -> void:
	if player == null or not is_instance_valid(player):
		player = get_tree().get_first_node_in_group("player") as Node3D
	if not is_instance_valid(_hud):
		_hud = get_tree().get_first_node_in_group("hud")
	if player == null:
		return
	if player.get("input_enabled") == false or (_hud != null and _hud.has_method("modal_open") and _hud.modal_open()):
		_checked_from = Vector3.INF
		if current != null:
			_last_reported = ""
			current = null
			if _hud != null and _hud.has_method("clear_prompt"):
				_hud.clear_prompt()
		return
	var pressed := Input.is_action_just_pressed("interact")
	var origin := player.global_position
	# Shell doors, portals and NPCs have fixed anchors. The browser can render
	# several frames per physics tick. Always rescan on movement, E or modal exit.
	if WorldAdapter.is_shell():
		_idle_time += delta
		if origin == _checked_from and not pressed and _idle_time < .10 and current == null:
			return
		_idle_time = 0.0
		_checked_from = origin
	var best: Interactable = null
	var best_squared := INF
	for node in get_tree().get_nodes_in_group("interactable"):
		if not (node is Interactable):
			continue
		var item := node as Interactable
		var squared := origin.distance_squared_to(item.global_position)
		if item is ShellFacilityInteractable:
			# Large buildings can only be used at their doors. Measure from both centres.
			var entrance := (item as ShellFacilityInteractable).entrance()
			var door_squared := origin.distance_squared_to(entrance)
			if door_squared < 3.05 * 3.05:
				var to_door := sqrt(door_squared) + .35
				squared = minf(squared, to_door * to_door)
		if squared <= item.interaction_range * item.interaction_range and squared < best_squared and item.can_interact(player):
			best = item
			best_squared = squared
	current = best
	var current_id := current.interaction_id if current != null else ""
	if current_id != _last_reported:
		_last_reported = current_id
		print("[Interact] nearest=%s" % current_id)
	if _hud != null and _hud.has_method("set_prompt"):
		if current != null:
			_hud.set_prompt(current.get_prompt())
		else:
			_hud.clear_prompt()
	if current != null and pressed:
		activate_current()

func activate_current() -> void:
	if not is_instance_valid(player) or not player.get("input_enabled") or not is_instance_valid(current):
		return
	if not current.can_interact(player):
		return
	if WorldAdapter.is_shell() and OS.has_feature("web"):
		JavaScriptBridge.eval("window.riverSound?.play('ui')")
	print("[Interact] press %s" % current.interaction_id)
	current.interact(player)

func get_current_interaction_id() -> String:
	return current.interaction_id if current != null else ""
