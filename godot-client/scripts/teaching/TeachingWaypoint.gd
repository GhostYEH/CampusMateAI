class_name TeachingWaypoint
extends Node3D
## TeachingWaypoint — 世界内教学指引：光柱 + 地面圆环 + 悬浮菱标 + 文字（Agent B）。
## 纯表现，不参与判定；由 TeachingDirector 按课程进度创建与清除。
## 玩家到达指引点附近后自动隐藏，避免常驻遮挡；目标被切换（位置跳变）后重新显示。

const ARRIVE_RADIUS := 2.4

var _label: Label3D
var _beam: MeshInstance3D
var _diamond: MeshInstance3D
var _color := Color(0.78, 0.65, 0.35)
var _base_y := 0.0
var _arrived := false
var _last_pos := Vector3.ZERO
var _pos_init := false

func setup(text: String, color: Color) -> void:
    _color = color
    var beam_mesh := CylinderMesh.new()
    beam_mesh.top_radius = 0.22
    beam_mesh.bottom_radius = 0.42
    beam_mesh.height = 4.2
    _beam = MeshInstance3D.new()
    _beam.mesh = beam_mesh
    _beam.position.y = 2.1
    var beam_material := StandardMaterial3D.new()
    beam_material.albedo_color = Color(color.r, color.g, color.b, 0.16)
    beam_material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
    beam_material.emission_enabled = true
    beam_material.emission = color
    beam_material.emission_energy_multiplier = 0.6
    beam_material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
    beam_material.cull_mode = BaseMaterial3D.CULL_DISABLED
    _beam.material_override = beam_material
    add_child(_beam)

    var torus := TorusMesh.new()
    torus.inner_radius = 0.5
    torus.outer_radius = 0.62
    var ring := MeshInstance3D.new()
    ring.mesh = torus
    ring.position.y = 0.05
    ring.rotation_degrees.x = 90.0
    ring.material_override = Palette.material(color, color, 1.0, true)
    add_child(ring)

    var sphere := SphereMesh.new()
    sphere.radius = 0.14
    sphere.height = 0.36
    sphere.radial_segments = 4
    sphere.rings = 2
    _diamond = MeshInstance3D.new()
    _diamond.mesh = sphere
    _diamond.position.y = 2.6
    _diamond.material_override = Palette.material(color, color, 1.0, true)
    add_child(_diamond)

    _label = Label3D.new()
    _label.text = text
    _label.font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
    _label.font_size = 42
    _label.pixel_size = 0.008
    _label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
    _label.no_depth_test = true
    _label.modulate = Palette.ivory_light()
    _label.outline_modulate = Color(0.06, 0.09, 0.08, 0.9)
    _label.outline_size = 10
    _label.position.y = 3.1
    add_child(_label)
    _base_y = position.y
    # 节点此时尚未入树，只能读写本地坐标；global_position 等首帧入树后再初始化。
    _last_pos = position

func _process(delta: float) -> void:
    if not _pos_init:
        _last_pos = global_position
        _pos_init = true
    # Director 复用本节点并切换到新目标（位置跳变超过 3 米）时，重新显示指引。
    if global_position.distance_to(_last_pos) > 3.0:
        _arrived = false
        visible = true
    _last_pos = global_position

    if _diamond != null:
        _diamond.rotation.y += delta * 2.0
        _diamond.position.y = 2.6 + sin(Time.get_ticks_msec() * 0.003) * 0.16
    if _beam != null:
        _beam.rotation.y += delta * 0.4

    if _arrived:
        return
    var player := get_tree().get_first_node_in_group("player") as Node3D
    # The waypoint floats above eye level. Measure arrival on the ground.
    if player != null and Vector2(global_position.x,global_position.z).distance_to(Vector2(player.global_position.x,player.global_position.z)) < ARRIVE_RADIUS:
        _arrived = true
        visible = false
