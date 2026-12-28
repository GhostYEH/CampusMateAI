class_name ActivityStationVisual
extends Node3D
## ActivityStationVisual — 教学设备的场景状态表现（Agent B）。
## 状态只读来自 TeachingDirector.station_state()：world / locked / ready / active / done / review；
## 本脚本不做课程判定。待机/就绪/进行中/完成/复习通过底座光环颜色、billboard 标签与呼吸动画表现。

var _station: Node3D
var _director: Node
var _ring: MeshInstance3D
var _beam: MeshInstance3D
var _label: Label3D
var _state := "world"
var _timer := 0.0
var _pulse := 0.0
var _breath := 0.0
var _done_pulse := -1.0

func setup(station: Node3D, director: Node) -> void:
    _station = station
    _director = director
    var torus := TorusMesh.new()
    torus.inner_radius = 0.92
    torus.outer_radius = 1.02
    torus.rings = 24
    _ring = MeshInstance3D.new()
    _ring.mesh = torus
    _ring.position.y = 0.08
    _ring.rotation_degrees.x = 90.0
    add_child(_ring)

    var beam_mesh := CylinderMesh.new()
    beam_mesh.top_radius = 0.06
    beam_mesh.bottom_radius = 0.72
    beam_mesh.height = 3.2
    _beam = MeshInstance3D.new()
    _beam.mesh = beam_mesh
    _beam.position.y = 1.6
    var material := StandardMaterial3D.new()
    material.albedo_color = Color(0.85, 0.72, 0.4, 0.12)
    material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
    material.emission_enabled = true
    material.emission = Palette.gold()
    material.emission_energy_multiplier = 0.4
    material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
    material.cull_mode = BaseMaterial3D.CULL_DISABLED
    _beam.material_override = material
    add_child(_beam)

    _label = Label3D.new()
    _label.font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
    _label.font_size = 34
    _label.pixel_size = 0.007
    _label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
    _label.no_depth_test = true
    _label.position.y = 2.2
    _label.outline_modulate = Color(0.05, 0.08, 0.07, 0.9)
    _label.outline_size = 8
    add_child(_label)
    _refresh_state()

func _process(delta: float) -> void:
    _timer += delta
    if _timer >= 0.25:
        _timer = 0.0
        _refresh_state()
    _breath += delta
    match _state:
        "ready", "active":
            _pulse += delta * 3.0
            var s := 1.0 + sin(_pulse) * 0.06
            _ring.scale = Vector3(s, 1.0, s)
            _beam.visible = true
        "locked", "review":
            var s := 1.0 + sin(_breath * 1.2) * 0.02
            _ring.scale = Vector3(s, 1.0, s)
            _beam.visible = false
        "done":
            _beam.visible = false
    if _done_pulse >= 0.0:
        _done_pulse += delta
        var t := minf(_done_pulse / 0.6, 1.0)
        var s := 1.0 + (1.0 - t) * 0.35
        _ring.scale = Vector3(s, 1.0, s)
        if t >= 1.0:
            _done_pulse = -1.0

func _refresh_state() -> void:
    if _director == null or _station == null:
        return
    var state: Dictionary = _director.call("station_state", str(_station.get("interaction_id")))
    var mode := str(state.get("mode", "world"))
    if mode == _state:
        return
    var prev := _state
    _state = mode
    var color := Palette.stone_dark()
    var text := ""
    match mode:
        "ready":
            color = Palette.gold()
            text = "实验台 · 就绪"
        "active":
            color = Palette.teal_light()
            text = "实验台 · 进行中"
        "locked":
            color = Palette.stone_dark()
            text = "实验台 · 待机"
        "done":
            color = Palette.teal()
            text = "✓ 实验台 · 已完成"
        "review":
            color = Palette.teal_light()
            text = "实验台 · 复习"
        "world":
            visible = false
            return
    visible = true
    if str(state.get("label", "")) != "":
        text = str(state.get("label", ""))
    _ring.material_override = Palette.material(color, color, 1.0, true)
    _label.text = text
    _label.modulate = Palette.ivory_light()
    var material: StandardMaterial3D = _beam.material_override
    if material != null:
        material.emission = color
    if mode == "done" and prev != "done":
        _done_pulse = 0.0
