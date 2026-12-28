class_name WorldManager
extends Node3D
## WorldManager — 组装竖切世界。所有坐标来自 WorldAdapter，不在此处硬编码地图坐标。

const OUTDOOR_REGION_IDS := ["region.arrival-dock", "region.central-plaza", "region.pivot-gallery"]
const OUTDOOR_BUILDING_IDS := ["building.dock-kiosk", "building.pivot-gallery"]
const OUTDOOR_PATH_IDS := ["path.spawn-main", "path.west-branch"]
const OUTDOOR_SCENE_IDS := ["region.arrival-dock", "region.central-plaza", "region.pivot-gallery"]

var terrain_builder: TerrainBuilder
var building_loader: BuildingLoader
var scenery_builder: SceneryBuilder
var npc_manager: NPCManager
var interior_builder: InteriorBuilder
var markers: Array[Node3D] = []

func build_outdoor(root: Node3D) -> void:
	name = "WorldManager"
	terrain_builder = TerrainBuilder.new()
	terrain_builder.name = "TerrainBuilder"
	add_child(terrain_builder)
	terrain_builder.build(root, OUTDOOR_REGION_IDS, OUTDOOR_PATH_IDS)

	building_loader = BuildingLoader.new()
	building_loader.name = "BuildingLoader"
	add_child(building_loader)
	building_loader.build_outdoor(root, OUTDOOR_BUILDING_IDS)

	scenery_builder = SceneryBuilder.new()
	scenery_builder.name = "SceneryBuilder"
	add_child(scenery_builder)
	scenery_builder.build_outdoor(root)

	npc_manager = NPCManager.new()
	npc_manager.name = "NPCManager"
	add_child(npc_manager)
	npc_manager.spawn_for_scenes(root, OUTDOOR_SCENE_IDS)

	_spawn_dock_inspectables(root)
	_spawn_plaza_inspectables(root)
	_spawn_gallery_portal(root)
	_spawn_outdoor_markers(root)

func build_interior(root: Node3D, interior_id: String) -> void:
	name = "InteriorWorldManager"
	interior_builder = InteriorBuilder.new()
	interior_builder.name = "InteriorBuilder"
	add_child(interior_builder)
	interior_builder.build(root, interior_id)

	npc_manager = NPCManager.new()
	npc_manager.name = "NPCManager"
	add_child(npc_manager)
	npc_manager.spawn_for_scenes(root, ["interior.pivot-gallery"])
	_spawn_interior_stations(root)
	_spawn_interior_exit(root)
	_spawn_interior_inspectables(root)
	_spawn_interior_markers(root)

func _spawn_dock_inspectables(root: Node3D) -> void:
	var board := WorldAdapter.get_interactable("int.quest-board.dock")
	if not board.is_empty():
		var node := InspectInteractable.new()
		node.name = "QuestBoardDock"
		node.setup_from_data(board, "巡检任务板\n\n第一步：和渡口的阿岚交谈。\n第二步：查看西侧地图碑。\n完成后领取巡检徽章，主元展厅东门才会开锁。")
		node.position = WorldAdapter.vec3(board.get("location", {}).get("position", [0, 0, 0]))
		root.add_child(node)

	var stele := WorldAdapter.get_interactable("int.map-stele.dock")
	if not stele.is_empty():
		var node := InspectInteractable.new()
		node.name = "MapSteleDock"
		node.setup_from_data(stele, "秩域地图碑\n\n南岸渡口在南。沿主路向北进入主元广场。\n广场西侧是主元展厅；东侧是可逆性观测区；\n北侧主路通往增广诊断区与秩核心。\n\n先看目标，再动手。", "inspect_map", QuestManager.Q00)
		node.position = WorldAdapter.vec3(stele.get("location", {}).get("position", [0, 0, 0]))
		root.add_child(node)

func _spawn_plaza_inspectables(root: Node3D) -> void:
	var obelisk := WorldAdapter.get_interactable("int.pivot-obelisk")
	if not obelisk.is_empty():
		var node := InspectInteractable.new()
		node.name = "PivotObelisk"
		node.setup_from_data(obelisk, "主元方尖碑\n\n碑身四面刻着同一个 3×4 矩阵。\n主元是行阶梯形中每一行第一个非零元所在的列。\n主元个数 = 矩阵的秩 r(A)。\n\n行变换不改变秩；先把矩阵化成行阶梯形，再数主元。")
		node.position = WorldAdapter.vec3(obelisk.get("location", {}).get("position", [0, 0, 0]))
		root.add_child(node)

	var signs := WorldAdapter.get_interactable("int.plaza-signs")
	if not signs.is_empty():
		var node := InspectInteractable.new()
		node.name = "PlazaSigns"
		node.setup_from_data(signs, "三向路标\n\n← 主元展厅：行变换与主元计数\n→ 可逆性观测区：核、像与信息损失\n↑ 秩核心：最终审计\n\n本竖切只开放渡口—广场—主元展厅。")
		node.position = WorldAdapter.vec3(signs.get("location", {}).get("position", [0, 0, 0]))
		root.add_child(node)

func _spawn_gallery_portal(root: Node3D) -> void:
	var portal := WorldAdapter.get_portal("portal.pivot-entry")
	if portal.is_empty():
		return
	var node := PortalInteractable.new()
	node.name = "PivotGalleryPortal"
	node.setup(portal, false, QuestManager.Q00)
	node.position = WorldAdapter.vec3(portal.get("from", {}).get("position", [0, 0, 0]))
	root.add_child(node)

func _spawn_interior_stations(root: Node3D) -> void:
	var rowop := WorldAdapter.get_activity("act.01.row-op-sort")
	var matrix := WorldAdapter.get_activity("act.02.echelon-console")
	if not rowop.is_empty():
		var node := StationInteractable.new()
		node.name = "RowOpStation"
		node.setup(rowop)
		node.position = WorldAdapter.vec3(WorldAdapter.get_interactable("int.rowop-cards").get("location", {}).get("position", [0, 0, 4]))
		root.add_child(node)
	if not matrix.is_empty():
		var node := StationInteractable.new()
		node.name = "MatrixStation"
		node.setup(matrix)
		node.position = WorldAdapter.vec3(WorldAdapter.get_interactable("int.matrix-console.gallery").get("location", {}).get("position", [-4, 0, -2]))
		root.add_child(node)

func _spawn_interior_exit(root: Node3D) -> void:
	var portal := WorldAdapter.get_portal("portal.pivot-exit")
	if portal.is_empty():
		return
	var node := PortalInteractable.new()
	node.name = "PivotGalleryExit"
	node.setup(portal, true)
	node.position = WorldAdapter.vec3(portal.get("from", {}).get("position", [11, 0, 0]))
	root.add_child(node)

func _spawn_interior_inspectables(root: Node3D) -> void:
	var wall := WorldAdapter.get_interactable("int.pivot-wall.gallery")
	if not wall.is_empty():
		var node := InspectInteractable.new()
		node.name = "PivotWall"
		node.setup_from_data(wall, "主元墙\n\n一个矩阵的行秩等于列秩。\n把矩阵化成行阶梯形后：\n非零行数 = 主元列数 = r(A)。\n\n主元列对应的原矩阵列，构成极大线性无关组。")
		node.position = WorldAdapter.vec3(wall.get("location", {}).get("position", [-9, 0, 5]))
		root.add_child(node)

func _spawn_outdoor_markers(root: Node3D) -> void:
	var alan := WorldAdapter.get_npc("npc.alan")
	if not alan.is_empty():
		_add_marker(root, "MarkerAlan", WorldAdapter.vec3(alan.get("location", {}).get("position", [0, 0, 0])) + Vector3(0, 1.95, 0), 0, "!")
	var portal := WorldAdapter.get_portal("portal.pivot-entry")
	if not portal.is_empty():
		_add_marker(root, "MarkerGallery", WorldAdapter.vec3(portal.get("from", {}).get("position", [0, 0, 0])) + Vector3(0, 4.1, 0), 1, "→")

func _spawn_interior_markers(root: Node3D) -> void:
	var cheng := WorldAdapter.get_npc("npc.cheng")
	if not cheng.is_empty():
		var base := WorldAdapter.vec3(cheng.get("location", {}).get("position", [0, 0, 0]))
		_add_marker(root, "MarkerCheng", base + Vector3(0, 1.95, 0), 2, "?")
		_add_marker(root, "MarkerSubmit", base + Vector3(1.2, 1.95, 0), 5, "✓")
	var rowop := WorldAdapter.get_interactable("int.rowop-cards")
	if not rowop.is_empty():
		_add_marker(root, "MarkerRowOp", WorldAdapter.vec3(rowop.get("location", {}).get("position", [0, 0, 4])) + Vector3(0, 1.3, 0), 3, "1")
	var matrix := WorldAdapter.get_interactable("int.matrix-console.gallery")
	if not matrix.is_empty():
		_add_marker(root, "MarkerMatrix", WorldAdapter.vec3(matrix.get("location", {}).get("position", [-4, 0, -2])) + Vector3(0, 1.3, 0), 4, "2")
	var exit_portal := WorldAdapter.get_portal("portal.pivot-exit")
	if not exit_portal.is_empty():
		_add_marker(root, "MarkerExit", WorldAdapter.vec3(exit_portal.get("from", {}).get("position", [11, 0, 0])) + Vector3(0, 2.1, 0), 6, "↩")

func _add_marker(root: Node3D, node_name: String, position_value: Vector3, phase: int, text: String) -> void:
	var marker := QuestMarker.new()
	marker.name = node_name
	marker.setup(phase, text)
	marker.position = position_value
	root.add_child(marker)
	markers.append(marker)
