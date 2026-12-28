extends RefCounted
## 地表/岩壁/道路的表面细节材质。
## 这些面在等距视角下占画面面积最大，纯平涂会把建筑细节全部拉低成“色块”。
## 运行时时生成可平铺的草地、石砌铺装与岩面法线，不引入外部贴图资源。

static var _grass_albedo: NoiseTexture2D = null
static var _grass_normal: NoiseTexture2D = null
static var _rock_normal: NoiseTexture2D = null
static var _foliage_normal: NoiseTexture2D = null
static var _asphalt_albedo: NoiseTexture2D = null
static var _paving_albedo: ImageTexture = null
static var _cache: Dictionary = {}

## 草地：UV 由使用方按“世界米”写入，uv1_scale 把 1 单位换算成 2m 一个循环。
static func grass_material() -> StandardMaterial3D:
	if _cache.has("grass"):
		return _cache["grass"]
	var mat := StandardMaterial3D.new()
	mat.vertex_color_use_as_albedo = true
	mat.albedo_texture = _grass_albedo_texture()
	mat.uv1_scale = Vector3(0.62, 0.62, 1.0)
	mat.normal_enabled = true
	mat.normal_texture = _grass_normal_texture()
	mat.normal_scale = 1.10
	mat.roughness = 0.96
	mat.metallic = 0.0
	mat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	_cache["grass"] = mat
	return mat

## 草地边沿/斜坡：没有 UV，用世界三平面投影。
static func grass_triplanar_material() -> StandardMaterial3D:
	if _cache.has("grass_tri"):
		return _cache["grass_tri"]
	var mat := StandardMaterial3D.new()
	mat.vertex_color_use_as_albedo = true
	mat.albedo_texture = _grass_albedo_texture()
	mat.uv1_triplanar = true
	mat.uv1_world_triplanar = true
	mat.uv1_scale = Vector3(0.62, 0.62, 0.62)
	mat.normal_enabled = true
	mat.normal_texture = _grass_normal_texture()
	mat.normal_scale = 1.10
	mat.roughness = 0.96
	mat.metallic = 0.0
	mat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	_cache["grass_tri"] = mat
	return mat

## 树冠叶簇法线：给纯色低模树冠一点叶片起伏和明暗，不再是一整团塑料绿。
static func foliage_normal() -> NoiseTexture2D:
	if _foliage_normal != null:
		return _foliage_normal
	var noise := FastNoiseLite.new()
	noise.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	noise.frequency = 0.22
	noise.fractal_type = FastNoiseLite.FRACTAL_FBM
	noise.fractal_octaves = 2
	noise.fractal_gain = 0.55
	var tex := NoiseTexture2D.new()
	tex.width = 128
	tex.height = 128
	tex.seamless = true
	tex.generate_mipmaps = true
	tex.as_normal_map = true
	tex.bump_strength = 1.1
	tex.noise = noise
	_foliage_normal = tex
	return tex

## 岩壁/火山锥/洞窟地面：世界三平面，强一点的法线，形成岩层颗粒。
static func rock_material() -> StandardMaterial3D:
	if _cache.has("rock"):
		return _cache["rock"]
	var mat := StandardMaterial3D.new()
	mat.vertex_color_use_as_albedo = true
	mat.uv1_triplanar = true
	mat.uv1_world_triplanar = true
	mat.uv1_scale = Vector3(0.22, 0.22, 0.22)
	mat.normal_enabled = true
	mat.normal_texture = _rock_normal_texture()
	mat.normal_scale = 1.15
	mat.roughness = 0.95
	mat.metallic = 0.0
	mat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	_cache["rock"] = mat
	return mat

## 柏油车道：深灰细颗粒，世界三平面；配白色边线用于城市主路。
static func asphalt_material() -> StandardMaterial3D:
	if _cache.has("asphalt"):
		return _cache["asphalt"]
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color("#3F4448")
	mat.albedo_texture = _asphalt_albedo_texture()
	mat.uv1_triplanar = true
	mat.uv1_world_triplanar = true
	mat.uv1_scale = Vector3(0.85, 0.85, 0.85)
	mat.normal_enabled = true
	mat.normal_texture = _rock_normal_texture()
	mat.normal_scale = 0.22
	mat.roughness = 0.96
	mat.metallic = 0.0
	mat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	_cache["asphalt"] = mat
	return mat

## 石板道路/庭院：程序化石砌铺装，按底色缓存。
static func paving_material(color: Color) -> StandardMaterial3D:
	var key := "paving|" + color.to_html(true)
	if _cache.has(key):
		return _cache[key]
	var mat := StandardMaterial3D.new()
	mat.albedo_color = color
	mat.albedo_texture = _paving_texture()
	mat.uv1_triplanar = true
	mat.uv1_world_triplanar = true
	mat.uv1_scale = Vector3(0.18, 0.18, 0.18)
	mat.normal_enabled = true
	mat.normal_texture = _rock_normal_texture()
	mat.normal_scale = 0.55
	mat.roughness = 0.90
	mat.metallic = 0.0
	mat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	_cache[key] = mat
	return mat

# ——————————————————————————————————————————————
# 贴图生成
# ——————————————————————————————————————————————

static func _grass_albedo_texture() -> NoiseTexture2D:
	if _grass_albedo != null:
		return _grass_albedo
	var noise := FastNoiseLite.new()
	noise.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	noise.frequency = 0.055
	noise.fractal_type = FastNoiseLite.FRACTAL_FBM
	noise.fractal_octaves = 3
	noise.fractal_gain = 0.55
	var ramp := Gradient.new()
	ramp.set_color(0, Color(0.74, 0.77, 0.69))
	ramp.set_color(1, Color(1.0, 1.0, 0.97))
	var tex := NoiseTexture2D.new()
	tex.width = 256
	tex.height = 256
	tex.seamless = true
	tex.generate_mipmaps = true
	tex.color_ramp = ramp
	tex.noise = noise
	_grass_albedo = tex
	return tex

static func _grass_normal_texture() -> NoiseTexture2D:
	if _grass_normal != null:
		return _grass_normal
	var noise := FastNoiseLite.new()
	noise.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	noise.frequency = 0.16
	noise.fractal_type = FastNoiseLite.FRACTAL_FBM
	noise.fractal_octaves = 2
	noise.fractal_gain = 0.50
	var tex := NoiseTexture2D.new()
	tex.width = 256
	tex.height = 256
	tex.seamless = true
	tex.generate_mipmaps = true
	tex.as_normal_map = true
	tex.bump_strength = 1.35
	tex.noise = noise
	_grass_normal = tex
	return tex

static func _asphalt_albedo_texture() -> NoiseTexture2D:
	if _asphalt_albedo != null:
		return _asphalt_albedo
	var noise := FastNoiseLite.new()
	noise.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	noise.frequency = 0.38
	noise.fractal_type = FastNoiseLite.FRACTAL_FBM
	noise.fractal_octaves = 2
	noise.fractal_gain = 0.5
	var ramp := Gradient.new()
	ramp.set_color(0, Color(0.86, 0.86, 0.86))
	ramp.set_color(1, Color(1.0, 1.0, 1.0))
	var tex := NoiseTexture2D.new()
	tex.width = 128
	tex.height = 128
	tex.seamless = true
	tex.generate_mipmaps = true
	tex.color_ramp = ramp
	tex.noise = noise
	_asphalt_albedo = tex
	return tex

static func _rock_normal_texture() -> NoiseTexture2D:
	if _rock_normal != null:
		return _rock_normal
	var noise := FastNoiseLite.new()
	noise.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	noise.frequency = 0.085
	noise.fractal_type = FastNoiseLite.FRACTAL_FBM
	noise.fractal_octaves = 4
	noise.fractal_gain = 0.46
	var tex := NoiseTexture2D.new()
	tex.width = 256
	tex.height = 256
	tex.seamless = true
	tex.generate_mipmaps = true
	tex.as_normal_map = true
	tex.bump_strength = 1.9
	tex.noise = noise
	_rock_normal = tex
	return tex

## 256×256、4×4 块石板：块间深缝 + 块内明暗差异 + 细颗粒。
static func _paving_texture() -> ImageTexture:
	if _paving_albedo != null:
		return _paving_albedo
	const SIZE := 256
	const CELL := 64
	var image := Image.create_empty(SIZE, SIZE, false, Image.FORMAT_RGB8)
	for y in SIZE:
		var cy := int(y / CELL)
		for x in SIZE:
			var cx := int(x / CELL)
			var jitter := float(_hash2(cx * 7 + 3, cy * 13 + 5) % 100) / 100.0
			var tone := 0.93 + jitter * 0.11
			var lx := x % CELL
			var ly := y % CELL
			var edge := minf(minf(float(lx), float(CELL - 1 - lx)), minf(float(ly), float(CELL - 1 - ly)))
			if edge < 4.0:
				tone *= 0.74
			elif edge < 7.0:
				tone *= 0.91
			var grain := float(_hash2(x * 3 + 1, y * 5 + 7) % 100) / 100.0
			tone *= 0.975 + grain * 0.045
			image.set_pixel(x, y, Color(tone, tone, tone))
	image.generate_mipmaps()
	_paving_albedo = ImageTexture.create_from_image(image)
	return _paving_albedo

static func _hash2(x: int, y: int) -> int:
	var h := (x * 374761393 + y * 668265263) ^ (x << 13)
	h = (h ^ (h >> 13)) * 1274126177
	return absi(h ^ (h >> 16))
