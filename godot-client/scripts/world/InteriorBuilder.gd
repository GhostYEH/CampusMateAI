class_name InteriorBuilder
extends Node3D
## InteriorBuilder — 独立室内 Scene 的空间与教学对象。
## 采用“切面房间”：北/西为完整墙，南/东为低矮切面，保证固定等距相机能看见室内。

var _assets: AssetLoader
var _font: Font

func build(root: Node3D, interior_id: String) -> void:
	_font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
	_assets = AssetLoader.new()
	_assets.name = "InteriorAssetLoader"
	add_child(_assets)
	var interior := WorldAdapter.get_interior(interior_id)
	if interior.is_empty():
		push_error("[Interior] missing " + interior_id)
		return
	var rect := WorldAdapter.bounds_rect(interior.get("bounds", {}))
	_build_shell(root, rect)
	_build_entry(root)
	_build_rowop_table(root)
	_build_matrix_console(root)
	_build_pivot_wall(root)
	_build_archive(root)
	_build_lights_and_labels(root)
	_build_exit(root)

func _build_shell(root: Node3D, rect: Rect2) -> void:
	var cx := rect.position.x + rect.size.x * 0.5
	var cz := rect.position.y + rect.size.y * 0.5
	var w := rect.size.x
	var d := rect.size.y
	var wall_h := 4.2
	Geo.plane(root, Vector2(w, d), Vector3(cx, 0.02, cz), Palette.ivory(), "InteriorFloor", true)
	Geo.box(root, Vector3(w + 0.4, 0.18, d + 0.4), Vector3(cx, -0.08, cz), Palette.stone_dark(), "InteriorPlinth", false)
	# 中央青绿地毯，形成“秩记录单”的视觉中心。金色压边在毯子下方，只露一圈边。
	Geo.box(root, Vector3(10.9, 0.025, 7.4), Vector3(cx, 0.025, cz), Palette.gold(), "InteriorRugTrim", false)
	Geo.box(root, Vector3(10.5, 0.035, 7.0), Vector3(cx, 0.05, cz), Palette.teal(), "InteriorRug", false)

	# 北墙 / 西墙完整；东墙 / 南墙低矮切面。
	Geo.box(root, Vector3(w, wall_h, 0.35), Vector3(cx, wall_h * 0.5 + 0.1, rect.position.y), Palette.stone(), "InteriorNorthWall", true)
	Geo.box(root, Vector3(0.35, wall_h, d), Vector3(rect.position.x, wall_h * 0.5 + 0.1, cz), Palette.stone(), "InteriorWestWall", true)
	Geo.box(root, Vector3(w, 0.62, 0.30), Vector3(cx, 0.31, rect.position.y + d), Palette.stone(), "InteriorSouthCutaway", true)
	Geo.box(root, Vector3(0.30, 0.62, d), Vector3(rect.position.x + w, 0.31, cz), Palette.stone(), "InteriorEastCutaway", true)
	Geo.box(root, Vector3(w, 0.20, 0.38), Vector3(cx, 0.72, rect.position.y + d), Palette.gold(), "InteriorSouthTrim", false)
	Geo.box(root, Vector3(0.38, 0.20, d), Vector3(rect.position.x + w, 0.72, cz), Palette.gold(), "InteriorEastTrim", false)

	# 天花梁与吊灯（不封顶，保留等距可读性）。
	for x in [-8.0, -2.0, 4.0, 10.0]:
		Geo.box(root, Vector3(0.25, 0.25, d), Vector3(x, 4.05, cz), Palette.stone_dark(), "CeilingBeam", false)
	for pos in [Vector3(-7, 3.92, 0), Vector3(0, 3.92, 0), Vector3(7, 3.92, 0)]:
		_assets.spawn("deco.ceiling-lamp-01", root, pos, 0.0, 1.0, false)
		var light := OmniLight3D.new()
		light.position = pos + Vector3(0, -0.25, 0)
		light.omni_range = 7.5
		light.light_energy = 0.55
		light.light_color = Color(1.0, 0.86, 0.64)
		light.shadow_enabled = false
		root.add_child(light)

	# 西墙真实窗带。
	_assets.spawn("env.window-01", root, Vector3(rect.position.x + 0.22, 1.15, 1.0), 90.0, 1.1, false)
	Geo.box_emissive(root, Vector3(0.10, 1.35, 4.2), Vector3(rect.position.x + 0.42, 2.6, 1.0), Palette.teal_light(), Palette.teal(), "InteriorWindowGlow", 90.0)

	# 入口地面用真实 2×2 地砖，证明 GLB 导入链路而不是整屋假贴图。
	for x in [6.0, 8.0, 10.0]:
		for z in [-2.0, 0.0, 2.0]:
			_assets.spawn("env.floor-tile-01", root, Vector3(x, 0.015, z), 0.0, 1.0, false)

	# 房间边界：防止玩家从低矮切面走出室内。
	Geo.add_box_collision(root, Vector3(w + 2.0, 3.0, 0.4), Vector3(cx, 1.5, rect.position.y + d + 0.4), 0.0, "InteriorSouthBoundary")
	Geo.add_box_collision(root, Vector3(0.4, 3.0, d + 2.0), Vector3(rect.position.x + w + 0.4, 1.5, cz), 0.0, "InteriorEastBoundary")

func _build_entry(root: Node3D) -> void:
	_assets.spawn("deco.plant-01", root, Vector3(9.0, 0.0, 2.0), 0.0, 1.1, false)
	_assets.spawn("deco.plant-01", root, Vector3(9.0, 0.0, -2.0), 0.0, 1.1, false)
	Geo.box(root, Vector3(2.2, 0.05, 3.8), Vector3(10.8, 0.06, 0), Palette.teal_light(), "EntryMat", false)

func _build_rowop_table(root: Node3D) -> void:
	_assets.spawn("furn.workbench-01", root, Vector3(0.5, 0.0, 3.5), 0.0, 1.0, true)
	_assets.spawn("int.interactive-pedestal-01", root, Vector3(0.0, 0.0, 4.3), 0.0, 1.0, false)
	_assets.spawn("eq.display-screen-01", root, Vector3(2.1, 1.05, 3.6), 0.0, 0.75, false)
	_assets.spawn("furn.stool-01", root, Vector3(-1.4, 0.0, 3.0), 0.0, 1.0, false)
	_assets.spawn("furn.stool-01", root, Vector3(1.8, 0.0, 3.0), 0.0, 1.0, false)
	for pos in [Vector3(-0.5, 1.05, 3.35), Vector3(0.1, 1.05, 3.55), Vector3(0.7, 1.05, 3.35)]:
		_assets.spawn("deco.books-01", root, pos, 0.0, 0.7, false)
	if _font != null:
		Geo.label(root, "行变换卡桌", Vector3(0.5, 2.9, 3.5), Palette.teal_light(), _font, 36, 0.009, 0.0, true)

func _build_matrix_console(root: Node3D) -> void:
	_assets.spawn("eq.control-console-01", root, Vector3(-5.3, 0.0, -2.8), 0.0, 1.1, true)
	_assets.spawn("int.holographic-projector-01", root, Vector3(-4.0, 0.0, -2.5), 0.0, 1.25, false)
	_assets.spawn("eq.display-screen-01", root, Vector3(-3.4, 1.3, -3.8), 0.0, 0.85, false)
	Geo.box(root, Vector3(2.8, 0.18, 1.7), Vector3(-4.2, 0.09, -3.3), Palette.stone_dark(), "ConsoleDais", false)
	Geo.box(root, Vector3(2.4, 0.12, 1.4), Vector3(-4.2, 0.22, -3.3), Palette.teal_dark(), "ConsoleDaisTop", false)
	if _font != null:
		Geo.label(root, "矩阵整备台", Vector3(-4.0, 2.9, -2.5), Palette.teal_light(), _font, 36, 0.009, 0.0, true)

func _build_pivot_wall(root: Node3D) -> void:
	_assets.spawn("furn.display-case-01", root, Vector3(-9.2, 0.0, 5.0), 0.0, 1.15, false)
	_assets.spawn("eq.display-screen-01", root, Vector3(-11.55, 1.65, 5.0), 90.0, 1.1, false)
	Geo.box(root, Vector3(0.18, 2.4, 5.2), Vector3(-11.62, 2.2, 5.0), Palette.teal_dark(), "PivotWallFrame", false)
	for row in 3:
		for col in 4:
			var color := Palette.gold() if (row + col) % 2 == 0 else Palette.teal_light()
			Geo.box(root, Vector3(0.08, 0.38, 0.72), Vector3(-11.50, 3.0 - row * 0.55, 3.8 + col * 0.78), color, "PivotMatrixGlyph", false)
	if _font != null:
		Geo.label(root, "主元墙", Vector3(-9.2, 3.0, 5.0), Palette.ivory_light(), _font, 36, 0.009, 0.0, true)

func _build_archive(root: Node3D) -> void:
	_assets.spawn("furn.bookshelf-01", root, Vector3(-8.0, 0.0, -8.35), 0.0, 1.0, true)
	_assets.spawn("furn.bookshelf-02", root, Vector3(-3.4, 0.0, -8.35), 0.0, 1.0, true)
	_assets.spawn("furn.desk-01", root, Vector3(3.2, 0.0, -6.8), 0.0, 1.0, true)
	_assets.spawn("furn.chair-01", root, Vector3(3.2, 0.0, -5.9), 180.0, 1.0, false)
	_assets.spawn("deco.desk-lamp-01", root, Vector3(2.4, 0.82, -6.8), 0.0, 1.0, false)
	_assets.spawn("deco.books-01", root, Vector3(3.8, 0.85, -6.8), 0.0, 1.0, false)
	_assets.spawn("furn.storage-cart-01", root, Vector3(5.2, 0.0, -7.2), 0.0, 1.0, false)

func _build_lights_and_labels(root: Node3D) -> void:
	_assets.spawn("furn.cabinet-02", root, Vector3(-10.7, 0.0, -5.8), 0.0, 1.0, false)
	_assets.spawn("furn.cabinet-01", root, Vector3(-10.7, 0.0, -3.8), 0.0, 1.0, false)
	_assets.spawn("deco.plant-01", root, Vector3(-10.6, 0.0, 7.6), 0.0, 1.2, false)

func _build_exit(root: Node3D) -> void:
	Geo.box(root, Vector3(0.35, 2.8, 2.4), Vector3(11.75, 1.4, 0), Palette.teal_dark(), "ExitDoorFrameLeft", false)
	Geo.box(root, Vector3(0.35, 0.35, 2.4), Vector3(11.75, 2.8, 0), Palette.gold(), "ExitDoorLintel", false)
	_assets.spawn("env.door-01", root, Vector3(11.55, 0.0, 0), 90.0, 1.2, false)
	if _font != null:
		Geo.label(root, "离开展厅", Vector3(11.2, 2.4, 0), Palette.gold_light(), _font, 28, 0.007, 0.0, true)
