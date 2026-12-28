extends InspectInteractable
class_name ShellLorePoint
## 固定世界里的非编号探索点：铭文、观景台、货箱、营地、遗迹、终端。
## 复用 InspectInteractable 的 HUD 信息面板，不新建任务/存档系统。

var point_id := ""
var reward_item := ""
var discover_flag := ""
var _discovered := false

func setup_shell(point: Dictionary) -> void:
	point_id = str(point.get("pointId", "explore.unknown"))
	reward_item = str(point.get("rewardItem", ""))
	discover_flag = str(point.get("flag", ""))
	setup_from_data({
		"interactableId": "int." + point_id,
		"name": str(point.get("name", "探索点")),
	}, str(point.get("body", "")), "", "")
	interaction_range = 3.0
	payload = {"explore": point_id}

func interact(player: Node3D) -> void:
	var first_discovery := true
	if discover_flag != "":
		first_discovery = not GameState.has_flag(discover_flag)
		GameState.set_flag(discover_flag, true)
	if reward_item != "" and not GameState.has_item(reward_item):
		GameState.add_item(reward_item)
		GameState.toast_requested.emit("发现：%s · 获得 %s" % [display_name, ShellMapOverlay.item_name(reward_item)])
	elif first_discovery:
		GameState.toast_requested.emit("发现探索点：%s" % display_name)
	SaveClient.mark_dirty()
	super.interact(player)
