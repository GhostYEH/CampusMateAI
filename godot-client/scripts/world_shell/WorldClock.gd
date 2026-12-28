extends Node
## 河湾学苑的户外时钟。太阳、月亮、雾、树影、灯火与湖面共用同一条时间线。
## 只保留本次探索中的时间，进入室内再回来可接续，不写入课程和学生存档。

const DAY_SECONDS := 1440.0
const SHADOW_DISTANCE := 84.0
const ECONOMY_SHADOW_DISTANCE := 44.0
const DAWN := 6.6
const MORNING := 8.5
const LANDMARK_HOURS := [DAWN, MORNING, 12.0, 17.25, 21.0]
const SKIP_SECONDS := 1.4
const SESSION_KEY := &"river_time"
const TILT := 0.42
const ORBIT := 0.16

# Horizontal projection of the noon sun. Its angle to the sun or moon
# stays at least PI/2 - TILT, so the cross product never degenerates.
const NOON_BEARING := Vector3(sin(ORBIT), 0.0, cos(ORBIT))
# Normal to the solar orbit. Its cross product with the light gives the
# tangent per radian, independent of the render frame interval.
const ORBIT_NORMAL := NOON_BEARING * cos(TILT) - Vector3.UP * sin(TILT)

var hour := MORNING
var speed := 1
var sun: DirectionalLight3D
var _fill: DirectionalLight3D
var _environment: Environment
var _sky: ShaderMaterial
var _lanterns := preload("res://scripts/world_shell/RiverLanterns.gd").new()
var _from := 0.0
var _to := 0.0
var _progress := 1.0
var _target: Node3D
var _shadows := ShadowFrame.new()

func setup(environment: Environment, key_light: DirectionalLight3D, fill: DirectionalLight3D) -> void:
	_environment = environment
	_sky = environment.sky.sky_material as ShaderMaterial
	sun = key_light
	_fill = fill
	_lanterns.name = "RiverLanterns"
	add_child(_lanterns)
	if get_tree().has_meta(SESSION_KEY):
		var session: Vector2 = get_tree().get_meta(SESSION_KEY)
		hour = session.x
		speed = int(session.y)
	elif OS.has_feature("web"):
		var start := str(JavaScriptBridge.eval("new URLSearchParams(location.search).get('hour') || ''"))
		if start.is_valid_float() and start.to_float() >= 0.0 and start.to_float() < 24.0:
			hour = start.to_float()
	_apply_light()

func _exit_tree() -> void:
	get_tree().set_meta(SESSION_KEY, Vector2(hour, speed))
	RenderingServer.global_shader_parameter_set(&"river_light", Vector4(0, 1, 0, 0))

func next_phase() -> void:
	# Repeated presses select the next stop even while the previous skip is playing.
	var target := fposmod(_to, 24.0) if _progress < 1.0 else hour
	_from = hour
	_to = DAWN
	for value: float in LANDMARK_HOURS:
		if value > target + 0.001:
			_to = value
			break
	if _to <= hour:
		_to += 24.0
	_progress = 0.0

func toggle_speed() -> void:
	speed = 12 if speed == 1 else 1

func phase_name() -> String:
	if hour < 5.35 or hour >= 18.75: return "夜晚"
	if hour < 7.0: return "日出"
	if hour < 11.0: return "上午"
	if hour < 13.0: return "正午"
	if hour < 16.9: return "午后"
	return "日落"

func _process(delta: float) -> void:
	if _progress < 1.0:
		_progress = minf(_progress + delta / SKIP_SECONDS, 1.0)
		hour = fposmod(lerpf(_from, _to, smoothstep(0.0, 1.0, _progress)), 24.0)
	else:
		hour = fposmod(hour + delta * (24.0 / DAY_SECONDS) * speed, 24.0)
	_apply_light()

static func solar_direction(h: float) -> Vector3:
	var a := (12.0 - h) * TAU / 24.0
	var noon := cos(a)
	return Vector3(sin(a), noon * cos(TILT), noon * sin(TILT)).rotated(Vector3.UP, ORBIT)

func _apply_light() -> void:
	var solar := solar_direction(hour)
	var altitude := solar.y
	var day := smoothstep(-0.14, 0.31, altitude)
	var night := 1.0 - smoothstep(-0.22, 0.015, altitude)
	var lamps := 1.0 - smoothstep(-0.035, 0.29, altitude)
	var amber := smoothstep(-0.21, 0.035, altitude) * (1.0 - smoothstep(0.035, 0.58, altitude))
	# The sun and opposite moon share one shadow map. Both are dark at the horizon.
	var direction := solar if altitude >= 0.0 else -solar
	if not is_instance_valid(_target):
		_target = get_tree().get_first_node_in_group(&"player") as Node3D
	var focus := _target.global_position if _target != null else Vector3.ZERO
	sun.basis = _shadows.track(shadow_reference(direction), focus)
	var economy := sun.directional_shadow_mode == DirectionalLight3D.SHADOW_ORTHOGONAL
	var reach := ECONOMY_SHADOW_DISTANCE if economy else SHADOW_DISTANCE
	sun.directional_shadow_max_distance = reach * _shadows.range_scale
	if altitude >= 0.0:
		sun.light_color = Color("#ff9757").lerp(Color("#ffe1b5"), smoothstep(0.055, 0.43, altitude)).lerp(Color("#fff4e2"), smoothstep(0.47, 0.84, altitude))
		sun.light_energy = smoothstep(0.0, 0.19, altitude) * lerpf(1.22, 0.67, smoothstep(0.19, 0.91, altitude))
	else:
		sun.light_color = Color("#8eb9ff")
		sun.light_energy = 0.38 * smoothstep(0.0, 0.38, -altitude)
	_fill.rotation = Vector3(-0.55, atan2(solar.x, solar.z) + 2.55, 0.0)
	_fill.light_color = Color("#76a7ff").lerp(Color("#a5d9ff"), day)
	_fill.light_energy = 0.14 - 0.035 * day
	_environment.ambient_light_color = Color("#7799e1").lerp(Color("#a8cafa"), day).lerp(Color("#baa6d9"), amber * 0.62)
	_environment.ambient_light_energy = lerpf(0.33, 0.37, day) + 0.105 * amber
	_environment.fog_light_color = Color("#273967").lerp(Color("#c0dfea"), day).lerp(Color("#ffac78"), amber)
	_environment.fog_density = 0.0036 + amber * 0.0019 + night * 0.0016
	_sky.set_shader_parameter(&"solar_dir", solar)
	_sky.set_shader_parameter(&"atmosphere", Vector3(day, amber, night))
	RenderingServer.global_shader_parameter_set(&"river_light", Vector4(solar.x, altitude, solar.z, lamps))
	_lanterns.illuminate(lamps)


static func shadow_reference(direction: Vector3) -> Basis:
	# A world-up yaw/pitch frame spins the shadow grid near noon.
	var across := NOON_BEARING.cross(direction).normalized()
	return Basis(across, direction.cross(across), direction)


# Keep the shadow grid steady around the walker, even several islands away
# from the world origin. Rotation about local Z leaves the sun direction intact.
class ShadowFrame:
	const VIEW_RADIUS := 14.0
	const CUT_DISTANCE := 25.0
	const MAX_RANGE_CHANGE := 0.06
	var range_scale := 1.0
	var _previous := Basis.IDENTITY
	var _position := Vector3.INF
	var _roll := 0.0

	func track(frame: Basis, focus: Vector3) -> Basis:
		# Start a fresh reference on teleport or when the moon replaces the sun.
		var cut := focus.distance_squared_to(_position) > CUT_DISTANCE * CUT_DISTANCE
		if cut or frame.z.dot(_previous.z) < 0.0:
			_roll = 0.0
			range_scale = 1.0
			# The moon rises on the same bearing as the sun. Integrate from
			# the exact horizon, independent of which frame crosses it.
			_previous = frame if cut else Basis(Vector3.UP, NOON_BEARING, Vector3.UP.cross(NOON_BEARING))
		if _previous.z != frame.z:
			# Project the SAME point twice so walking and turning the camera
			# never drag the grid. The radius dampens rotation near the light axis.
			var previous := Vector2(_previous.x.dot(focus), _previous.y.dot(focus))
			# Take small differences before projection. Subtracting projected
			# positions loses precision hundreds of metres from the origin.
			var motion := Vector2((frame.x - _previous.x).dot(focus), (frame.y - _previous.y).dot(focus))
			var alignment := previous.length_squared() + previous.dot(motion)
			var turn := atan2(previous.cross(motion), alignment + VIEW_RADIUS * VIEW_RADIUS)
			_roll = wrapf(_roll + turn, -PI, PI)

			# Rotation cannot cancel radial drift at low sun angles. Match the
			# projected radius only when the grid would travel quickly. Keep
			# the cascade boundaries fixed for slow drift and the overhead sun.
			var radius := previous.length()
			if radius > VIEW_RADIUS:
				# r² = |focus|² - (axis · focus)². Factor the difference of
				# squares and evaluate the drift rate at the interval midpoint.
				var axes := _previous.z + frame.z
				var radii := radius + (previous + motion).length()
				var change := axes.dot(focus) * (_previous.z - frame.z).dot(focus) / radii
				var mid := axes.normalized()
				var mid_radius := radius + 0.5 * change
				var rate := absf(mid.dot(focus) * ORBIT_NORMAL.cross(mid).dot(focus)) / mid_radius
				var gain := smoothstep(48.0, 100.0, rate) * smoothstep(VIEW_RADIUS, VIEW_RADIUS * 2.0, mid_radius)
				# Apply gain to the ratio so opposite steps cancel even
				# when a frame is subdivided.
				range_scale = clampf(range_scale * pow(maxf(1.0 + change / radius, 0.000001), gain),
						1.0 - MAX_RANGE_CHANGE, 1.0 + MAX_RANGE_CHANGE)
		_previous = frame
		_position = focus
		return frame * Basis(Vector3.BACK, _roll)
