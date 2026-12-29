extends "res://scripts/teaching/StationModels.gd"

var _bridge: Variant
var _camera: Camera3D
var _drag := false
var _moved := false
var _down := Vector2.ZERO
var _yaw := 0.0
var _pitch := 0.0
var _zoom := 1.0
var _roam := false
var _terminal := false
var _walk_position := Vector3.ZERO
var _walk_heading := 0.0
var _walk_scale := 1.0
var _status_time := 0.0
var _walk_speed := 1
var _walk_hour := 9.0
var _overlay_open := false

func _ready() -> void:
    set_process(false)
    var world := get_parent()
    if not OS.has_feature("web"):
        return
    _bridge = JavaScriptBridge.get_interface("hewangLab")
    if _bridge == null:
        return
    # Keep the original classroom evaluator and animation clock running.
    world.get_node("DeviceLab").hide()
    while not is_instance_valid(world.shell_ui):
        await get_tree().process_frame
    await get_tree().process_frame
    rotation.y = deg_to_rad(-36)
    _terminal = bool(_bridge.terminal)
    var origin: Vector3 = world.player.global_position
    if _terminal:
        # The user's last visit may be on another island. Keep the desk at the pier.
        var spawn: Dictionary = world._resolve_entry_spawn()
        var xyz: Array = spawn.get("position", [])
        if xyz.size() == 3:
            origin = Vector3(xyz[0], xyz[1] + 0.08, xyz[2])
        _walk_position = world.player.global_position
        _walk_heading = world.camera.heading
        # Use the world's own low-power preset on first boot. The menu can override it.
        if not FileAccess.file_exists("user://hewang-display.cfg"):
            world.shell_ui._quality = world.shell_ui.Quality.ECONOMY
            world.shell_ui._apply_detail()
        _walk_scale = get_viewport().scaling_3d_scale
    global_position = origin + global_basis*Vector3(0,0,-2.7)
    setup(bool(_bridge.touchOnly))
    _camera = Camera3D.new()
    add_child(_camera)
    get_viewport().size_changed.connect(_frame)
    _focus(_terminal)
    if _terminal:
        world.hud.show_toast("左侧摇杆移动，右侧滑动转向。轻触小地图选择目的地。")
    set_process(true)

func _focus(roam: bool) -> void:
    _roam = roam
    _drag = false
    var world := get_parent()
    if _terminal:
        # Keep the original route through the gate clear when exploring.
        visible = not roam
        _table_body.collision_layer = 0 if roam else 1
        if not roam:
            _walk_scale = get_viewport().scaling_3d_scale
            _walk_speed = maxi(1,world.shell_builder.clock.speed)
            _walk_hour = world.shell_builder.clock.hour
            world.shell_builder.clock.speed = 0
            world.shell_builder.clock.hour = 21.0 if _state.get("night",false) else 9.0
            if world.hud.modal_open():
                world.hud.close_modal()
            if world.shell_ui.journal.is_open():
                world.shell_ui.journal.close_journal()
            if world.shell_ui.is_modal_open():
                world.shell_ui.close_map()
            _walk_position = world.player.global_position
            _walk_heading = world.camera.heading
        world.shell_ui.visible = roam
        world.hud.visible = roam
    world.player.set_input_enabled(roam)
    if roam:
        world.camera.make_current()
        if _terminal:
            get_viewport().scaling_3d_scale = _walk_scale
            world.player.teleport(_walk_position)
            world.camera.look_forward(_walk_heading)
            world.shell_builder.clock.speed = _walk_speed
            world.shell_builder.clock.hour = _walk_hour
    else:
        world.player.teleport(to_global(Vector3(-2.48,0.04,1.4)))
        world.player.set_facing(global_position-world.player.global_position)
        _camera.make_current()
        _frame()

func _frame() -> void:
    var size := get_viewport().get_visible_rect().size
    # The embedded canvas can collapse while Chromium switches layouts.
    if size.x < 1 or size.y < 1:
        return
    # In the small classroom viewport, render ruler marks at native resolution.
    # Bound the boost on large screens and restore the walking preset on exit.
    if _terminal and not _roam:
        get_viewport().scaling_3d_scale = clampf(sqrt(620000.0/(size.x*size.y)),_walk_scale,1.0)
    _camera.fov = minf(150.0, rad_to_deg(2*atan(tan(deg_to_rad(20))*maxf(1,1.42*size.y/size.x))))
    var target := Vector3(0,1.32,0)
    _camera.position = target + Vector3(0,2.92,5.23).rotated(Vector3.RIGHT,_pitch).rotated(Vector3.UP,_yaw)*_zoom
    _camera.look_at(to_global(target))
    orient_labels(_camera)
    _bridge.stationPoints(JSON.stringify(points(_camera)))

func _process(delta: float) -> void:
    if _terminal:
        var world := get_parent()
        _status_time += delta
        var overlay: bool = world.shell_ui.is_modal_open() or world.shell_ui.journal.is_open() or world.hud.modal_open()
        if _status_time >= 1.0 or overlay != _overlay_open:
            _overlay_open = overlay
            _status_time = 0.0
            _bridge.terminalStatus(Engine.get_frames_per_second(), world.player.global_position.x, world.player.global_position.z, overlay)
        # This edition has the local lesson compiler, without the main site's
        # publishing service. Route the guide's offer to that same compiler.
        var guide = world.hud.teaching_dialogue
        if _roam and guide.visible and guide.get("_mode") == "gate":
            guide._panel("terminal", "世界之门")
            guide._reply("生成一堂课", _study, true)
            guide._reply("去码头实验台", _desk)
            guide._reply("继续探索", world.hud.close_modal)
            guide._say("想试个新课题吗？我可以带你去码头。选一堂实验课，或者告诉我你想学什么。")
    var raw := str(_bridge.takeStation())
    var reframe := false
    if not raw.is_empty():
        var view: Dictionary = JSON.parse_string(raw)
        if view.kind != _kind and view.kind in ["lever","ohm-current","sliding-friction","pendulum-period"]:
            view.instrument = JSON.parse_string(str(_bridge.instrumentKit(view.kind)))
        reframe = _state.get("stamp") != view.stamp or _state.get("run") != view.run
        if _state.get("home") != view.home:
            _yaw = 0
            _pitch = 0
            _zoom = 1
            reframe = true
        if _roam != view.roam:
            _focus(view.roam)
        apply_view(view)
    if visible:
        # Read the rendered frame time when both views are open. Independent
        # frame rates must not make the two pendulums drift apart.
        var animated := _kind in ["ohm-current","sliding-friction","pendulum-period"]
        advance(delta,float(_bridge.instrumentTime()) if animated else -1.0)
    if reframe:
        _frame()

func _study() -> void:
    _bridge.terminalDesk(true)

func _desk() -> void:
    _bridge.terminalDesk(false)

func _input(event: InputEvent) -> void:
    if _state.is_empty():
        return
    if _terminal and _roam:
        # Leave E, Escape, touch movement and the atlas to the original world.
        return
    var action := ""
    if event is InputEventKey and event.pressed and not event.echo:
        if event.keycode == KEY_ESCAPE:
            action = "back"
        elif event.keycode == KEY_E:
            action = "roam"
        elif not _roam:
            action = {KEY_LEFT:"left",KEY_RIGHT:"right",KEY_ENTER:"press"}.get(event.keycode,"")
    elif not _roam and event is InputEventMouseButton:
        if event.button_index == MOUSE_BUTTON_LEFT:
            if event.pressed:
                _down = event.position
                _drag = true
                _moved = false
            elif _drag:
                _drag = false
                if not _moved and _down.distance_to(event.position)<7:
                    action = hit_test(_camera,event.position)
        elif event.pressed and event.button_index in [MOUSE_BUTTON_WHEEL_UP,MOUSE_BUTTON_WHEEL_DOWN]:
            _zoom = clampf(_zoom + (-0.075 if event.button_index==MOUSE_BUTTON_WHEEL_UP else 0.075),0.65,1.45)
            _frame()
    elif event is InputEventMouseMotion and _drag:
        if not _moved and _down.distance_to(event.position)<7:
            return
        _moved = true
        _yaw = clampf(_yaw-event.relative.x*0.005,-1.35,1.35)
        _pitch = clampf(_pitch+event.relative.y*0.004,-0.87,0.34)
        _frame()
    if not action.is_empty():
        _bridge.stationEvent(action,_state.stamp)
        get_viewport().set_input_as_handled()
