extends Camera3D
## Fixed Isometric Follow Camera — 正交，45° 方位，35.264° 仰角。
## 不旋转、不缩放；仅平滑跟随玩家。

var target: Node3D
var follow_offset := Vector3(16.0, 16.8, 16.0)
var look_offset := Vector3(0.0, 0.8, 0.0)
var follow_smooth := 7.0
var base_size := 24.0
var overview_enabled := false

func _ready() -> void:
	projection = PROJECTION_ORTHOGONAL
	current = true
	near = 0.1
	far = 420.0
	size = 24.0
	rotation_degrees = Vector3(-35.264, 45.0, 0.0)

func setup(target_node: Node3D, ortho_size: float = 24.0) -> void:
	target = target_node
	base_size = ortho_size
	overview_enabled = false
	size = ortho_size
	snap_to_target()

func set_overview(enabled: bool, center: Vector3, overview_size: float = 78.0) -> void:
	overview_enabled = enabled
	if enabled:
		size = overview_size
		# 正交相机离得越远，需要抬得越高：按全景尺寸推导吊臂长度与远裁剪面。
		var arm := clampf(overview_size * 0.82, 70.0, 900.0)
		var dir := Vector3(62.0, 70.0, 62.0).normalized()
		far = maxf(420.0, arm * 4.2)
		global_position = center + dir * arm
		look_at(center, Vector3.UP)
	else:
		size = base_size
		far = 420.0
		snap_to_target()

func snap_to_target() -> void:
	if target == null:
		return
	global_position = target.global_position + follow_offset
	look_at(target.global_position + look_offset, Vector3.UP)

func _process(delta: float) -> void:
	if overview_enabled:
		return
	if target == null or not is_instance_valid(target):
		return
	var desired := target.global_position + follow_offset
	var weight := 1.0 - exp(-follow_smooth * delta)
	global_position = global_position.lerp(desired, weight)
	look_at(target.global_position + look_offset, Vector3.UP)
