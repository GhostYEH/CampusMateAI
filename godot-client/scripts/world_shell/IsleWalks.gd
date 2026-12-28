extends RefCounted
## 三座平岛共用地形碰撞。每岛一张铺装网格，花丛按品种合批。

const GARDEN := preload("res://scripts/world_shell/GardenCampus.gd")
const ROUTES := {
	"path.knowledge.root": "island.knowledge",
	"path.airship.deck": "island.airship",
	"path.rest.deck": "island.rest",
}
const LIMESTONE := Color("#e6cf9d")
const SANDSTONE := Color("#cda677")
const JADE := Color("#337975")
const BRASS := Color("#ebb956")
const TEAK := Color("#ac6842")
const WALNUT := Color("#744535")
const SLATE := Color("#797566")
const TURN_RADIUS := 4.4
const TURN_END := -.84

var _paving := SurfaceTool.new()
var _rng := RandomNumberGenerator.new()
var _flowers := {}
var _turn_from := INF
var _radius := 0.0

func build(parent: Node3D, path: Dictionary, island: Dictionary,
		blockers: Array, segments: Array) -> void:
	var points: Array = path.points
	var first := Vector2(points[0][0], points[0][1])
	var last := Vector2(points[-1][0], points[-1][1])
	var centre := Vector2(island.center[0], island.center[2])
	var root := Node3D.new()
	root.name = "Walk_" + str(island.kind)
	root.position = Vector3(centre.x, island.topY, centre.y)
	# 局部 +X 从树台、泊位或营地指向第一座桥，+Z 横跨路面。
	root.rotation.y = -(first - centre).angle()
	parent.add_child(root)
	_rng.seed = hash(path.pathId + "|isle-walk")
	_paving.begin(Mesh.PRIMITIVE_TRIANGLES)
	_paving.set_normal(Vector3.UP)
	var half_width := float(path.width) * .5
	match island.kind:
		"knowledge":
			_radius = 10.4
			_turn_from = centre.distance_to(first) - TURN_RADIUS
			_tree_walk(half_width)
			# 转弯后原直线的自动绿化带会穿越步道，改由手植花境接管。
			for segment in segments:
				if segment.islandId == island.islandId and segment.kind == "main":
					segment.kind = "garden"
			for i in 5:
				_reserve(root, blockers, _road(21. + i * 3., 0.), 4.5)
		"airship":
			_radius = 10.2
			var landing := centre.distance_to(first)
			_quay(landing, half_width)
			_reserve(root, blockers, Vector2.ZERO, _radius + .3)
			# The bridge extends past the paving. Keep trees and their moving
			# crowns clear of the follow camera behind the arrival point.
			_reserve(root, blockers, Vector2(landing + 8.5, 0.), half_width + 2.0)
		"rest":
			_camp(centre.distance_to(first), centre.distance_to(last), half_width)
			_reserve(root, blockers, Vector2.ZERO, 4.35)
			for x in [-15., 15.]:
				_reserve(root, blockers, Vector2(x, 0.), 3.7)
	_paving.index()
	var pavement := MeshInstance3D.new()
	pavement.name = "Pavement"
	pavement.mesh = _paving.commit()
	var paint := ShaderMaterial.new()
	paint.shader = GARDEN.PAINT
	pavement.material_override = paint
	pavement.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	pavement.visibility_range_end = 180.
	root.add_child(pavement)
	var nectar := {}
	for kind in _flowers:
		var transforms: Array = _flowers[kind]
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.mesh = GARDEN._mesh(kind)
		mm.instance_count = transforms.size()
		for i in transforms.size():
			mm.set_instance_transform(i, transforms[i])
			GARDEN.butterfly_home(nectar, kind, transforms[i])
		var bed := MultiMeshInstance3D.new()
		bed.name = kind
		bed.multimesh = mm
		bed.visibility_range_end = 62.
		bed.visibility_range_end_margin = 5.
		bed.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		root.add_child(bed)
	GARDEN.plant_butterflies(root, nectar)

# 仅供后续 IslandDecor 随机树石避让，不生成碰撞体。
func _reserve(root: Node3D, blockers: Array, p: Vector2, radius: float) -> void:
	var pos := root.transform * Vector3(p.x, 0., p.y)
	blockers.append({"position": pos, "radius": radius, "kind": "walk"})

func _quad(a: Vector2, b: Vector2, c: Vector2, d: Vector2,
		color: Color, y: float, far_y := INF) -> void:
	var h := y if is_inf(far_y) else far_y
	_paving.set_color(color.srgb_to_linear())
	var p := Vector3(a.x, y, a.y)
	var q := Vector3(c.x, h, c.y)
	_paving.add_vertex(p)
	_paving.add_vertex(Vector3(b.x, y, b.y))
	_paving.add_vertex(q)
	_paving.add_vertex(p)
	_paving.add_vertex(q)
	_paving.add_vertex(Vector3(d.x, h, d.y))

func _tile(a: Vector2, b: Vector2, c: Vector2, d: Vector2, color: Color, height: float) -> void:
	# 斜切边埋入地表，外缘也有厚度。相邻石块的共边四角不会重叠。
	var mid := (a + b + c + d) * .25
	var aa := a.lerp(mid, .063)
	var bb := b.lerp(mid, .063)
	var cc := c.lerp(mid, .063)
	var dd := d.lerp(mid, .063)
	# 路基遮住倒角下的草地，避免宽木板的端缝露绿。
	_quad(a, b, c, d, color.darkened(.48), .008)
	_quad(aa, bb, cc, dd, color, height)
	_quad(a, b, bb, aa, color.darkened(.26), -.012, height)
	_quad(b, c, cc, bb, color.darkened(.12), -.012, height)
	_quad(c, d, dd, cc, color.darkened(.20), -.012, height)
	_quad(d, a, aa, dd, color.darkened(.35), -.012, height)

func _ring(inner: float, outer: float, n: int, color: Color, height: float, shade := .0) -> void:
	for i in n:
		var a := Vector2.from_angle(TAU * i / n)
		var b := Vector2.from_angle(TAU * (i + 1) / n)
		if shade > 0.:
			var tint := color.darkened(_rng.randf_range(0., shade))
			_tile(a * inner, a * outer, b * outer, b * inner, tint, height)
		else:
			_quad(a * inner, a * outer, b * outer, b * inner, color, height)

func _bloom(at: Vector2, tangent: float, kind: String, size: float) -> void:
	if not _flowers.has(kind):
		_flowers[kind] = []
	var yaw := -tangent + _rng.randf_range(-.2, .2) + PI * _rng.randi_range(0, 1)
	var basis := Basis(Vector3.UP, yaw).scaled(Vector3.ONE * size)
	_flowers[kind].append(Transform3D(basis, Vector3(at.x, -.035, at.y)))

# 沿圆台外缘分段种植，给桥头、正面交互点和两侧外出的方向留豁口。
func _beds(main: String, accent: String) -> void:
	for side in [-1., 1.]:
		for i in range(4, 21):
			if i in [10, 11, 12, 17]:
				continue
			var angle: float = (i + .5) * PI / 23. * side
			var away := Vector2.from_angle(angle)
			var p := away * (_radius + .87 + .14 * sin(5. * angle))
			_bloom(p, angle + PI * .5, main if i % 5 < 3 else accent, _rng.randf_range(.88, 1.16))
			if i % 3 == 1:
				_bloom(p + away * .78, angle + PI * .5, "verge_fern", 1.18)

# 首排石板贴合圆台，知识树桥头绕过护栏再转 90°，让步道接入桥台正面。
func _road(u: float, v: float) -> Vector2:
	if u >= _turn_from:
		var angle := (u - _turn_from) / TURN_RADIUS
		var radial := Vector2(sin(angle), -cos(angle))
		return Vector2(_turn_from, TURN_END) + radial * (TURN_RADIUS - .72 * v)
	var flare := 1. - smoothstep(_radius, _radius + 5., u)
	var x := u + (sqrt(_radius * _radius - v * v) - _radius) * flare
	var turn := smoothstep(17., _turn_from, u) if is_finite(_turn_from) else 0.
	return Vector2(x, v * (1. - .28 * turn) + (TURN_END - TURN_RADIUS) * turn)

func _strip(u: float, end: float, left: float, right: float, color: Color, y: float) -> void:
	_tile(_road(u, left), _road(end, left), _road(end, right), _road(u, right), color, y)

func _diamond(at: Vector2, along: Vector2, across: Vector2, color: Color, y: float) -> void:
	_quad(at - along, at - across, at + along, at + across, color, y)

func _borders(length: float, width: float, rows: int, wood: bool) -> void:
	var step := (length - _radius) / rows
	for i in rows:
		var u := _radius + step * i
		var end := u + step
		# 连续的底板遮住弧形台阶与错缝板端相交处的三角缝。
		var base_width := width - .62
		_quad(_road(u,-base_width), _road(end,-base_width), _road(end,base_width), _road(u,base_width),
				WALNUT.darkened(.48) if wood else SLATE, .014)
		for side in [-1., 1.]:
			var v: float = side * (width - .5)
			var edge := WALNUT if wood else SANDSTONE
			_strip(u, end, v - .2, v + .2, edge.darkened(_rng.randf_range(0., .18)), .062)
			var rim: float = side * (width - .94)
			_strip(u, end, rim - .24, rim + .24, JADE if not wood else edge, .043)
			_strip(u, end, rim - .056, rim + .056, BRASS, .058)
			var p := _road(u + .5 * step, rim)
			var axis := _road(u, rim).direction_to(_road(end, rim))
			var normal := Vector2(-axis.y, axis.x)
			if wood or i % 2 == 1:
				_diamond(p, axis * (.14 if wood else .23), normal * .13, BRASS, .07)
			var outside: float = side * (width - .11)
			var depth := _rng.randf_range(.17, .29)
			var tint := SLATE.lerp(LIMESTONE, _rng.randf_range(.25, .68))
			_strip(u, end, outside - depth, outside + depth, tint, .095)
			if i == 0 or i >= rows - 1 or (not wood and i in [5, 6, 12]):
				continue
			if side > 0. and u > _turn_from - 3.:
				continue
			var bed := _road(u + step * .5, side * (width + 1.02))
			var kind := "verge_gold" if wood else "verge_blue"
			_bloom(bed, axis.angle(), kind if i % 4 else "verge_coral", _rng.randf_range(.83, 1.07))
			if i % 3 == 1:
				_bloom(bed + normal * side * .86, axis.angle(), "verge_fern", 1.05)

func _tree_walk(width: float) -> void:
	# 对齐 living_tree 的青金嵌线与棱形纹样，保留台阶本身。
	_ring(8.5, 8.92, 72, SANDSTONE, .064, .12)
	_ring(8.92, 9.98, 72, LIMESTONE, .054, .10)
	_ring(9.98, 10.36, 72, JADE, .05)
	_ring(10.09, 10.17, 72, BRASS, .063)
	_ring(10.36, 10.47, 72, SANDSTONE, .065)
	for i in 24:
		var axis := Vector2.from_angle((i + .5) * TAU / 24.)
		var normal := Vector2(-axis.y, axis.x)
		_diamond(axis * 9.45, axis * .39, normal * .56, JADE, .067)
		_diamond(axis * 9.45, axis * .22, normal * .28, BRASS, .08)
	var length := _turn_from + TURN_RADIUS * PI * .5
	var dy := width - 1.18
	var step := (length - _radius) / 24.
	for i in 24:
		var u := _radius + step * i
		var v := -dy
		for j in 5:
			# 交错缝的暖色砂岩，桥头方向有两枚内嵌叶形路花。
			var next := minf(dy, v + dy * (.25 if j == 0 and i % 2 else .5))
			var tint := LIMESTONE.lerp(SANDSTONE, _rng.randf_range(.05, .65))
			_strip(u, u + step, v, next, tint, .044)
			if next >= dy:
				break
			v = next
	for u in [15., 22.]:
		var centre := _road(u, 0.)
		for i in 8:
			var axis := Vector2.from_angle(TAU * i / 8.)
			var normal := Vector2(-axis.y, axis.x)
			var tint := JADE if i % 2 else SANDSTONE
			_diamond(centre + axis * .74, axis * .54, normal * .24, tint, .058)
		_diamond(centre, Vector2(.39, 0), Vector2(0, .39), BRASS, .067)
	_borders(length, width, 24, false)
	_beds("verge_blue", "verge_gold")

func _quay(distance: float, width: float) -> void:
	# 从空艇泊台绕至前方登艇位，侧面用短板拼接，内外压黄铜包边。
	_ring(6.04, 6.63, 96, WALNUT, .064, .18)
	_ring(6.4, 6.51, 96, BRASS, .077)
	_ring(6.63, 8.32, 96, TEAK, .05, .16)
	_ring(8.32, 9.78, 96, TEAK.lightened(.08), .05, .2)
	_ring(9.78, 10.29, 96, WALNUT, .072, .15)
	_ring(9.83, 9.92, 96, BRASS, .085)
	for i in 48:
		var axis := Vector2.from_angle((i + .25) * TAU / 48.)
		_diamond(axis * 10.09, axis * .094, Vector2(-axis.y, axis.x) * .094, BRASS, .087)
	# 八角罗盘位于交互点脚下，主、副指针分色。
	var centre := Vector2(-8.15, 0.)
	for i in 8:
		var axis := Vector2.from_angle(TAU * i / 8.)
		var arm := axis * (1.51 if i % 2 == 0 else .92)
		var cross := Vector2(-axis.y, axis.x) * .26
		var tint := BRASS if i % 2 == 0 else LIMESTONE
		_quad(centre, centre + arm * .21 - cross, centre + arm, centre + arm * .21 + cross, tint, .064)
	_diamond(centre, Vector2(.36, 0), Vector2(0, .36), JADE, .076)
	var length := distance - .96
	var step := (length - _radius) / 16.
	var dy := width - 1.18
	for i in 16:
		var u := _radius + i * step
		var joint := _rng.randf_range(-1., 1.)
		_strip(u, u + step, -dy, joint, TEAK.darkened(_rng.randf_range(0., .19)), .046)
		_strip(u, u + step, joint, dy, TEAK.darkened(_rng.randf_range(0., .19)), .046)
		for side in [-1., 1.]:
			var pin := _road(u + step * .5, side * (dy - .17))
			_diamond(pin, Vector2(.059, 0), Vector2(0, .059), BRASS, .059)
	_borders(length, width, 7, true)
	_beds("verge_coral", "verge_gold")

# 草地上的不规则八边踏石，内圈略微抬高，四角保留植被。
func _step(at: Vector2, extent: Vector2, angle: float) -> void:
	var stone := LIMESTONE.lerp(SLATE, _rng.randf_range(.08, .57))
	var height := _rng.randf_range(.033, .061)
	var points := PackedVector2Array()
	for i in 8:
		var offset := Vector2.from_angle(TAU * (i + .5) / 8.) * extent
		points.append(at + (offset * _rng.randf_range(.91, 1.06)).rotated(angle))
	for i in 8:
		var a := points[i]
		var b := points[(i + 1) % 8]
		var aa := a.lerp(at, .10)
		var bb := b.lerp(at, .10)
		_quad(a, b, bb, aa, stone.darkened(.24), -.012, height)
		if i % 2 == 0:
			_quad(at, aa, bb, points[(i + 2) % 8].lerp(at, .10), stone, height)

func _camp(west: float, east: float, width: float) -> void:
	# 西桥斜接，东桥与道路共线。补齐原道路两个端点和桥台之间的草地。
	# 营火和纸条在南侧探索点。中央落脚区用同一张铺装网格拼出日轮。
	# 内外图案共边，不在地面上叠一层共面的贴花。
	for i in 24:
		var a := Vector2.from_angle(TAU * i / 24.)
		var b := Vector2.from_angle(TAU * (i + 1) / 24.)
		var tip := a * (1.04 if i % 2 == 0 else .48)
		var next := b * (.48 if i % 2 == 0 else 1.04)
		_quad(tip, a * 1.15, b * 1.15, next, JADE, .06)
		_paving.set_color((BRASS if i % 2 == 0 else LIMESTONE).srgb_to_linear())
		_paving.add_vertex(Vector3(0., .06, 0.))
		_paving.add_vertex(Vector3(tip.x, .06, tip.y))
		_paving.add_vertex(Vector3(next.x, .06, next.y))
	_ring(1.15, 1.23, 24, BRASS, .06)
	_ring(1.23, 1.34, 24, JADE, .06)
	_ring(1.34, 1.74, 24, SLATE, .065, .12)
	_ring(1.74, 2.82, 24, SANDSTONE, .046, .12)
	_ring(2.82, 4.27, 32, LIMESTONE, .043, .2)
	for side in [-1., 1.]:
		var end := (west + 2.95) if side > 0 else (east + 2.49)
		var dx := (end - 4.1) / 10.
		for i in 10:
			var u := 4.1 + (i + .5) * dx
			var bend: float = .37 * sin((u - 4.) * .44) * side
			if side > 0:
				bend -= .58 * smoothstep(13., end, u)
			var span := (width - .55) * (1. - .14 * smoothstep(12., end, u))
			for j in range(-1, 2):
				var v: float = j * span * .66 + bend
				var p := Vector2(side * u, v)
				_step(p, Vector2(dx * .48, span * .32), _rng.randf_range(-.085, .085))
			if i >= 7:
				continue
			for edge in [-1., 1.]:
				var border := Vector2(side * u, bend + edge * (span + .17))
				if i % 3 != 1:
					_step(border, Vector2(.51, .27), _rng.randf_range(-.36, .36))
				var p := border + Vector2(_rng.randf_range(-.18, .18), edge * _rng.randf_range(.81, 1.24))
				_bloom(p, 0., "verge_coral" if i < 4 else "verge_blue", _rng.randf_range(.83, 1.09))
				if i % 3 == 1:
					_bloom(p + Vector2(.17, edge * .82), 0., "verge_fern", 1.17)
		_bloom(Vector2(2.31 * side, -4.63), .32 * side, "verge_blue", 1.04)
		_bloom(Vector2(1.25 * side, 4.88), -.18 * side, "verge_coral", 1.14)
	_bloom(Vector2(0, 5.24), 0., "verge_fern", 1.07)
	# +Z 世界方向是营地南侧探索点，局部为 -Z。
	_step(Vector2(-.12, -4.87), Vector2(1.05, .57), -.13)
	_step(Vector2(.17, -5.91), Vector2(.97, .48), .11)
