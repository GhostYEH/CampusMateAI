class_name BuildingLoader
extends Node3D
## BuildingLoader — 户外建筑外壳、广场地标与真实 GLB 资产摆放。
## 建筑内部是独立 Scene，不在这里拼成一个固定矩形舞台。

var _assets: AssetLoader
var _font: Font

func build_outdoor(root: Node3D, building_ids: Array) -> void:
	_font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
	_assets = AssetLoader.new()
	_assets.name = "AssetLoader"
	add_child(_assets)
	for building_id in building_ids:
		var building := WorldAdapter.get_building(str(building_id))
		if building.is_empty():
			continue
		match str(building_id):
			"building.dock-kiosk":
				_build_dock_kiosk(root, building)
			"building.pivot-gallery":
				_build_pivot_gallery(root, building)
			_:
				_build_generic_shell(root, building)
	_build_plaza_landmark(root)
	_build_plaza_signs(root)

func _build_dock_kiosk(root: Node3D, building: Dictionary) -> void:
	var fp: Dictionary = building.get("footprint", {})
	var rect := WorldAdapter.bounds_rect(fp)
	var w := rect.size.x
	var d := rect.size.y
	var cx := rect.position.x + w * 0.5
	var cz := rect.position.y + d * 0.5
	var h := float(building.get("height", 4.5))

	# 木石混合的渡口平台：石基、木甲板、短柱与柜台。
	Geo.box(root, Vector3(w + 0.8, 0.16, d + 0.8), Vector3(cx, 0.08, cz), Palette.stone_dark(), "DockKioskPlinth", false)
	Geo.box(root, Vector3(w, 0.22, d), Vector3(cx, 0.20, cz), Palette.stone(), "DockKioskFloor", false)
	for i in 6:
		Geo.box(root, Vector3(w - 0.5, 0.035, 0.12), Vector3(cx, 0.325, cz - d * 0.5 + 0.55 + i * 0.95), Palette.wood(), "DockDeckPlank", false)

	for sx in [-1.0, 1.0]:
		for sz in [-1.0, 1.0]:
			Geo.box(root, Vector3(0.30, h, 0.30), Vector3(cx + sx * (w * 0.5 - 0.35), h * 0.5 + 0.24, cz + sz * (d * 0.5 - 0.35)), Palette.wood_dark(), "DockPost", true)
			Geo.box(root, Vector3(0.42, 0.20, 0.42), Vector3(cx + sx * (w * 0.5 - 0.35), 0.36, cz + sz * (d * 0.5 - 0.35)), Palette.stone(), "DockPostBase", false)

	# 北侧背墙与窗，给“巡检亭”一个真正的室内外边界。
	Geo.box(root, Vector3(w - 1.1, 2.9, 0.26), Vector3(cx, 1.75, cz - d * 0.5 + 0.22), Palette.ivory(), "DockBackWall", true)
	Geo.box_emissive(root, Vector3(3.0, 1.15, 0.06), Vector3(cx, 2.55, cz - d * 0.5 + 0.37), Palette.teal_light(), Palette.teal(), "DockBackWindow", 0.0)
	for x in [-1.6, 0.0, 1.6]:
		Geo.box(root, Vector3(0.10, 1.35, 0.12), Vector3(cx + x, 2.55, cz - d * 0.5 + 0.42), Palette.gold(), "DockWindowMullion", false)
	Geo.box(root, Vector3(w - 0.8, 0.22, 0.22), Vector3(cx, 3.25, cz - d * 0.5 + 0.24), Palette.teal(), "DockBackBeam", false)

	# 两侧半墙，保留正面开口。
	for side in [-1.0, 1.0]:
		Geo.box(root, Vector3(0.26, 1.15, d - 1.3), Vector3(cx + side * (w * 0.5 - 0.25), 0.95, cz), Palette.ivory(), "DockSideWall", true)
		Geo.box(root, Vector3(0.32, 0.18, d - 1.1), Vector3(cx + side * (w * 0.5 - 0.25), 1.58, cz), Palette.teal(), "DockSideRail", false)

	# 正面柜台与遮阳檐。
	Geo.box(root, Vector3(w - 1.2, 1.05, 0.55), Vector3(cx, 0.95, cz + d * 0.5 - 0.32), Palette.teal(), "DockCounter", true)
	Geo.box(root, Vector3(w - 0.95, 0.12, 0.78), Vector3(cx, 1.54, cz + d * 0.5 - 0.32), Palette.ivory_light(), "DockCounterTop", false)
	Geo.box(root, Vector3(w - 1.4, 0.10, 0.12), Vector3(cx, 0.55, cz + d * 0.5 - 0.62), Palette.gold(), "DockCounterBand", false)
	Geo.box_rot(root, Vector3(w - 0.4, 0.15, 1.55), Vector3(cx, 3.25, cz + d * 0.5 - 1.05), Vector3(deg_to_rad(-12.0), 0.0, 0.0), Palette.roof_teal(), "DockAwning", false)
	Geo.box(root, Vector3(w - 0.4, 0.12, 0.12), Vector3(cx, 3.10, cz + d * 0.5 - 0.28), Palette.gold(), "DockAwningTrim", false)

	# 青绿双坡屋顶与山墙。
	Geo.gable_roof(root, Vector3(cx, 0.0, cz), w + 2.2, d + 1.8, 2.0, h + 0.18, Palette.roof_teal(), Palette.gold(), Palette.ivory_light(), "z", "DockRoof")
	# 南侧山墙的圆形渡口徽记。
	Geo.torus(root, 0.42, 0.54, Vector3(cx, h + 1.15, cz + d * 0.5 + 0.52), Palette.gold(), "DockEmblemRing", 20)
	var emblem := MeshInstance3D.new()
	emblem.name = "DockEmblemCore"
	var emblem_mesh := CylinderMesh.new()
	emblem_mesh.top_radius = 0.40
	emblem_mesh.bottom_radius = 0.40
	emblem_mesh.height = 0.10
	emblem_mesh.radial_segments = 18
	emblem.mesh = emblem_mesh
	emblem.position = Vector3(cx, h + 1.15, cz + d * 0.5 + 0.55)
	emblem.rotation_degrees.x = 90.0
	emblem.material_override = Palette.material(Palette.teal_dark())
	root.add_child(emblem)

	# 真实套件资产：后墙拱门、屏幕、座椅、货箱与盆栽。
	_assets.spawn("env.arch-01", root, Vector3(cx, 0.24, cz - d * 0.5 + 0.30), 0.0, 1.30, false)
	_assets.spawn("eq.display-screen-01", root, Vector3(cx, 2.25, cz + d * 0.5 - 0.38), 180.0, 0.72, false)
	_assets.spawn("furn.chair-02", root, Vector3(cx + 1.9, 0.32, cz + d * 0.5 + 0.75), 15.0, 1.0, false)
	_assets.spawn("deco.container-02", root, Vector3(cx - 2.8, 0.32, cz + d * 0.5 + 0.35), 0.0, 1.05, false)
	_assets.spawn("deco.container-01", root, Vector3(cx + 3.2, 0.32, cz + d * 0.5 + 0.55), -12.0, 0.95, false)
	_assets.spawn("deco.plant-01", root, Vector3(cx - w * 0.5 + 0.55, 0.30, cz + d * 0.5 + 0.25), 0.0, 1.1, false)
	_assets.spawn("deco.plant-01", root, Vector3(cx + w * 0.5 - 0.55, 0.30, cz + d * 0.5 + 0.25), 0.0, 1.1, false)
	for stool_x in [-1.25, 0.0, 1.25]:
		_assets.spawn("furn.stool-01", root, Vector3(cx + stool_x, 0.30, cz + d * 0.5 + 1.15), 0.0, 0.9, false)
	if _font != null:
		Geo.label(root, "南岸巡检亭", Vector3(cx, h + 0.72, cz + d * 0.5 + 1.18), Palette.ink(), _font, 52, 0.010, 0.0, true)

func _build_pivot_gallery(root: Node3D, building: Dictionary) -> void:
	var fp: Dictionary = building.get("footprint", {})
	var rect := WorldAdapter.bounds_rect(fp)
	var w := rect.size.x
	var d := rect.size.y
	var cx := rect.position.x + w * 0.5
	var cz := rect.position.y + d * 0.5
	var h := float(building.get("height", 8.5))
	var wall_t := 0.45
	var door_z := 6.0
	var door_half := 1.8

	Geo.box(root, Vector3(w, 0.30, d), Vector3(cx, 0.15, cz), Palette.ivory(), "GalleryFloor", false)
	Geo.box(root, Vector3(w + 1.2, 0.12, d + 1.2), Vector3(cx, 0.05, cz), Palette.stone_dark(), "GalleryPlinth", false)

	# 南/北/西墙；东墙留真实门洞。
	Geo.box(root, Vector3(w, h, wall_t), Vector3(cx, h * 0.5 + 0.3, cz - d * 0.5), Palette.ivory(), "GallerySouthWall", true)
	Geo.box(root, Vector3(w, h, wall_t), Vector3(cx, h * 0.5 + 0.3, cz + d * 0.5), Palette.ivory(), "GalleryNorthWall", true)
	Geo.box(root, Vector3(wall_t, h, d), Vector3(cx - w * 0.5, h * 0.5 + 0.3, cz), Palette.ivory(), "GalleryWestWall", true)
	Geo.box(root, Vector3(wall_t, h, door_z - door_half - (cz - d * 0.5)), Vector3(cx + w * 0.5, h * 0.5 + 0.3, (cz - d * 0.5 + door_z - door_half) * 0.5), Palette.ivory(), "GalleryEastWallSouth", true)
	Geo.box(root, Vector3(wall_t, h, (cz + d * 0.5) - (door_z + door_half)), Vector3(cx + w * 0.5, h * 0.5 + 0.3, (door_z + door_half + cz + d * 0.5) * 0.5), Palette.ivory(), "GalleryEastWallNorth", true)
	Geo.box(root, Vector3(wall_t, h - 4.6, door_half * 2.0), Vector3(cx + w * 0.5, 4.6 + (h - 4.6) * 0.5 + 0.3, door_z), Palette.ivory(), "GalleryDoorLintel", true)

	# 墙裙、檐口和竖向壁柱，让长立面不再是一整块白墙。
	Geo.box(root, Vector3(w + 0.3, 0.55, 0.16), Vector3(cx, 0.80, cz - d * 0.5 - 0.28), Palette.teal_dark(), "GalleryBaseBandS", false)
	Geo.box(root, Vector3(w + 0.3, 0.55, 0.16), Vector3(cx, 0.80, cz + d * 0.5 + 0.28), Palette.teal_dark(), "GalleryBaseBandN", false)
	Geo.box(root, Vector3(w + 0.35, 0.18, 0.22), Vector3(cx, h + 0.25, cz - d * 0.5 - 0.32), Palette.gold(), "GalleryCorniceS", false)
	Geo.box(root, Vector3(w + 0.35, 0.18, 0.22), Vector3(cx, h + 0.25, cz + d * 0.5 + 0.32), Palette.gold(), "GalleryCorniceN", false)
	for px in [-44.0, -39.5, -35.0, -30.5, -26.0, -23.0]:
		Geo.box(root, Vector3(0.50, h - 1.2, 0.24), Vector3(px, h * 0.5 + 0.55, cz - d * 0.5 - 0.32), Palette.ivory_light(), "GalleryPilasterS", false)
		Geo.box(root, Vector3(0.66, 0.26, 0.38), Vector3(px, 1.12, cz - d * 0.5 - 0.36), Palette.gold(), "GalleryPilasterBase", false)
		Geo.box(root, Vector3(0.66, 0.22, 0.38), Vector3(px, h - 0.15, cz - d * 0.5 - 0.36), Palette.gold(), "GalleryPilasterCap", false)
	for pz in [-1.8, 2.0, 10.0, 13.8]:
		Geo.box(root, Vector3(0.24, h - 1.2, 0.50), Vector3(cx + w * 0.5 + 0.32, h * 0.5 + 0.55, pz), Palette.ivory_light(), "GalleryPilasterE", false)
		Geo.box(root, Vector3(0.38, 0.26, 0.66), Vector3(cx + w * 0.5 + 0.36, 1.12, pz), Palette.gold(), "GalleryPilasterBaseE", false)
		Geo.box(root, Vector3(0.38, 0.22, 0.66), Vector3(cx + w * 0.5 + 0.36, h - 0.15, pz), Palette.gold(), "GalleryPilasterCapE", false)

	# 青绿双坡屋顶，屋脊沿东西方向；东山墙正对入口。
	Geo.gable_roof(root, Vector3(cx, 0.0, cz), w + 1.4, d + 1.4, 3.4, h + 0.32, Palette.roof_teal(), Palette.gold(), Palette.ivory_light(), "x", "GalleryRoof")
	# 东山墙圆形徽记，像一枚被放大的主元。
	Geo.torus(root, 0.75, 0.92, Vector3(cx + w * 0.5 + 0.30, h + 1.95, door_z), Palette.gold(), "GalleryGableRing", 24)
	var gable_emblem := MeshInstance3D.new()
	gable_emblem.name = "GalleryGableEmblem"
	var emblem_mesh := CylinderMesh.new()
	emblem_mesh.top_radius = 0.72
	emblem_mesh.bottom_radius = 0.72
	emblem_mesh.height = 0.10
	emblem_mesh.radial_segments = 24
	gable_emblem.mesh = emblem_mesh
	gable_emblem.position = Vector3(cx + w * 0.5 + 0.33, h + 1.95, door_z)
	gable_emblem.rotation_degrees.z = 90.0
	gable_emblem.material_override = Palette.material(Palette.teal_dark())
	root.add_child(gable_emblem)

	# 东门真实入口：拱门 + 两扇门 + 发光门洞。
	_assets.spawn("env.arch-01", root, Vector3(cx + w * 0.5 - 0.05, 0.3, door_z), 90.0, 1.65, false)
	_assets.spawn("env.door-01", root, Vector3(cx + w * 0.5 + 0.02, 0.3, door_z - 1.0), 180.0, 1.20, false)
	_assets.spawn("env.door-01", root, Vector3(cx + w * 0.5 + 0.02, 0.3, door_z + 1.0), 0.0, 1.20, false)
	Geo.box_emissive(root, Vector3(0.10, 3.6, 3.1), Vector3(cx + w * 0.5 - 0.02, 2.2, door_z), Palette.teal_light(), Palette.teal(), "GalleryDoorGlow", 90.0)
	Geo.box(root, Vector3(0.22, 0.24, 4.6), Vector3(cx + w * 0.5 + 0.30, 4.55, door_z), Palette.gold(), "GalleryDoorHeader", false)
	Geo.box(root, Vector3(0.30, 0.30, 7.2), Vector3(cx + w * 0.5 + 0.28, 0.36, door_z), Palette.stone_dark(), "GalleryDoorThreshold", false)
	# 入口前的三级浅石阶，视觉上把广场和门厅连起来。
	for step in 3:
		Geo.box(root, Vector3(1.0, 0.06, 5.4), Vector3(cx + w * 0.5 + 1.0 + step * 1.0, 0.12 - step * 0.02, door_z), Palette.stone(), "GalleryStep_%d" % step, false)

	# 东立面高窗与两侧青绿壁灯。
	for wz in [0.4, 11.6]:
		Geo.box_emissive(root, Vector3(0.08, 3.0, 1.35), Vector3(cx + w * 0.5 + 0.28, 5.2, wz), Palette.teal_light(), Palette.teal(), "GalleryEastWindow", 0.0)
		Geo.box(root, Vector3(0.14, 3.4, 0.14), Vector3(cx + w * 0.5 + 0.34, 5.2, wz - 0.80), Palette.gold(), "GalleryEastWindowFrame", false)
		Geo.box(root, Vector3(0.14, 3.4, 0.14), Vector3(cx + w * 0.5 + 0.34, 5.2, wz + 0.80), Palette.gold(), "GalleryEastWindowFrame", false)
		Geo.box(root, Vector3(0.14, 0.14, 1.80), Vector3(cx + w * 0.5 + 0.34, 3.45, wz), Palette.gold(), "GalleryEastWindowFrame", false)
		Geo.box(root, Vector3(0.14, 0.14, 1.80), Vector3(cx + w * 0.5 + 0.34, 6.95, wz), Palette.gold(), "GalleryEastWindowFrame", false)
	for lamp_z in [2.8, 9.2]:
		Geo.box(root, Vector3(0.34, 0.70, 0.34), Vector3(cx + w * 0.5 + 0.42, 3.25, lamp_z), Palette.gold(), "GalleryDoorLamp", false)
		Geo.box_emissive(root, Vector3(0.22, 0.36, 0.22), Vector3(cx + w * 0.5 + 0.64, 3.25, lamp_z), Palette.gold_light(), Palette.gold(), "GalleryDoorLampGlow", 0.0)

	# 入口两侧的旗帜、真实柱与盆栽。
	for side in [-1.0, 1.0]:
		var pole_z: float = door_z + side * 3.6
		Geo.cylinder(root, 0.10, 0.13, 7.2, Vector3(cx + w * 0.5 + 1.05, 3.6, pole_z), Palette.wood_dark(), "GalleryBannerPole", 8, true)
		Geo.box(root, Vector3(0.09, 2.8, 1.25), Vector3(cx + w * 0.5 + 1.18, 4.9, pole_z + side * 0.35), Palette.teal(), "GalleryBannerCloth", false)
		Geo.box(root, Vector3(0.11, 0.12, 1.25), Vector3(cx + w * 0.5 + 1.24, 6.32, pole_z + side * 0.35), Palette.gold(), "GalleryBannerTrim", false)
		_assets.spawn("env.pillar-02", root, Vector3(cx + w * 0.5 + 0.92, 0.3, door_z + side * 2.9), 0.0, 1.12, false)
		_assets.spawn("deco.plant-01", root, Vector3(cx + w * 0.5 + 1.35, 0.3, door_z + side * 4.0), 0.0, 1.2, false)

	# 南立面 3×4 矩阵浮雕：把“秩”作为建筑语言，而不是贴一张海报。
	var start_x := cx - 7.8
	var start_y := 4.4
	for row in 3:
		for col in 4:
			var color := Palette.teal() if (row + col) % 2 == 0 else Palette.gold()
			Geo.box(root, Vector3(1.15, 1.15, 0.12), Vector3(start_x + col * 1.45, start_y + (2 - row) * 1.45, cz - d * 0.5 - 0.31), color, "GalleryMatrixRelief_%d_%d" % [row, col], false)
	Geo.box(root, Vector3(6.0, 0.10, 0.16), Vector3(start_x + 2.17, start_y + 3.15, cz - d * 0.5 - 0.40), Palette.gold_light(), "GalleryMatrixTop", false)
	Geo.box(root, Vector3(6.0, 0.10, 0.16), Vector3(start_x + 2.17, start_y - 1.55, cz - d * 0.5 - 0.40), Palette.gold_light(), "GalleryMatrixBottom", false)

	# 南/北青绿长窗。
	for side in [-1.0, 1.0]:
		Geo.box_emissive(root, Vector3(8.8, 2.1, 0.08), Vector3(cx - 2.0, 4.9, cz + side * (d * 0.5 + 0.24)), Palette.teal_light(), Palette.teal(), "GalleryWindow", 0.0)
		for x in [-6.3, -2.2, 1.9, 6.0]:
			Geo.box(root, Vector3(0.14, 2.4, 0.20), Vector3(cx + x, 4.9, cz + side * (d * 0.5 + 0.27)), Palette.gold(), "GalleryWindowMullion", false)
	if _font != null:
		Geo.label(root, "主元展厅", Vector3(cx + w * 0.5 + 0.42, 5.65, door_z), Palette.gold_light(), _font, 58, 0.010, 90.0, false)
		Geo.label(root, "PIVOT GALLERY", Vector3(cx + w * 0.5 + 0.43, 5.05, door_z), Palette.ivory_light(), _font, 24, 0.008, 90.0, false)

func _build_plaza_landmark(root: Node3D) -> void:
	var landmark := WorldAdapter.get_landmark("landmark.pivot-obelisk")
	if landmark.is_empty():
		return
	var pos := WorldAdapter.vec3(landmark.get("position", [0, 0, 0]))
	Geo.box(root, Vector3(3.0, 0.8, 3.0), Vector3(pos.x, 0.4, pos.z), Palette.stone(), "ObeliskBase", true)
	Geo.box(root, Vector3(2.4, 0.28, 2.4), Vector3(pos.x, 0.92, pos.z), Palette.gold(), "ObeliskBaseTrim", false)
	Geo.cylinder(root, 0.42, 1.05, 9.8, Vector3(pos.x, 5.9, pos.z), Palette.ivory_light(), "ObeliskShaft", 4, true)
	for ring_y in [4.0, 7.6]:
		Geo.cylinder(root, 1.05, 1.05, 0.18, Vector3(pos.x, ring_y, pos.z), Palette.gold(), "ObeliskRing", 4, false)
	Geo.box(root, Vector3(1.3, 1.5, 1.3), Vector3(pos.x, 11.2, pos.z), Palette.gold_light(), "ObeliskCap", false)
	Geo.box_emissive(root, Vector3(0.75, 0.75, 0.75), Vector3(pos.x, 11.2, pos.z), Palette.teal_light(), Palette.teal(), "ObeliskCore", 45.0)
	# 主元列提示：碑身四面的 3×4 信息格。
	for side in 4:
		var angle := side * PI * 0.5
		var normal := Vector3(sin(angle), 0, cos(angle))
		for row in 3:
			for col in 4:
				var local_x := -1.05 + col * 0.70
				var offset := Vector3(cos(angle), 0, -sin(angle)) * local_x + normal * 1.08
				Geo.box(root, Vector3(0.32, 0.42, 0.08), Vector3(pos.x + offset.x, 5.4 + row * 0.62, pos.z + offset.z), Palette.teal_light() if (row + col) % 2 == 0 else Palette.gold_light(), "ObeliskGlyph", false, angle)
	_assets.spawn("env.platform-02", root, Vector3(pos.x, 0.32, pos.z + 2.0), 0.0, 1.0, false)
	_assets.spawn("int.holographic-projector-01", root, Vector3(pos.x + 2.6, 0.32, pos.z - 0.8), 0.0, 1.2, false)
	_assets.spawn("deco.prop-02", root, Vector3(pos.x - 2.2, 0.32, pos.z + 1.2), 0.0, 1.0, false)

func _build_plaza_signs(root: Node3D) -> void:
	var interactable := WorldAdapter.get_interactable("int.plaza-signs")
	if interactable.is_empty():
		return
	var pos := WorldAdapter.vec3(interactable.get("location", {}).get("position", [8, 0, 10]))
	Geo.cylinder(root, 0.12, 0.16, 2.6, Vector3(pos.x, 1.3, pos.z), Palette.stone_dark(), "SignPost", 8, true)
	var directions := [
		{"text": "← 主元展厅", "x": -0.95, "y": 2.45, "color": Palette.gold_light()},
		{"text": "增广诊断区 →", "x": 0.95, "y": 2.10, "color": Palette.teal_light()},
		{"text": "↑ 秩核心", "x": 0.0, "y": 1.75, "color": Palette.ivory_light()}
	]
	for item in directions:
		var text := str(item["text"])
		var x := float(item["x"])
		var y := float(item["y"])
		var color: Color = item["color"]
		Geo.box(root, Vector3(1.75, 0.34, 0.10), Vector3(pos.x + x, y, pos.z), color, "SignPanel", false)
		if _font != null:
			Geo.label(root, text, Vector3(pos.x + x, y, pos.z + 0.08), Palette.ink(), _font, 28, 0.007, 0.0, false)
	_assets.spawn("furn.chair-02", root, Vector3(pos.x - 2.4, 0.3, pos.z + 1.4), 0.0, 1.0, false)
	_assets.spawn("furn.chair-02", root, Vector3(pos.x + 2.4, 0.3, pos.z + 1.4), 180.0, 1.0, false)
	for plant_pos in [Vector3(-14, 0.3, 18), Vector3(14, 0.3, 18), Vector3(0, 0.3, 20)]:
		_assets.spawn("deco.plant-01", root, plant_pos, 0.0, 1.0, false)

func _build_generic_shell(root: Node3D, building: Dictionary) -> void:
	var fp: Dictionary = building.get("footprint", {})
	var rect := WorldAdapter.bounds_rect(fp)
	var w := rect.size.x
	var d := rect.size.y
	var cx := rect.position.x + w * 0.5
	var cz := rect.position.y + d * 0.5
	var h := float(building.get("height", 5.0))
	Geo.box(root, Vector3(w, h, d), Vector3(cx, h * 0.5, cz), Palette.ivory(), "GenericBuilding", true)
	Geo.box(root, Vector3(w + 0.6, 0.25, d + 0.6), Vector3(cx, h + 0.2, cz), Palette.gold(), "GenericRoofTrim", false)
	if _font != null:
		Geo.label(root, str(building.get("name", "")), Vector3(cx, h + 0.8, cz), Palette.ink(), _font, 36, 0.009, 0.0, true)
