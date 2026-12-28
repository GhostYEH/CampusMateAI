class_name SceneryBuilder
extends Node3D
## SceneryBuilder — 竖切世界的景观层：植被、水岸、灯、旗帜、广场铺装。
## 只做视觉与可读性，不改变 WorldSpec 的区域边界、路径和交互位置。

var _font: Font
var _assets: AssetLoader

const ROUND_TREES := [
	Vector4(-13.2, 40.4, 1.05, 0.2), Vector4(-10.6, 42.2, 0.92, 1.1), Vector4(12.4, 40.8, 1.0, 2.0),
	Vector4(10.8, 42.4, 0.86, 0.7), Vector4(13.0, 30.6, 1.12, 1.8), Vector4(11.4, 27.2, 0.94, 0.3),
	Vector4(-13.4, 27.0, 0.98, 2.4), Vector4(7.4, 28.2, 0.82, 1.2), Vector4(5.2, 38.8, 0.78, 2.8),
	Vector4(-20.2, 20.0, 1.0, 0.5), Vector4(-16.4, 21.4, 0.84, 1.7), Vector4(16.2, 20.6, 1.06, 0.9),
	Vector4(20.1, 18.8, 0.92, 2.2), Vector4(20.4, 4.2, 1.1, 0.1), Vector4(18.2, -6.0, 0.9, 1.5),
	Vector4(12.0, -6.5, 0.84, 2.6), Vector4(-20.2, -4.8, 1.02, 0.6), Vector4(-14.2, -6.2, 0.82, 1.9),
	Vector4(-21.0, 14.2, 0.88, 2.9), Vector4(-20.4, 17.8, 0.94, 1.0), Vector4(-49.0, 18.0, 1.08, 0.4),
	Vector4(-49.2, -6.0, 0.96, 1.6), Vector4(-19.0, 19.4, 1.0, 2.3), Vector4(-17.2, -7.4, 0.88, 0.8),
	Vector4(-52.8, 32.0, 1.2, 1.3), Vector4(-53.0, 7.0, 1.05, 2.5), Vector4(30.0, 31.0, 1.15, 0.2),
	Vector4(32.0, -18.0, 1.0, 1.7), Vector4(44.0, 36.0, 1.2, 2.1), Vector4(-28.0, 45.0, 1.0, 0.9),
	Vector4(20.0, 45.0, 1.1, 2.6), Vector4(-55.0, -22.0, 1.1, 1.4), Vector4(52.0, 3.0, 1.15, 0.5),
]
const PINE_TREES := [
	Vector4(-52.0, -35.0, 1.25, 0.2), Vector4(48.0, -38.0, 1.2, 1.4), Vector4(55.0, 22.0, 1.1, 2.2),
	Vector4(-58.0, -2.0, 1.3, 0.7), Vector4(39.0, 46.0, 1.15, 1.9), Vector4(-39.0, 47.0, 1.05, 2.7),
	Vector4(56.0, -8.0, 1.1, 1.1), Vector4(-57.0, 22.0, 1.0, 0.4),
]

func build_outdoor(root: Node3D) -> void:
	_font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
	_assets = AssetLoader.new()
	_assets.name = "SceneryAssetLoader"
	add_child(_assets)
	_build_hills(root)
	_build_trees(root)
	_build_grass(root)
	_build_region_lawns_and_paving(root)
	_build_reeds_and_rocks(root)
	_build_lanterns(root)
	_build_banners(root)
	_build_dock_props(root)
	_build_plaza_props(root)
	_build_gallery_forecourt(root)

# —— 远景山丘：在可玩边界之外提供层次，不参与碰撞。 ——
func _build_hills(root: Node3D) -> void:
	var hills := [
		[Vector3(-58, -4, 28), Vector3(32, 10, 24), Palette.hill_near()],
		[Vector3(-46, -3, -52), Vector3(38, 12, 28), Palette.hill_far()],
		[Vector3(34, -3, -50), Vector3(42, 13, 30), Palette.hill_far()],
		[Vector3(60, -4, 2), Vector3(34, 11, 26), Palette.hill_near()],
		[Vector3(48, -4, 44), Vector3(30, 9, 22), Palette.hill_far()],
		[Vector3(-52, -4, 52), Vector3(36, 10, 24), Palette.hill_far()],
	]
	for hill in hills:
		var pos: Vector3 = hill[0]
		var scale: Vector3 = hill[1]
		var color: Color = hill[2]
		var mesh_instance := MeshInstance3D.new()
		mesh_instance.name = "Hill"
		var sphere := SphereMesh.new()
		sphere.radius = 1.0
		sphere.height = 1.6
		sphere.radial_segments = 10
		sphere.rings = 5
		mesh_instance.mesh = sphere
		mesh_instance.position = pos
		mesh_instance.scale = scale
		mesh_instance.material_override = Palette.material(color)
		root.add_child(mesh_instance)

# —— 树木：用 MultiMesh 批量绘制，避免几十棵树变成上百个 draw call。 ——
func _build_trees(root: Node3D) -> void:
	var trunk_mesh := CylinderMesh.new()
	trunk_mesh.top_radius = 0.16
	trunk_mesh.bottom_radius = 0.25
	trunk_mesh.height = 2.2
	trunk_mesh.radial_segments = 6
	var trunks := _make_multimesh(root, "TreeTrunks", trunk_mesh, Palette.wood_dark(), false)
	var trunk_xforms: Array[Transform3D] = []
	var foliage_dark: Array[Transform3D] = []
	var foliage_light: Array[Transform3D] = []
	for tree_value in ROUND_TREES:
		var tree: Vector4 = tree_value
		var s := tree.z
		var angle := tree.w
		var base := Vector3(tree.x, 0.02, tree.y)
		var trunk_basis := Basis(Vector3.UP, angle).scaled(Vector3(s, s * 1.0, s))
		trunk_xforms.append(Transform3D(trunk_basis, base + Vector3(0, 1.1 * s, 0)))
		var light := int(tree.x * 10.0 + tree.y * 3.0) % 2 == 0
		var target := foliage_light if light else foliage_dark
		target.append(_foliage_xform(base, s, angle, Vector3(0, 3.0, 0), Vector3(1.25, 0.95, 1.25)))
		target.append(_foliage_xform(base, s, angle, Vector3(0.35, 3.85, -0.2), Vector3(0.95, 0.8, 0.95)))
		target.append(_foliage_xform(base, s, angle, Vector3(-0.45, 3.2, 0.3), Vector3(0.9, 0.72, 0.9)))
	_fill_multimesh(trunks, trunk_xforms)
	var foliage_mesh := SphereMesh.new()
	foliage_mesh.radius = 1.0
	foliage_mesh.height = 1.8
	foliage_mesh.radial_segments = 8
	foliage_mesh.rings = 4
	var f_dark := _make_multimesh(root, "TreeFoliageDark", foliage_mesh, Color(0.31, 0.46, 0.27), false)
	_fill_multimesh(f_dark, foliage_dark)
	var f_light := _make_multimesh(root, "TreeFoliageLight", foliage_mesh, Color(0.43, 0.57, 0.34), false)
	_fill_multimesh(f_light, foliage_light)

	# 远山松树：锥形层叠，增加冷色轮廓。
	var pine_trunks: Array[Transform3D] = []
	var pine_foliage: Array[Transform3D] = []
	for tree_value in PINE_TREES:
		var tree: Vector4 = tree_value
		var s := tree.z
		var base := Vector3(tree.x, 0.02, tree.y)
		pine_trunks.append(Transform3D(Basis(Vector3.UP, tree.w).scaled(Vector3(s, s * 1.35, s)), base + Vector3(0, 1.5 * s, 0)))
		pine_foliage.append(Transform3D(Basis(Vector3.UP, tree.w).scaled(Vector3(1.55 * s, 1.3 * s, 1.55 * s)), base + Vector3(0, 3.25 * s, 0)))
		pine_foliage.append(Transform3D(Basis(Vector3.UP, tree.w + 0.7).scaled(Vector3(1.15 * s, 1.0 * s, 1.15 * s)), base + Vector3(0, 4.2 * s, 0)))
	_fill_multimesh(trunks, trunk_xforms + pine_trunks)
	var pine_mesh := CylinderMesh.new()
	pine_mesh.top_radius = 0.05
	pine_mesh.bottom_radius = 1.0
	pine_mesh.height = 2.2
	pine_mesh.radial_segments = 7
	var pine := _make_multimesh(root, "PineFoliage", pine_mesh, Color(0.28, 0.43, 0.29), false)
	_fill_multimesh(pine, pine_foliage)

func _foliage_xform(base: Vector3, s: float, angle: float, offset: Vector3, scale: Vector3) -> Transform3D:
	return Transform3D(Basis(Vector3.UP, angle).scaled(scale * s), base + offset * s)

# —— 草：交叉面片 + MultiMesh，只占一个 draw call。 ——
func _build_grass(root: Node3D) -> void:
	var transforms: Array[Transform3D] = []
	var colors: Array[Color] = []
	var green_a := Color(0.45, 0.58, 0.33, 1.0)
	var green_b := Color(0.58, 0.68, 0.40, 1.0)
	# 主路两侧。
	for z in range(42, -9, -2):
		for side in [-1.0, 1.0]:
			var x: float = side * (4.4 + 0.7 * sin(float(z) * 0.75))
			_add_grass_clump(transforms, colors, Vector3(x, 0.06, float(z)), green_a if (z + int(side)) % 2 == 0 else green_b)
	# 渡口岸线与南侧草坪。
	for x in range(-13, 14, 2):
		_add_grass_clump(transforms, colors, Vector3(float(x), 0.06, 26.4), green_a)
		if x % 4 == 0:
			_add_grass_clump(transforms, colors, Vector3(float(x), 0.06, 41.4), green_b)
	# 广场外缘。
	for z in range(-7, 22, 3):
		for x in [-21.0, 21.0]:
			_add_grass_clump(transforms, colors, Vector3(x, 0.06, float(z)), green_a if z % 2 == 0 else green_b)
	for x in range(-20, 21, 3):
		_add_grass_clump(transforms, colors, Vector3(float(x), 0.06, 21.2), green_b)
		_add_grass_clump(transforms, colors, Vector3(float(x), 0.06, -7.6), green_a)
	# 西支路与展厅前庭。
	for x in range(-18, -3, 2):
		_add_grass_clump(transforms, colors, Vector3(float(x), 0.06, 9.4), green_b)
		_add_grass_clump(transforms, colors, Vector3(float(x), 0.06, 14.6), green_a)
	for z in range(-2, 13, 2):
		_add_grass_clump(transforms, colors, Vector3(-20.8, 0.06, float(z)), green_b)
	var tuft := CylinderMesh.new()
	tuft.top_radius = 0.02
	tuft.bottom_radius = 0.15
	tuft.height = 0.46
	tuft.radial_segments = 5
	tuft.rings = 1
	var material := Palette.material(Color(1, 1, 1)).duplicate() as StandardMaterial3D
	material.vertex_color_use_as_albedo = true
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.cull_mode = BaseMaterial3D.CULL_DISABLED
	material.albedo_color = Color(1, 1, 1, 1)
	var grass := _make_multimesh(root, "WildGrass", tuft, material.albedo_color, true)
	grass.material_override = material
	grass.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_fill_multimesh(grass, transforms, colors)

func _add_grass_clump(transforms: Array[Transform3D], colors: Array[Color], position: Vector3, color: Color) -> void:
	var height := 0.62 + 0.32 * absf(sin(position.x * 1.7 + position.z * 0.9))
	var width := 0.85 + 0.28 * absf(cos(position.z * 0.8 + position.x * 0.3))
	var basis := Basis(Vector3.UP, position.x * 0.4 + position.z * 0.2).scaled(Vector3(width, height, width))
	transforms.append(Transform3D(basis, position + Vector3(0, 0.23 * height, 0)))
	colors.append(color)

# —— 区域内部的草坪与铺装：让大块台面不再是一张白纸。 ——
func _build_region_lawns_and_paving(root: Node3D) -> void:
	var lawn_color := Palette.lawn()
	# 渡口：巡检亭两侧留出草坪，中央仍是石木平台。
	for patch in [
		[Vector3(-12.2, 0.10, 27.8), Vector3(2.6, 0.04, 2.6)],
		[Vector3(11.0, 0.10, 28.4), Vector3(4.2, 0.04, 3.0)],
		[Vector3(11.4, 0.10, 40.0), Vector3(4.0, 0.04, 2.8)],
		[Vector3(-12.4, 0.10, 40.1), Vector3(2.4, 0.04, 2.0)],
	]:
		var pos: Vector3 = patch[0]
		var size: Vector3 = patch[1]
		Geo.box(root, size, pos, lawn_color, "DockLawn", false)
		Geo.box(root, Vector3(size.x + 0.2, 0.06, 0.16), pos + Vector3(0, 0.03, size.z * 0.5), Palette.stone_dark(), "DockLawnEdge", false)

	# 广场：四角草坪，中央保留大块石板与方尖碑环阵。
	for patch in [
		[Vector3(-18.0, 0.11, 19.0), Vector3(6.5, 0.04, 4.5)],
		[Vector3(18.0, 0.11, 19.0), Vector3(6.5, 0.04, 4.5)],
		[Vector3(-18.0, 0.11, -5.0), Vector3(6.5, 0.04, 4.5)],
		[Vector3(18.0, 0.11, -5.0), Vector3(6.5, 0.04, 4.5)],
	]:
		var pos: Vector3 = patch[0]
		var size: Vector3 = patch[1]
		Geo.box(root, size, pos, lawn_color, "PlazaLawn", false)
		Geo.box(root, Vector3(size.x + 0.3, 0.07, 0.18), pos + Vector3(0, 0.03, -size.z * 0.5), Palette.stone(), "PlazaLawnKerb", false)
		for flower_x in [-1.6, 1.6]:
			Geo.box(root, Vector3(0.42, 0.10, 0.42), pos + Vector3(flower_x, 0.10, 0.0), Palette.gold_light() if flower_x < 0 else Palette.teal_light(), "PlazaFlower", false)

	# 主元广场铺装缝，提供尺度参照。
	for i in 5:
		Geo.box(root, Vector3(0.10, 0.025, 17.0), Vector3(-16.0 + i * 8.0, 0.105, 9.0), Palette.stone_dark(), "PlazaPavingJoint", false)
	for i in 4:
		Geo.box(root, Vector3(32.0, 0.025, 0.10), Vector3(0.0, 0.105, 1.0 + i * 5.0), Palette.stone_dark(), "PlazaPavingJoint", false)

	# 展厅区：建筑两侧与北侧留出草坪，前庭保留石铺。
	for patch in [
		[Vector3(-48.0, 0.11, 18.0), Vector3(3.4, 0.04, 3.0)],
		[Vector3(-48.0, 0.11, -6.0), Vector3(3.4, 0.04, 3.0)],
		[Vector3(-20.0, 0.11, 18.0), Vector3(3.2, 0.04, 3.0)],
		[Vector3(-20.0, 0.11, -6.0), Vector3(3.2, 0.04, 3.0)],
		[Vector3(-34.0, 0.11, 18.4), Vector3(24.0, 0.04, 2.6)],
	]:
		var pos: Vector3 = patch[0]
		var size: Vector3 = patch[1]
		Geo.box(root, size, pos, lawn_color, "GalleryLawn", false)
		Geo.box(root, Vector3(size.x + 0.2, 0.06, 0.14), pos + Vector3(0, 0.03, size.z * 0.5), Palette.stone(), "GalleryLawnKerb", false)


# —— 水岸岩石与芦苇。 ——
func _build_reeds_and_rocks(root: Node3D) -> void:
	for rock_data in [
		[Vector3(-12.5, 0.0, 43.2), Vector3(1.2, 0.65, 0.9)], [Vector3(-8.0, 0.0, 43.4), Vector3(0.8, 0.45, 1.1)],
		[Vector3(-3.0, 0.0, 43.1), Vector3(1.4, 0.75, 0.8)], [Vector3(4.0, 0.0, 43.5), Vector3(0.9, 0.5, 1.0)],
		[Vector3(8.5, 0.0, 43.2), Vector3(1.3, 0.7, 0.9)], [Vector3(13.0, 0.0, 43.4), Vector3(0.8, 0.4, 1.2)],
		[Vector3(-16.0, 0.0, -6.0), Vector3(0.9, 0.5, 0.8)], [Vector3(18.0, 0.0, 19.2), Vector3(1.0, 0.55, 0.9)],
	]:
		var pos: Vector3 = rock_data[0]
		var sc: Vector3 = rock_data[1]
		var rock := MeshInstance3D.new()
		rock.name = "ShoreRock"
		var sphere := SphereMesh.new()
		sphere.radius = 1.0
		sphere.height = 1.2
		sphere.radial_segments = 7
		sphere.rings = 3
		rock.mesh = sphere
		rock.position = pos + Vector3(0, sc.y * 0.45, 0)
		rock.scale = sc
		rock.material_override = Palette.material(Palette.stone_dark())
		root.add_child(rock)

	var reed_transforms: Array[Transform3D] = []
	for i in 18:
		var x := -12.0 + float(i) * 1.55
		var height := 0.9 + 0.5 * absf(sin(float(i) * 2.1))
		var pos := Vector3(x, -0.05, 43.0 + 0.35 * sin(float(i) * 1.7))
		reed_transforms.append(Transform3D(Basis(Vector3.UP, float(i)).scaled(Vector3(0.7, height, 0.7)), pos + Vector3(0, height * 0.5, 0)))
	var reed_mesh := CylinderMesh.new()
	reed_mesh.top_radius = 0.035
	reed_mesh.bottom_radius = 0.06
	reed_mesh.height = 1.0
	reed_mesh.radial_segments = 5
	var reeds := _make_multimesh(root, "ShoreReeds", reed_mesh, Color(0.54, 0.58, 0.30), false)
	reeds.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_fill_multimesh(reeds, reed_transforms)

# —— 路灯：路径尺度参照；只保留两盏真实 OmniLight，其余靠自发光。 ——
func _build_lanterns(root: Node3D) -> void:
	var positions := [
		Vector3(4.5, 0, 38.0), Vector3(4.5, 0, 28.0), Vector3(4.5, 0, 18.0),
		Vector3(-4.5, 0, 32.0), Vector3(-4.5, 0, 22.0), Vector3(-4.5, 0, 12.0),
		Vector3(7.0, 0, 44.0), Vector3(-16.5, 0, 8.0),
	]
	for index in positions.size():
		var pos: Vector3 = positions[index]
		_lantern(root, pos, index % 2 == 0)

func _lantern(root: Node3D, pos: Vector3, with_light: bool) -> void:
	Geo.cylinder(root, 0.09, 0.13, 3.0, pos + Vector3(0, 1.5, 0), Palette.wood_dark(), "LampPost", 8, true)
	Geo.box(root, Vector3(0.44, 0.16, 0.44), pos + Vector3(0, 3.05, 0), Palette.gold(), "LampCollar", false)
	Geo.box_emissive(root, Vector3(0.28, 0.40, 0.28), pos + Vector3(0, 2.80, 0), Color(1.0, 0.80, 0.46), Color(1.0, 0.53, 0.18), "LampGlow", 0.0)
	var cap := MeshInstance3D.new()
	cap.name = "LampCap"
	var cap_mesh := CylinderMesh.new()
	cap_mesh.top_radius = 0.02
	cap_mesh.bottom_radius = 0.34
	cap_mesh.height = 0.25
	cap_mesh.radial_segments = 6
	cap.mesh = cap_mesh
	cap.position = pos + Vector3(0, 3.25, 0)
	cap.material_override = Palette.material(Palette.gold())
	root.add_child(cap)
	if with_light:
		var light := OmniLight3D.new()
		light.name = "LampLight"
		light.position = pos + Vector3(0, 2.8, 0)
		light.light_color = Color(1.0, 0.67, 0.32, 1.0)
		light.light_energy = 1.5
		light.omni_range = 7.0
		light.shadow_enabled = false
		root.add_child(light)

# —— 广场与主路旗帜。 ——
func _build_banners(root: Node3D) -> void:
	for data in [
		[Vector3(6.3, 0, 19.0), 5.2, "秩"], [Vector3(-6.3, 0, 19.0), 5.2, "元"],
		[Vector3(3.7, 0, 40.2), 4.2, "渡"], [Vector3(-17.5, 0, 13.2), 4.6, "展"],
	]:
		var pos: Vector3 = data[0]
		var h: float = data[1]
		var glyph: String = data[2]
		Geo.cylinder(root, 0.10, 0.14, h, pos + Vector3(0, h * 0.5, 0), Palette.wood_dark(), "BannerPole", 8, true)
		Geo.box(root, Vector3(0.10, h * 0.52, 1.30), pos + Vector3(0, h * 0.62, 0.58), Palette.teal(), "BannerCloth", false)
		Geo.box(root, Vector3(0.12, 0.12, 1.30), pos + Vector3(0, h * 0.86, 0.58), Palette.gold(), "BannerTrim", false)
		Geo.box(root, Vector3(0.12, 0.12, 1.30), pos + Vector3(0, h * 0.38, 0.58), Palette.gold(), "BannerTrim", false)
		if _font != null:
			Geo.label(root, glyph, pos + Vector3(0.08, h * 0.62, 0.62), Palette.gold_light(), _font, 44, 0.007, 90.0, false)

# —— 渡口：栈桥、两条小船、木桶与渡口石牌。 ——
func _build_dock_props(root: Node3D) -> void:
	# 栈桥从岸线伸入水面，只做视觉，不改变可行走边界。
	for i in 8:
		Geo.box(root, Vector3(3.8, 0.10, 0.92), Vector3(7.5, 0.02, 43.4 + i * 1.05), Palette.wood(), "PierPlank", false)
	for z in [42.8, 45.5, 48.2, 50.9]:
		for x in [5.5, 9.5]:
			Geo.cylinder(root, 0.11, 0.13, 2.6, Vector3(x, -0.75, z), Palette.wood_dark(), "PierPost", 6, false)
	for z in [43.2, 46.8, 50.4]:
		Geo.box(root, Vector3(4.2, 0.06, 0.12), Vector3(7.5, 0.09, z), Palette.wood_dark(), "PierSeam", false)
	Geo.box(root, Vector3(3.8, 0.62, 0.12), Vector3(7.5, 0.38, 51.2), Palette.wood_dark(), "PierEndRail", false)

	_boat(root, Vector3(10.7, 0, 47.2), 1.0, Palette.teal())
	_boat(root, Vector3(-9.2, 0, 49.6), 0.8, Palette.gold())

	# 木桶与货箱。
	for barrel_data in [[Vector3(-3.0, 0, 37.2), 1.0], [Vector3(2.7, 0, 37.0), 0.9]]:
		var pos: Vector3 = barrel_data[0]
		var s: float = barrel_data[1]
		Geo.cylinder(root, 0.34 * s, 0.38 * s, 0.82 * s, pos + Vector3(0, 0.41 * s, 0), Palette.wood(), "Barrel", 10, true)
		Geo.torus(root, 0.32 * s, 0.40 * s, pos + Vector3(0, 0.28 * s, 0), Palette.gold(), "BarrelBand", 14)
		Geo.torus(root, 0.30 * s, 0.38 * s, pos + Vector3(0, 0.66 * s, 0), Palette.gold(), "BarrelBand", 14)

	# 渡口石牌。
	Geo.box(root, Vector3(0.5, 1.8, 0.5), Vector3(2.8, 0.9, 41.2), Palette.stone(), "DockSignPost", true)
	Geo.box(root, Vector3(3.0, 0.75, 0.16), Vector3(2.8, 1.95, 41.2), Palette.ivory_light(), "DockSignBoard", false)
	if _font != null:
		Geo.label(root, "南岸渡口", Vector3(2.8, 1.95, 41.30), Palette.ink(), _font, 34, 0.008, 0.0, false)

func _boat(root: Node3D, pos: Vector3, s: float, canopy_color: Color) -> void:
	Geo.box(root, Vector3(1.7 * s, 0.45 * s, 4.8 * s), pos + Vector3(0, -0.06, 0), Palette.wood_dark(), "BoatHull", false)
	Geo.box(root, Vector3(1.9 * s, 0.16 * s, 5.2 * s), pos + Vector3(0, 0.20 * s, 0), Palette.wood(), "BoatGunwale", false)
	Geo.box_rot(root, Vector3(1.45 * s, 0.18 * s, 1.5 * s), pos + Vector3(0, 0.20 * s, -2.9 * s), Vector3(0, deg_to_rad(18.0), 0), Palette.wood(), "BoatBow", false)
	Geo.cylinder(root, 0.05, 0.07, 2.8 * s, pos + Vector3(0.55 * s, 1.45 * s, -0.6 * s), Palette.wood_dark(), "BoatMast", 6, false)
	Geo.box(root, Vector3(1.15 * s, 0.10 * s, 1.8 * s), pos + Vector3(0, 1.08 * s, 0.6 * s), canopy_color, "BoatCanopy", false)
	for x in [-0.45, 0.45]:
		for z in [-0.15, 1.35]:
			Geo.cylinder(root, 0.035, 0.035, 1.3 * s, pos + Vector3(x * s, 0.64 * s, z * s), Palette.wood_dark(), "BoatCanopyPost", 5, false)
	Geo.box(root, Vector3(0.06 * s, 1.05 * s, 1.35 * s), pos + Vector3(0.58 * s, 1.75 * s, -0.4 * s), Palette.ivory_light(), "BoatSail", false)

# —— 主元广场：方尖碑环阵、花池、长椅与矩阵铺装。 ——
func _build_plaza_props(root: Node3D) -> void:
	var center := Vector3(-9.0, 0.08, 8.0)
	Geo.cylinder(root, 6.1, 6.1, 0.05, center + Vector3(0, 0.02, 0), Palette.stone(), "ObeliskApron", 32, false)
	Geo.torus(root, 5.95, 6.25, center + Vector3(0, 0.08, 0), Palette.gold(), "ObeliskRing", 32)
	for i in 12:
		var angle := TAU * float(i) / 12.0
		var mid := center + Vector3(sin(angle) * 3.05, 0.06, cos(angle) * 3.05)
		Geo.box(root, Vector3(0.13, 0.025, 5.9), mid, Palette.stone_dark(), "ObeliskRay", false, angle)
	# 四角矩阵铺装：3×4 的铜绿/金色小砖，提醒玩家这里数的是列。
	for row in 3:
		for col in 4:
			var color := Palette.teal_light() if (row + col) % 2 == 0 else Palette.gold_light()
			Geo.box(root, Vector3(0.55, 0.025, 0.55), center + Vector3(-1.1 + col * 0.72, 0.075, 6.65 + row * 0.72), color, "PlazaMatrixInlay", false)
	# 花池与长椅。
	for planter_pos in [Vector3(-16.0, 0, 2.4), Vector3(-2.0, 0, 2.4), Vector3(-16.0, 0, 13.6), Vector3(-2.0, 0, 13.6)]:
		Geo.box(root, Vector3(2.5, 0.42, 1.25), planter_pos + Vector3(0, 0.21, 0), Palette.stone(), "Planter", true)
		Geo.box(root, Vector3(2.2, 0.20, 0.95), planter_pos + Vector3(0, 0.48, 0), Palette.lawn_dark(), "PlanterHedge", false)
		_assets.spawn("deco.plant-01", root, planter_pos + Vector3(0, 0.46, 0), 0.0, 0.9, false)
	for bench_x in [-17.0, -1.0]:
		Geo.box(root, Vector3(1.8, 0.14, 0.55), Vector3(bench_x, 0.55, 8.0), Palette.wood(), "BenchSeat", true)
		Geo.box(root, Vector3(0.16, 0.55, 0.45), Vector3(bench_x - 0.65, 0.28, 8.0), Palette.stone_dark(), "BenchLeg", false)
		Geo.box(root, Vector3(0.16, 0.55, 0.45), Vector3(bench_x + 0.65, 0.28, 8.0), Palette.stone_dark(), "BenchLeg", false)
	# 广场旗阵与地面导视线。
	for x in [-11.0, 11.0]:
		Geo.cylinder(root, 0.09, 0.12, 4.0, Vector3(x, 2.0, 17.0), Palette.wood_dark(), "PlazaFlagPole", 7, true)
		Geo.box(root, Vector3(0.10, 1.4, 1.0), Vector3(x, 3.1, 17.5), Palette.teal(), "PlazaFlag", false)

# —— 展厅前庭：矩阵门径、台阶、花池与引导线。 ——
func _build_gallery_forecourt(root: Node3D) -> void:
	Geo.box(root, Vector3(7.0, 0.04, 8.6), Vector3(-18.8, 0.09, 6.0), Palette.ivory_light(), "GalleryForecourt", false)
	for row in 3:
		for col in 4:
			var color := Palette.teal() if (row + col) % 2 == 0 else Palette.gold()
			Geo.box(root, Vector3(0.62, 0.035, 0.46), Vector3(-21.0 + col * 0.72, 0.12, 3.2 + row * 0.58), color, "ForecourtMatrix", false)
	for z in [1.0, 11.0]:
		Geo.box(root, Vector3(2.2, 0.38, 1.0), Vector3(-18.6, 0.19, z), Palette.stone(), "ForecourtPlanter", true)
		Geo.box(root, Vector3(1.9, 0.18, 0.7), Vector3(-18.6, 0.43, z), Palette.lawn_dark(), "ForecourtHedge", false)
		_assets.spawn("deco.plant-01", root, Vector3(-18.6, 0.40, z), 0.0, 0.8, false)
	Geo.box(root, Vector3(6.5, 0.035, 0.16), Vector3(-18.8, 0.115, 6.0), Palette.gold_light(), "ForecourtGuideLine", false)

# —— MultiMesh 工具。 ——
func _make_multimesh(root: Node3D, node_name: String, mesh: Mesh, color: Color, use_colors: bool) -> MultiMeshInstance3D:
	var node := MultiMeshInstance3D.new()
	node.name = node_name
	var multimesh := MultiMesh.new()
	multimesh.transform_format = MultiMesh.TRANSFORM_3D
	multimesh.mesh = mesh
	multimesh.use_colors = use_colors
	node.multimesh = multimesh
	node.material_override = Palette.material(color)
	node.custom_aabb = AABB(Vector3(-75, -3, -85), Vector3(150, 30, 170))
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	root.add_child(node)
	return node

func _fill_multimesh(node: MultiMeshInstance3D, transforms: Array[Transform3D], colors: Array[Color] = []) -> void:
	var count := transforms.size()
	node.multimesh.instance_count = count
	node.multimesh.visible_instance_count = count
	for i in count:
		node.multimesh.set_instance_transform(i, transforms[i])
		if node.multimesh.use_colors and i < colors.size():
			node.multimesh.set_instance_color(i, colors[i])
