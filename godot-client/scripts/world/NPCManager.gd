class_name NPCManager
extends Node3D
## NPCManager — 只从 WorldSpec 的 NPC 记录生成，不随机撒 NPC。

func spawn_for_scenes(root: Node3D, scene_ids: Array) -> Array[Node3D]:
	var result: Array[Node3D] = []
	for npc_value in WorldAdapter.get_npcs_in_scenes(scene_ids):
		if typeof(npc_value) != TYPE_DICTIONARY:
			continue
		var npc: Dictionary = npc_value
		var node := NPCInteractable.new()
		node.name = "NPC_" + str(npc.get("npcId", "unknown")).replace(".", "_")
		node.setup(npc)
		var location: Dictionary = npc.get("location", {})
		node.position = WorldAdapter.vec3(location.get("position", npc.get("position", [0, 0, 0])))
		root.add_child(node)
		result.append(node)
	return result

func spawn_one(root: Node3D, npc_id: String) -> Node3D:
	var npc := WorldAdapter.get_npc(npc_id)
	if npc.is_empty():
		return null
	var node := NPCInteractable.new()
	node.name = "NPC_" + npc_id.replace(".", "_")
	node.setup(npc)
	node.position = WorldAdapter.vec3(npc.get("location", {}).get("position", npc.get("position", [0, 0, 0])))
	root.add_child(node)
	return node
