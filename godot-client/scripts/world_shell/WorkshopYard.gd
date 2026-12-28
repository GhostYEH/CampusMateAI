class_name WorkshopYard
extends RefCounted
## WorkshopYard — island.workshop 的三组用途建筑与连廊。
## 只改工坊岛：装配车间（带天窗）、机器人测试区、水边仓库，
## 用货物庭院和连廊组织路线；设施锚点、街道宽度与桥头不动。

const TOP_Y := 3.54
const GEO := preload("res://scripts/world/Geo.gd")
const PAL := preload("res://scripts/world/Palette.gd")
const SURFACE := preload("res://scripts/world_shell/ShellSurfaceStyle.gd")

const ROOF := Color("#3F6E6A")
const ROOF_DARK := Color("#2F5551")
const PLASTER := Color("#D6CBB2")
const PLASTER_WARM := Color("#CBB99A")
const BRICK := Color("#9A6A50")
const BRICK_DARK := Color("#7C5440")
const TIMBER := Color("#6E4A2E")
const TIMBER_DARK := Color("#523622")
const METAL := Color("#333B42")
const METAL_LIGHT := Color("#5A646C")
const GLASS := Color("#A9D2D2")
const CONCRETE := Color("#9C9A90")
const ASPHALT := Color("#4B4F52")
const HAZARD := Color("#D9A63C")

const HALL := Vector2(222.0, 126.0)
const WAREHOUSE := Vector2(140.0, 114.0)
const TEST_YARD := Vector2(322.0, 168.0)
const COURTYARD := Vector2(252.0, 132.0)

# 预占位：在植被散布前登记，避免树种落进车间与仓库。
static func reserve(blockers: Array) -> void:
	blockers.append({"position": Vector3(HALL.x, TOP_Y, HALL.y), "radius": 20.0, "kind": "workshop-hall"})
	blockers.append({"position": Vector3(WAREHOUSE.x, TOP_Y, WAREHOUSE.y), "radius": 15.0, "kind": "workshop-warehouse"})
	blockers.append({"position": Vector3(TEST_YARD.x, TOP_Y, TEST_YARD.y), "radius": 16.0, "kind": "workshop-test"})
	blockers.append({"position": Vector3(COURTYARD.x, TOP_Y, COURTYARD.y), "radius": 12.0, "kind": "workshop-yard"})

static func build(root: Node3D, top_y: float, blockers: Array) -> void:
	_assembly_hall(root, top_y)
	_warehouse(root, top_y)
	_test_yard(root, top_y)
	_courtyard(root, top_y)
	_corridors(root, top_y)

# ——————————————————————————————————————————————
# 装配车间：30×16m 山墙厂房，南面朝主街，屋顶三条天窗
# ——————————————————————————————————————————————

static func _assembly_hall(root: Node3D, y: float) -> void:
	var c := Vector3(HALL.x, y, HALL.y)
	var w := 30.0
	var d := 16.0
	# 砖石勒脚 + 磨损压边
	_box(root, Vector3(w + 0.5, 1.35, d + 0.5), c + Vector3(0, 0.675, 0), BRICK, "HallPlinth")
	_box(root, Vector3(w + 0.6, 0.14, d + 0.6), c + Vector3(0, 1.38, 0), BRICK_DARK, "HallPlinthWear")
	# 墙身：护墙板 + 上部抹灰
	_box(root, Vector3(w, 3.2, d), c + Vector3(0, 2.9, 0), PLASTER_WARM, "HallBodyLow")
	_box(root, Vector3(w, 2.6, d), c + Vector3(0, 5.8, 0), PLASTER, "HallBodyHigh")
	# 木构立柱（四角 + 中段），略凸出墙面
	for sx in [-1.0, 1.0]:
		for sz in [-1.0, 1.0]:
			_box(root, Vector3(0.55, 7.0, 0.55), c + Vector3(sx * (w * 0.5 - 0.2), 3.5, sz * (d * 0.5 - 0.2)), TIMBER, "HallPostCorner")
	for sx in [-1.0, 1.0]:
		for i in 3:
			var x: float = c.x + sx * (w * 0.5 - 0.1)
			var z: float = c.z - d * 0.28 + float(i) * d * 0.28
			_box(root, Vector3(0.34, 6.4, 0.34), Vector3(x, y + 3.2, z), TIMBER, "HallPostSide")
	for sz in [-1.0, 1.0]:
		for i in 4:
			var z2: float = c.z + sz * (d * 0.5 - 0.1)
			var x2: float = c.x - w * 0.32 + float(i) * w * 0.21
			_box(root, Vector3(0.34, 6.4, 0.34), Vector3(x2, y + 3.2, z2), TIMBER, "HallPostFace")
	# 檐口压边
	_box(root, Vector3(w + 0.9, 0.32, d + 0.9), c + Vector3(0, 7.16, 0), TIMBER_DARK, "HallEave")
	# 山墙屋顶
	GEO.gable_roof(root, c, w, d, 3.8, 7.3, ROOF, ROOF_DARK, PLASTER, "x", "HallRoof")
	# 天窗：南坡三条连续玻璃带
	for i in 3:
		var dz: float = 2.6 + float(i) * 2.2
		var sky_y: float = 7.3 + 3.8 * (1.0 - dz / 8.0) + 0.08
		var lit := GEO.box_rot(root, Vector3(20.0, 0.16, 1.5), Vector3(c.x, y + sky_y, c.z + dz), Vector3(deg_to_rad(25.4), 0, 0), GLASS, "HallSkylight_%d" % i)
		if lit != null:
			lit.material_override = PAL.material(Color("#7FA6B4"))
	# 南面推拉大门：金属门框 + 深色门扇 + 警示条
	var door_z: float = c.z + d * 0.5 + 0.06
	_box(root, Vector3(7.2, 5.8, 0.34), Vector3(c.x, y + 2.9, door_z), METAL, "HallDoorFrame")
	_box(root, Vector3(6.4, 5.2, 0.16), Vector3(c.x, y + 2.66, door_z + 0.18), Color("#2C3338"), "HallDoorLeaf")
	for i in 3:
		_box(root, Vector3(0.22, 5.0, 0.05), Vector3(c.x - 2.2 + float(i) * 2.2, y + 2.6, door_z + 0.28), METAL_LIGHT, "HallDoorSeam")
	_box(root, Vector3(6.6, 0.22, 0.3), Vector3(c.x, y + 5.62, door_z + 0.16), HAZARD, "HallDoorHeader")
	# 大门雨棚
	_box(root, Vector3(8.4, 0.2, 2.6), Vector3(c.x, y + 6.2, door_z + 1.3), ROOF_DARK, "HallDoorCanopy")
	for sx in [-1.0, 1.0]:
		_box(root, Vector3(0.16, 6.0, 0.16), Vector3(c.x + sx * 3.8, y + 3.0, door_z + 2.3), TIMBER, "HallCanopyPost")
	# 窗：南面四扇、北面四扇、两端山墙各两扇
	for i in 4:
		var wx: float = c.x - 10.8 + float(i) * 7.2
		_window(root, Vector3(wx, y + 5.0, door_z + 0.02), 2.4, 1.8, 0.0, "HallWindowS_%d" % i)
		_window(root, Vector3(wx, y + 5.0, c.z - d * 0.5 - 0.02), 2.4, 1.8, 180.0, "HallWindowN_%d" % i)
	for i in 2:
		var wz: float = c.z - 3.0 + float(i) * 6.0
		_window(root, Vector3(c.x - w * 0.5 - 0.02, y + 5.2, wz), 2.0, 1.6, -90.0, "HallWindowW_%d" % i)
		_window(root, Vector3(c.x + w * 0.5 + 0.02, y + 5.2, wz), 2.0, 1.6, 90.0, "HallWindowE_%d" % i)
	# 屋脊通风器与烟囱
	for i in 3:
		_box(root, Vector3(1.6, 0.7, 1.0), Vector3(c.x - 8.0 + float(i) * 8.0, y + 11.35, c.z), METAL_LIGHT, "HallRidgeVent")
	_box(root, Vector3(1.5, 4.2, 1.5), Vector3(c.x + 12.4, y + 9.4, c.z - 5.6), METAL, "HallChimney")
	_box(root, Vector3(1.9, 0.3, 1.9), Vector3(c.x + 12.4, y + 11.55, c.z - 5.6), METAL_LIGHT, "HallChimneyCap")
	# 西山墙徽标：金属齿环
	var ring := GEO.torus(root, 1.05, 1.35, Vector3(c.x - w * 0.5 - 0.16, y + 9.0, c.z), PAL.gold(), "HallGearRing", 18)
	if ring != null:
		ring.rotation = Vector3(0, deg_to_rad(90), 0)
	# 门前铺装
	var apron := GEO.box(root, Vector3(12.0, 0.08, 7.0), Vector3(c.x, y + 0.05, c.z + d * 0.5 + 3.6), PAL.stone_dark(), "HallApron", false)
	if apron != null:
		apron.material_override = SURFACE.paving_material(PAL.stone_dark())
		apron.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	# 整体碰撞
	GEO.add_box_collision(root, Vector3(w, 7.3, d), c + Vector3(0, 3.65, 0), 0.0, "HallCollision")

# ——————————————————————————————————————————————
# 水边仓库：12×28m 坡顶长仓，西面装卸站台
# ——————————————————————————————————————————————

static func _warehouse(root: Node3D, y: float) -> void:
	var c := Vector3(WAREHOUSE.x, y, WAREHOUSE.y)
	var w := 12.0
	var d := 28.0
	_box(root, Vector3(w + 0.4, 1.0, d + 0.4), c + Vector3(0, 0.5, 0), BRICK, "StorePlinth")
	_box(root, Vector3(w + 0.5, 0.12, d + 0.5), c + Vector3(0, 1.02, 0), BRICK_DARK, "StorePlinthWear")
	_box(root, Vector3(w, 4.2, d), c + Vector3(0, 3.1, 0), PLASTER, "StoreBody")
	# 竖向木柱分仓
	for i in 5:
		var z: float = c.z - d * 0.5 + 2.0 + float(i) * 6.0
		for sx in [-1.0, 1.0]:
			_box(root, Vector3(0.3, 4.4, 0.3), Vector3(c.x + sx * (w * 0.5 - 0.05), y + 3.1, z), TIMBER, "StorePost")
	_box(root, Vector3(w + 0.8, 0.28, d + 0.8), c + Vector3(0, 5.2, 0), TIMBER_DARK, "StoreEave")
	GEO.gable_roof(root, c, w, d, 2.8, 5.3, ROOF, ROOF_DARK, PLASTER_WARM, "z", "StoreRoof")
	# 西面装卸站台（朝水一侧）
	var dock_x: float = c.x - w * 0.5 - 1.7
	_box(root, Vector3(3.4, 1.05, 12.0), Vector3(dock_x, y + 0.52, c.z), CONCRETE, "StoreDock")
	_box(root, Vector3(3.5, 0.12, 12.1), Vector3(dock_x, y + 1.06, c.z), Color("#B5B2A6"), "StoreDockTop")
	_box(root, Vector3(3.0, 0.5, 12.0), Vector3(dock_x + 0.2, y + 0.26, c.z), Color("#8A887E"), "StoreDockFace")
	# 坡道
	GEO.box_rot(root, Vector3(3.2, 0.24, 5.0), Vector3(dock_x, y + 0.62, c.z + 8.4), Vector3(deg_to_rad(13.0), 0, 0), CONCRETE, "StoreDockRamp")
	for sx in [-1.0, 1.0]:
		GEO.box_rot(root, Vector3(0.16, 0.5, 5.0), Vector3(dock_x + sx * 1.6, y + 0.86, c.z + 8.4), Vector3(deg_to_rad(13.0), 0, 0), Color("#8A887E"), "StoreRampCurb")
	# 两个卷帘门
	for i in 2:
		var z2: float = c.z - 6.0 + float(i) * 12.0
		_box(root, Vector3(0.3, 3.8, 4.4), Vector3(c.x - w * 0.5 - 0.08, y + 2.9, z2), METAL, "StoreDoorFrame")
		_box(root, Vector3(0.1, 3.5, 3.9), Vector3(c.x - w * 0.5 - 0.22, y + 2.75, z2), Color("#3A4248"), "StoreDoorLeaf")
		for k in 6:
			_box(root, Vector3(0.04, 0.1, 3.8), Vector3(c.x - w * 0.5 - 0.28, y + 1.3 + float(k) * 0.5, z2), METAL_LIGHT, "StoreDoorSlat")
		_box(root, Vector3(0.5, 0.3, 4.8), Vector3(c.x - w * 0.5 - 0.2, y + 4.9, z2), HAZARD, "StoreDoorLintel")
	# 东面高窗
	for i in 3:
		_window(root, Vector3(c.x + w * 0.5 + 0.02, y + 3.6, c.z - 8.0 + float(i) * 8.0), 1.8, 1.4, 90.0, "StoreWindow_%d" % i)
	# 仓库东侧人员门 + 接西街的连廊
	_box(root, Vector3(0.24, 2.3, 1.4), Vector3(c.x + w * 0.5 + 0.06, y + 1.15, c.z), METAL, "StoreSideDoor")
	_box(root, Vector3(0.06, 2.1, 1.2), Vector3(c.x + w * 0.5 + 0.2, y + 1.05, c.z), Color("#3A4248"), "StoreSideDoorLeaf")
	# 屋顶通风帽
	for i in 3:
		GEO.cylinder(root, 0.55, 0.62, 1.1, Vector3(c.x, y + 8.35, c.z - 8.0 + float(i) * 8.0), METAL_LIGHT, "StoreVent", 8, false)
	# 站台货箱
	for i in 5:
		var z3: float = c.z - 4.6 + float(i) * 2.3
		_crate(root, Vector3(dock_x + 0.4 + (0.6 if i % 2 == 1 else 0.0), y + 1.12, z3), 1.0 + 0.15 * float(i % 3), 0.0)
	GEO.add_box_collision(root, Vector3(w, 5.3, d), c + Vector3(0, 2.65, 0), 0.0, "StoreCollision")
	GEO.add_box_collision(root, Vector3(3.4, 1.1, 12.0), Vector3(dock_x, y + 0.55, c.z), 0.0, "StoreDockCollision")

# ——————————————————————————————————————————————
# 机器人测试区：围栏、龙门架、低矮测试道、控制间
# ——————————————————————————————————————————————

static func _test_yard(root: Node3D, y: float) -> void:
	var c := Vector3(TEST_YARD.x, y, TEST_YARD.y)
	var w := 30.0
	var d := 22.0
	# 场地垫层
	var pad := GEO.box(root, Vector3(w, 0.08, d), c + Vector3(0, 0.04, 0), ASPHALT, "TestPad", false)
	if pad != null:
		pad.material_override = SURFACE.paving_material(ASPHALT)
		pad.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	# 围栏（西侧留门）
	_fence_line(root, Vector3(c.x, y, c.z - d * 0.5), Vector3(c.x + w * 0.5, y, c.z - d * 0.5), "TestFenceN")
	_fence_line(root, Vector3(c.x + w * 0.5, y, c.z - d * 0.5), Vector3(c.x + w * 0.5, y, c.z + d * 0.5), "TestFenceE")
	_fence_line(root, Vector3(c.x + w * 0.5, y, c.z + d * 0.5), Vector3(c.x - w * 0.5, y, c.z + d * 0.5), "TestFenceS")
	_fence_line(root, Vector3(c.x - w * 0.5, y, c.z - d * 0.5), Vector3(c.x - w * 0.5, y, c.z - 4.0), "TestFenceW1")
	_fence_line(root, Vector3(c.x - w * 0.5, y, c.z + 4.0), Vector3(c.x - w * 0.5, y, c.z + d * 0.5), "TestFenceW2")
	# 龙门架
	for sx in [-1.0, 1.0]:
		_box(root, Vector3(0.55, 9.0, 0.55), Vector3(c.x + sx * 10.0, y + 4.5, c.z - 6.0), METAL, "GantryPost")
		GEO.add_box_collision(root, Vector3(0.7, 9.0, 0.7), Vector3(c.x + sx * 10.0, y + 4.5, c.z - 6.0), 0.0, "GantryPostCollision")
	_box(root, Vector3(21.4, 0.7, 0.8), Vector3(c.x, y + 9.3, c.z - 6.0), METAL_LIGHT, "GantryBeam")
	_box(root, Vector3(1.2, 1.0, 1.4), Vector3(c.x - 3.0, y + 8.5, c.z - 6.0), HAZARD, "GantryHoist")
	# 测试道：深色带 + 双黄线 + 箭头
	var lane := GEO.box(root, Vector3(18.0, 0.06, 6.0), Vector3(c.x, y + 0.11, c.z + 4.0), Color("#34393C"), "TestLane", false)
	if lane != null:
		lane.material_override = PAL.material(Color("#34393C"))
	for sx in [-1.0, 1.0]:
		_box(root, Vector3(18.0, 0.02, 0.12), Vector3(c.x, y + 0.15, c.z + 4.0 + sx * 2.6), HAZARD, "TestLaneLine")
	for i in 3:
		_box(root, Vector3(0.12, 0.02, 2.2), Vector3(c.x - 6.0 + float(i) * 6.0, y + 0.16, c.z + 4.0), HAZARD, "TestLaneTick")
	# 控制间
	var shed := Vector3(c.x + 10.0, y, c.z + 7.0)
	_box(root, Vector3(5.0, 0.5, 4.0), shed + Vector3(0, 0.25, 0), CONCRETE, "TestShedPlinth")
	_box(root, Vector3(4.8, 2.8, 3.8), shed + Vector3(0, 1.9, 0), PLASTER_WARM, "TestShedBody")
	_box(root, Vector3(5.4, 0.24, 4.4), shed + Vector3(0, 3.4, 0), ROOF_DARK, "TestShedRoof")
	_window(root, shed + Vector3(0, 2.1, 1.92), 2.2, 1.1, 0.0, "TestShedWindow")
	_box(root, Vector3(0.9, 2.0, 0.12), shed + Vector3(-1.6, 1.0, 1.94), METAL, "TestShedDoor")
	GEO.add_box_collision(root, Vector3(4.8, 2.9, 3.8), shed + Vector3(0, 1.95, 0), 0.0, "TestShedCollision")
	# 三个待测机器人
	var robots := [
		[Vector3(c.x - 5.0, y, c.z + 3.0), Color("#D9A63C"), 0.25],
		[Vector3(c.x + 1.0, y, c.z + 5.2), Color("#5FA3A0"), -0.4],
		[Vector3(c.x + 6.2, y, c.z + 2.4), Color("#C46B4C"), 0.9],
	]
	for index in robots.size():
		var entry: Array = robots[index]
		_robot(root, entry[0], entry[1], float(entry[2]), index)
	# 龙门架下的料箱
	for i in 4:
		_crate(root, Vector3(c.x - 8.0 + float(i) * 2.4, y + 0.55, c.z - 9.6), 0.9, 0.2 * float(i))

static func _robot(root: Node3D, base: Vector3, color: Color, yaw: float, index: int) -> void:
	var holder := Node3D.new()
	holder.name = "TestRobot_%d" % index
	holder.position = base
	holder.rotation.y = yaw
	root.add_child(holder)
	_box(holder, Vector3(1.0, 0.7, 0.8), Vector3(0, 0.62, 0), color, "RobotBody")
	_box(holder, Vector3(0.7, 0.4, 0.55), Vector3(0, 1.15, 0), METAL, "RobotHead")
	_box(holder, Vector3(0.18, 0.12, 0.06), Vector3(-0.18, 1.2, 0.29), Color("#E8F2EE"), "RobotEyeL")
	_box(holder, Vector3(0.18, 0.12, 0.06), Vector3(0.18, 1.2, 0.29), Color("#E8F2EE"), "RobotEyeR")
	for sx in [-1.0, 1.0]:
		GEO.cylinder(holder, 0.2, 0.2, 0.16, Vector3(sx * 0.42, 0.2, 0), METAL, "RobotWheel", 10, false)
	_box(holder, Vector3(0.1, 0.45, 0.1), Vector3(0.3, 1.55, 0), METAL_LIGHT, "RobotAntenna")

# ——————————————————————————————————————————————
# 货物庭院：车间东侧的装卸院子
# ——————————————————————————————————————————————

static func _courtyard(root: Node3D, y: float) -> void:
	var c := Vector3(COURTYARD.x, y, COURTYARD.y)
	var pad := GEO.box(root, Vector3(22.0, 0.07, 14.0), c + Vector3(0, 0.05, 0), PAL.stone_dark(), "CargoPad", false)
	if pad != null:
		pad.material_override = SURFACE.paving_material(PAL.stone_dark())
		pad.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	# 货箱堆场
	var crates := [
		[Vector3(c.x - 7.0, y + 0.6, c.z - 4.0), 1.1, 0.1],
		[Vector3(c.x - 4.6, y + 0.6, c.z - 4.2), 1.0, -0.2],
		[Vector3(c.x - 7.0, y + 1.8, c.z - 4.0), 0.85, 0.3],
		[Vector3(c.x + 5.5, y + 0.6, c.z + 3.6), 1.15, 0.0],
		[Vector3(c.x + 7.8, y + 0.6, c.z + 2.8), 0.95, 0.4],
		[Vector3(c.x + 0.5, y + 0.6, c.z + 5.0), 1.0, -0.3],
	]
	for entry in crates:
		_crate(root, entry[0], float(entry[1]), float(entry[2]))
	# 小型吊臂
	_box(root, Vector3(0.4, 5.2, 0.4), Vector3(c.x + 9.0, y + 2.6, c.z - 5.0), METAL, "YardCranePost")
	_box(root, Vector3(0.32, 0.32, 7.0), Vector3(c.x + 9.0, y + 5.0, c.z - 1.6), HAZARD, "YardCraneJib")
	_box(root, Vector3(0.08, 2.4, 0.08), Vector3(c.x + 9.0, y + 3.8, c.z + 1.6), METAL_LIGHT, "YardCraneCable")
	# 手推车
	_box(root, Vector3(1.2, 0.5, 0.7), Vector3(c.x - 1.0, y + 0.4, c.z - 5.4), TIMBER, "YardCart")
	for sx in [-1.0, 1.0]:
		GEO.cylinder(root, 0.28, 0.28, 0.1, Vector3(c.x - 1.0 + sx * 0.5, y + 0.28, c.z - 5.75), TIMBER_DARK, "YardCartWheel", 10, false)

# ——————————————————————————————————————————————
# 连廊：车间南廊 + 仓库侧廊
# ——————————————————————————————————————————————

static func _corridors(root: Node3D, y: float) -> void:
	# 车间东侧街边连廊，通向货物庭院
	var hall := Vector3(HALL.x, y, HALL.y)
	_box(root, Vector3(16.0, 0.22, 3.0), Vector3(hall.x + 23.0, y + 4.2, hall.z - 6.0), ROOF_DARK, "HallWalkRoof")
	for i in 4:
		_box(root, Vector3(0.2, 4.05, 0.2), Vector3(hall.x + 16.0 + float(i) * 4.6, y + 2.02, hall.z - 4.8), TIMBER, "HallWalkPost")
	# 仓库东侧连廊，接西街（人行门）
	var store := Vector3(WAREHOUSE.x, y, WAREHOUSE.y)
	_box(root, Vector3(9.0, 0.2, 3.4), Vector3(store.x + 6.0 + 3.0, y + 3.55, store.z), ROOF_DARK, "StoreWalkRoof")
	for i in 3:
		_box(root, Vector3(0.18, 3.4, 0.18), Vector3(store.x + 6.4 + float(i) * 3.0, y + 1.7, store.z + 1.4), TIMBER, "StoreWalkPost")

# ——————————————————————————————————————————————
# 通用件
# ——————————————————————————————————————————————

static func _box(root: Node3D, size: Vector3, pos: Vector3, color: Color, node_name: String, collide: bool = false) -> MeshInstance3D:
	var node := GEO.box(root, size, pos, color, node_name, collide)
	if node != null and maxf(size.x, maxf(size.y, size.z)) < 3.0:
		node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return node

static func _window(root: Node3D, pos: Vector3, w: float, h: float, yaw_deg: float, node_name: String) -> void:
	var yaw := deg_to_rad(yaw_deg)
	var normal := Vector3(sin(yaw), 0, cos(yaw))
	# 深色窗洞内衬 + 内凹玻璃 + 金属窗棂
	var reveal := GEO.box(root, Vector3(w + 0.34, h + 0.34, 0.14), pos, METAL, node_name + "Reveal", false, yaw)
	if reveal != null:
		reveal.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var glass := GEO.box(root, Vector3(w, h, 0.05), pos + normal * 0.07, GLASS, node_name + "Glass", false, yaw)
	if glass != null:
		glass.material_override = PAL.material(GLASS)
		glass.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_box(root, Vector3(0.07, h, 0.06), pos + normal * 0.11, METAL_LIGHT, node_name + "MullionV")
	_box(root, Vector3(w, 0.07, 0.06), pos + normal * 0.11, METAL_LIGHT, node_name + "MullionH")

static func _crate(root: Node3D, pos: Vector3, size: float, yaw: float) -> void:
	var s := Vector3(size, size * 0.85, size * 0.9)
	_box(root, s, pos, TIMBER, "CargoCrate", false)
	_box(root, Vector3(s.x + 0.04, 0.12, s.z + 0.04), pos + Vector3(0, s.y * 0.28, 0), TIMBER_DARK, "CargoCrateBand")
	_box(root, Vector3(s.x + 0.04, 0.12, s.z + 0.04), pos + Vector3(0, -s.y * 0.28, 0), TIMBER_DARK, "CargoCrateBand")

static func _fence_line(root: Node3D, a: Vector3, b: Vector3, node_name: String) -> void:
	var length := a.distance_to(b)
	var count := maxi(2, int(ceil(length / 3.0)))
	for i in count + 1:
		var p := a.lerp(b, float(i) / float(count))
		_box(root, Vector3(0.12, 1.7, 0.12), p + Vector3(0, 0.85, 0), METAL, node_name + "Post")
	for h in [0.55, 1.35]:
		var mid := (a + b) * 0.5
		var yaw := atan2(b.x - a.x, b.z - a.z)
		var rail := GEO.box(root, Vector3(0.08, 0.08, length), mid + Vector3(0, h, 0), METAL_LIGHT, node_name + "Rail", false, yaw)
		if rail != null:
			rail.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
