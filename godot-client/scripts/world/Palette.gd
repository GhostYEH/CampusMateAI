class_name Palette
extends RefCounted
## 统一风格色板。数值来自 assets/manifest/style-profile.json 的 Polished Stylized Isometric 2.5D。

static var _material_cache: Dictionary = {}

static func background() -> Color:
	return Color(0.969, 0.949, 0.906, 1.0)

static func ground() -> Color:
	return Color(0.902, 0.867, 0.800, 1.0)

static func ivory() -> Color:
	return Color(0.918, 0.863, 0.769, 1.0)

static func ivory_light() -> Color:
	return Color(0.980, 0.953, 0.890, 1.0)

static func stone() -> Color:
	return Color(0.835, 0.788, 0.706, 1.0)

static func stone_dark() -> Color:
	return Color(0.635, 0.580, 0.502, 1.0)

static func teal() -> Color:
	return Color(0.157, 0.510, 0.471, 1.0)

static func teal_dark() -> Color:
	return Color(0.094, 0.329, 0.310, 1.0)

static func teal_light() -> Color:
	return Color(0.376, 0.690, 0.647, 1.0)

static func gold() -> Color:
	return Color(0.776, 0.498, 0.176, 1.0)

static func gold_light() -> Color:
	return Color(0.902, 0.686, 0.365, 1.0)

static func ink() -> Color:
	return Color(0.145, 0.157, 0.145, 1.0)

static func water() -> Color:
	return Color(0.275, 0.596, 0.580, 1.0)

static func grass() -> Color:
	return Color(0.553, 0.663, 0.478, 1.0)

static func danger() -> Color:
	return Color(0.706, 0.278, 0.216, 1.0)

static func success() -> Color:
	return Color(0.278, 0.510, 0.337, 1.0)

# —— 户外景观扩展色。只服务程序化场景，不改变 WorldSpec 的区域主色。 ——
static func lawn() -> Color:
	return Color(0.604, 0.682, 0.506, 1.0)

static func lawn_dark() -> Color:
	return Color(0.471, 0.565, 0.396, 1.0)

static func lawn_light() -> Color:
	return Color(0.720, 0.772, 0.592, 1.0)

static func roof_teal() -> Color:
	return Color(0.224, 0.514, 0.482, 1.0)

static func roof_deep() -> Color:
	return Color(0.137, 0.365, 0.345, 1.0)

static func wood() -> Color:
	return Color(0.510, 0.365, 0.235, 1.0)

static func wood_dark() -> Color:
	return Color(0.322, 0.224, 0.145, 1.0)

static func water_deep() -> Color:
	return Color(0.180, 0.435, 0.443, 1.0)

static func water_light() -> Color:
	return Color(0.455, 0.733, 0.686, 1.0)

static func sky_top() -> Color:
	return Color(0.353, 0.565, 0.557, 1.0)

static func sky_horizon() -> Color:
	return Color(0.945, 0.878, 0.757, 1.0)

static func hill_far() -> Color:
	return Color(0.553, 0.643, 0.541, 1.0)

static func hill_near() -> Color:
	return Color(0.443, 0.553, 0.424, 1.0)

static func material(color: Color, emission: Color = Color(0, 0, 0, 0), alpha: float = 1.0, unshaded: bool = false) -> StandardMaterial3D:
	var key := "%s|%s|%.3f|%s" % [color.to_html(true), emission.to_html(true), alpha, str(unshaded)]
	if _material_cache.has(key):
		return _material_cache[key]
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(color.r, color.g, color.b, alpha)
	mat.roughness = 0.82
	mat.metallic = 0.0
	if alpha < 1.0:
		mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	if unshaded:
		mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	if emission.a > 0.0 or emission.r + emission.g + emission.b > 0.0:
		mat.emission_enabled = true
		mat.emission = emission
		mat.emission_energy_multiplier = 0.55
	_material_cache[key] = mat
	return mat
