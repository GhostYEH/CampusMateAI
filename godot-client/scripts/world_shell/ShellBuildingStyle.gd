class_name ShellBuildingStyle
extends RefCounted
## 建筑表皮统一处理。
## GLB 建筑原本是纯色 colormap + 高粗糙度平涂，等距视角下像塑料盒；
## 这里在运行时给墙面/屋顶补细节法线、边缘光和分区色调，并加实体基座，
## 让同一批 GLB 在不同主题岛上有材质差异。不新增贴图文件，全部运行时生成。

static var _detail_normal: NoiseTexture2D = null
static var _detail_albedo: NoiseTexture2D = null
static var _material_cache: Dictionary = {}
static var _wall_style_cache: Dictionary = {}

const WALL_TINTS := {
	"world": Color(1.0, 0.955, 0.878),
	"science": Color(0.918, 0.982, 0.962),
	"workshop": Color(0.998, 0.916, 0.840),
	"nature": Color(0.938, 1.0, 0.928),
	"observation": Color(0.930, 0.976, 1.0),
	"history": Color(1.0, 0.944, 0.852),
	"life": Color(1.0, 0.952, 0.872),
	"challenge": Color(1.0, 0.914, 0.882),
}

const ROOF_COLORS := {
	"world": Color(0.435, 0.615, 0.575),
	"science": Color(0.365, 0.592, 0.565),
	"workshop": Color(0.690, 0.462, 0.325),
	"nature": Color(0.435, 0.552, 0.392),
	"observation": Color(0.408, 0.545, 0.655),
	"history": Color(0.565, 0.462, 0.408),
	"life": Color(0.670, 0.515, 0.330),
	"challenge": Color(0.552, 0.352, 0.318),
}

const TRIM_COLORS := {
	"world": Color(0.560, 0.520, 0.455),
	"science": Color(0.500, 0.545, 0.515),
	"workshop": Color(0.545, 0.462, 0.375),
	"nature": Color(0.475, 0.505, 0.420),
	"observation": Color(0.470, 0.520, 0.565),
	"history": Color(0.535, 0.478, 0.420),
	"life": Color(0.565, 0.505, 0.408),
	"challenge": Color(0.520, 0.428, 0.395),
}

## 运行时生成的可平铺细颗粒法线，给墙面/屋顶/石作增加“表面而不是色块”的观感。
static func detail_normal() -> NoiseTexture2D:
	if _detail_normal != null:
		return _detail_normal
	var noise := FastNoiseLite.new()
	noise.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	noise.frequency = 0.022
	noise.fractal_type = FastNoiseLite.FRACTAL_FBM
	noise.fractal_octaves = 3
	noise.fractal_gain = 0.42
	var tex := NoiseTexture2D.new()
	tex.width = 128
	tex.height = 128
	tex.seamless = true
	tex.generate_mipmaps = true
	tex.as_normal_map = true
	tex.bump_strength = 1.0
	tex.noise = noise
	_detail_normal = tex
	return tex

## 低频明暗斑驳：用乘法叠加，给平涂墙面一点旧化和不均匀感（0.84—1.0）。
static func detail_albedo() -> NoiseTexture2D:
	if _detail_albedo != null:
		return _detail_albedo
	var noise := FastNoiseLite.new()
	noise.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	noise.frequency = 0.018
	noise.fractal_type = FastNoiseLite.FRACTAL_FBM
	noise.fractal_octaves = 3
	noise.fractal_gain = 0.5
	var ramp := Gradient.new()
	ramp.set_color(0, Color(0.70, 0.70, 0.70))
	ramp.set_color(1, Color(1.0, 1.0, 1.0))
	var tex := NoiseTexture2D.new()
	tex.width = 128
	tex.height = 128
	tex.seamless = true
	tex.generate_mipmaps = true
	tex.noise = noise
	tex.color_ramp = ramp
	_detail_albedo = tex
	return tex

## 给程序化建筑（天文台塔身、石基等）使用的灰泥材质。
static func plaster_material(color: Color, roughness: float = 0.82) -> StandardMaterial3D:
	var key := "plaster|%s|%.2f" % [color.to_html(true), roughness]
	if _material_cache.has(key):
		return _material_cache[key]
	var mat := StandardMaterial3D.new()
	mat.albedo_color = color
	mat.roughness = roughness
	mat.metallic = 0.0
	mat.detail_enabled = true
	mat.detail_uv_layer = BaseMaterial3D.DETAIL_UV_2
	mat.detail_normal = detail_normal()
	mat.uv2_triplanar = true
	mat.uv2_triplanar_sharpness = 4.0
	mat.uv2_scale = Vector3(0.36, 0.36, 0.36)
	mat.rim_enabled = true
	mat.rim = 0.16
	mat.rim_tint = 0.45
	_material_cache[key] = mat
	return mat

## 处理一个已实例化的 GLB 建筑：按材质名分类上墙、屋顶、玻璃、招牌。
static func style_glb(instance: Node3D, category: String, accent: Color) -> void:
	if instance == null:
		return
	_walk(instance, category, accent)

static func _walk(node: Node, category: String, accent: Color) -> void:
	if node is MeshInstance3D:
		var mi := node as MeshInstance3D
		if mi.mesh != null:
			var sz := mi.mesh.get_aabb().size
			if sz.y < 0.28 and maxf(sz.x, sz.z) > 2.0 and mi.name.to_lower().contains("colormap"):
				mi.visible = false
		_style_mesh(mi, category, accent)
	for child in node.get_children():
		_walk(child, category, accent)

## 程序化设施的后处理：给不透明平涂网格补石作/灰泥细节。
## 纹理、透明、发光、水体、植被一律跳过，避免破坏原设计。
static func style_procedural(root: Node3D, category: String) -> void:
	if root == null:
		return
	_walk_procedural(root, category, false)

static func _walk_procedural(node: Node, category: String, under_styled_glb: bool) -> void:
	var styled_here := under_styled_glb or node.has_meta("shell_building_styled")
	if node is MeshInstance3D and not styled_here:
		_style_procedural_mesh(node as MeshInstance3D, category)
	for child in node.get_children():
		_walk_procedural(child, category, styled_here)

static func _style_procedural_mesh(mi: MeshInstance3D, category: String) -> void:
	if mi.material_override != null:
		return
	var mesh := mi.mesh
	if mesh == null or mesh.get_surface_count() != 1:
		return
	# 小摆件不做细节材质，避免为几厘米的部件增加纹理采样和绘制成本。
	var bounds := mesh.get_aabb().size
	if maxf(bounds.x, maxf(bounds.y, bounds.z)) < 1.2:
		return
	var mat := mi.get_surface_override_material(0)
	if mat == null:
		mat = mesh.surface_get_material(0)
	var base := mat as BaseMaterial3D
	if base == null or base.albedo_texture != null:
		return
	if base.transparency != BaseMaterial3D.TRANSPARENCY_DISABLED:
		return
	if base.shading_mode == BaseMaterial3D.SHADING_MODE_UNSHADED:
		return
	if base.emission_enabled and base.emission_energy_multiplier > 0.0:
		return
	var node_name := mi.name.to_lower()
	for blocked in ["glass", "window", "lamp", "beacon", "lantern", "light", "glow", "water", "pond", "lake", "stream", "fire", "flame", "lava", "smoke", "cloud", "mist", "spark", "leaf", "tree", "bush", "flower", "grass", "vine", "moss"]:
		if node_name.contains(blocked):
			return
	var color := base.albedo_color
	var roughness := base.roughness
	if node_name.contains("roof") or node_name.contains("awning") or node_name.contains("canopy"):
		roughness = 0.70
	elif node_name.contains("plinth") or node_name.contains("floor") or node_name.contains("base") or node_name.contains("step") or node_name.contains("stair") or node_name.contains("path"):
		roughness = 0.90
	else:
		roughness = clampf(roughness, 0.78, 0.90)
	mi.material_override = plaster_material(color, roughness)

static func _style_mesh(mi: MeshInstance3D, category: String, accent: Color) -> void:
	var mesh := mi.mesh
	if mesh == null:
		return
	for surface in mesh.get_surface_count():
		var source := mesh.surface_get_material(surface) as BaseMaterial3D
		if source == null:
			continue
		var key := "%d|%s" % [source.get_instance_id(), category]
		var styled: StandardMaterial3D = _wall_style_cache.get(key, null)
		if styled == null:
			styled = source.duplicate() as StandardMaterial3D
			if styled == null:
				continue
			_apply_style(styled, category, accent)
			_wall_style_cache[key] = styled
		mi.set_surface_override_material(surface, styled)

static func _apply_style(mat: StandardMaterial3D, category: String, accent: Color) -> void:
	var material_name := mat.resource_name.to_lower()
	mat.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	if material_name.contains("glass"):
		mat.albedo_color = Color(0.40, 0.585, 0.565, 0.70)
		mat.roughness = 0.10
		mat.metallic = 0.08
		mat.rim_enabled = true
		mat.rim = 0.30
		mat.rim_tint = 0.75
		mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		mat.cull_mode = BaseMaterial3D.CULL_DISABLED
		mat.emission_enabled = true
		mat.emission = Color(0.30, 0.48, 0.46)
		mat.emission_energy_multiplier = 0.30
		return
	if material_name.contains("roof"):
		mat.albedo_color = ROOF_COLORS.get(category, ROOF_COLORS["world"])
		mat.roughness = 0.72
		mat.metallic = 0.06
		mat.rim_enabled = true
		mat.rim = 0.16
		mat.rim_tint = 0.35
		_add_detail(mat, 0.20)
		return
	if material_name.contains("sign"):
		mat.roughness = 0.60
		mat.rim_enabled = true
		mat.rim = 0.12
		mat.rim_tint = 0.5
		mat.emission_enabled = true
		mat.emission = accent * 0.6
		mat.emission_energy_multiplier = 0.28
		return
	# 墙体：保留原 colormap 颜色，叠加主题轻微色调、粗糙度与颗粒法线。
	mat.albedo_color = WALL_TINTS.get(category, WALL_TINTS["world"])
	mat.roughness = 0.86
	mat.metallic = 0.0
	mat.rim_enabled = true
	mat.rim = 0.18
	mat.rim_tint = 0.42
	_add_detail(mat, 0.30)

static func _add_detail(mat: StandardMaterial3D, scale: float) -> void:
	mat.detail_enabled = true
	mat.detail_uv_layer = BaseMaterial3D.DETAIL_UV_2
	mat.detail_albedo = detail_albedo()
	mat.detail_blend_mode = BaseMaterial3D.BLEND_MODE_MUL
	mat.detail_normal = detail_normal()
	mat.uv2_triplanar = true
	mat.uv2_triplanar_sharpness = 4.0
	mat.uv2_scale = Vector3(scale, scale, scale)

## 给 GLB 建筑补一圈石质基座：比墙面略宽、略深，压住“盒子直接插进草地”的感觉。
static func dress_plinth(root: Node3D, size: Vector3, category: String) -> void:
	if root == null:
		return
	if size.x < 2.5 or size.z < 2.5:
		return
	var trim: Color = TRIM_COLORS.get(category, TRIM_COLORS["world"])
	var width := size.x * 0.92
	var depth := size.z * 0.92
	var plinth := Geo.box(root, Vector3(width + 0.80, 0.58, depth + 0.80), Vector3(0.0, 0.29, 0.0), trim.darkened(0.25), "FacadePlinth", false)
	if plinth != null:
		plinth.material_override = plaster_material(trim.darkened(0.25), 0.92)
	var cap := Geo.box(root, Vector3(width + 0.58, 0.14, depth + 0.58), Vector3(0.0, 0.64, 0.0), trim.lightened(0.06), "FacadePlinthCap", false)
	if cap != null:
		cap.material_override = plaster_material(trim.lightened(0.06), 0.86)
