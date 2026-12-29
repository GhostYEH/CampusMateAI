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
    global_position = world.player.global_position + global_basis*Vector3(0,0,-2.7)
    setup()
    _camera = Camera3D.new()
    add_child(_camera)
    get_viewport().size_changed.connect(_frame)
    _focus(false)
    set_process(true)

func _focus(roam: bool) -> void:
    _roam = roam
    _drag = false
    var world := get_parent()
    world.player.set_input_enabled(roam)
    if roam:
        world.camera.make_current()
    else:
        world.player.teleport(to_global(Vector3(-2.48,0.04,1.4)))
        world.player.set_facing(global_position-world.player.global_position)
        _camera.make_current()
        _frame()

func _frame() -> void:
    var size := get_viewport().get_visible_rect().size
    _camera.fov = rad_to_deg(2*atan(tan(deg_to_rad(20))*maxf(1,1.42*size.y/size.x)))
    var target := Vector3(0,1.32,0)
    _camera.position = target + Vector3(0,2.92,5.23).rotated(Vector3.RIGHT,_pitch).rotated(Vector3.UP,_yaw)*_zoom
    _camera.look_at(to_global(target))
    _bridge.stationPoints(JSON.stringify(points(_camera)))

func _process(delta: float) -> void:
    var raw := str(_bridge.takeStation())
    if not raw.is_empty():
        var view: Dictionary = JSON.parse_string(raw)
        var reframe: bool = _state.get("stamp") != view.stamp or _state.get("run") != view.run
        if _state.get("home") != view.home:
            _yaw = 0
            _pitch = 0
            _zoom = 1
            reframe = true
        if _roam != view.roam:
            _focus(view.roam)
        apply_view(view)
        if reframe:
            _frame()
    advance(delta)

func _input(event: InputEvent) -> void:
    if _state.is_empty():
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
