class_name AssetLoader
extends Node3D
## 只加载 Asset Manifest 中真实存在的 GLB；不生成随机模型。
## Asset Manifest 的 runtime.yawDeg 会应用；家具/墙体需要时可由参数覆盖。

var _scene_cache: Dictionary = {}

func spawn(asset_id: String, parent: Node3D, pos: Vector3, yaw_override: Variant = null, scale_factor: float = 1.0, collide: bool = false, use_runtime_scale: bool = false) -> Node3D:
	var path := WorldAdapter.get_asset_path(asset_id)
	if not ResourceLoader.exists(path):
		push_warning("[AssetLoader] 缺失 GLB: %s (%s)" % [asset_id, path])
		return null
	var packed: PackedScene = _scene_cache.get(path, null)
	if packed == null:
		packed = load(path) as PackedScene
		if packed == null:
			push_warning("[AssetLoader] 无法加载 GLB: %s" % path)
			return null
		_scene_cache[path] = packed
	var instance := packed.instantiate()
	if instance == null:
		return null
	var slug := str(WorldAdapter.get_asset(asset_id).get("slug", asset_id))
	instance.name = "Asset_" + slug
	instance.position = pos
	var effective_scale := scale_factor
	if use_runtime_scale:
		var runtime_scale := float(WorldAdapter.get_asset(asset_id).get("runtime", {}).get("scale", 1.0))
		if runtime_scale > 0.0:
			effective_scale *= runtime_scale
	instance.scale = Vector3.ONE * effective_scale
	var yaw := WorldAdapter.get_asset_runtime_yaw(asset_id)
	if yaw_override != null:
		yaw = float(yaw_override)
	yaw = fmod(yaw, 360.0)
	if yaw > 180.0:
		yaw -= 360.0
	if yaw < -180.0:
		yaw += 360.0
	instance.rotation_degrees.y = yaw
	parent.add_child(instance)
	instance.add_to_group("asset_instance")
	if collide:
		var size := WorldAdapter.get_asset_size(asset_id) * effective_scale
		Geo.add_box_collision(parent, size, pos + Vector3(0, size.y * 0.5, 0), 0.0, instance.name + "_Collision")
	return instance

func spawn_group(asset_id: String, parent: Node3D, positions: Array, yaw_override: Variant = null, scale_factor: float = 1.0, collide: bool = false) -> Array[Node3D]:
	var result: Array[Node3D] = []
	for position_value in positions:
		if typeof(position_value) == TYPE_VECTOR3:
			var node := spawn(asset_id, parent, position_value, yaw_override, scale_factor, collide)
			if node != null:
				result.append(node)
	return result

func get_cached_scene_count() -> int:
	return _scene_cache.size()
