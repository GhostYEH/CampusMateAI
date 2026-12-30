extends "res://scripts/teaching/StationModels.gd"
## A lesson changes the reading on its own campus bench. There is no second
## input surface, collider or network connection in the teaching world.

const CATALOGUE := "res://assets/garden/course-instruments.json"
static var _profiles: Dictionary = {}

static func profile_for(params: Dictionary) -> Dictionary:
    if _profiles.is_empty():
        if not FileAccess.file_exists(CATALOGUE):
            return {}
        var data: Variant = JSON.parse_string(FileAccess.get_file_as_string(CATALOGUE))
        if not data is Dictionary:
            return {}
        _profiles = data
    var profile: Dictionary = _profiles.get(params.get("model", ""), {})
    if profile.is_empty() or params.get("inputUnit") != profile.unit or params.get("resultUnit") != profile.resultUnit:
        return {}
    var values: Array = params.get("values", [])
    if values.size() < 2:
        return {}
    for value in values:
        if not (value is float or value is int) or not is_finite(value) or value < profile.range[0] or value > profile.range[1]:
            return {}
    return profile

func _target(_parent: Node3D, _action: String, _at: Vector3, _dim: Vector3) -> void:
    pass

func setup_course(model: String, profile: Dictionary) -> void:
    _panel = _group(self)
    _build(model, {"instrument": profile.kit})
    # Fit the existing desktop, including the raised rim. Do not scale the
    # facility itself, as its interaction centre and collision shape are fixed.
    var factor := minf(5.97 / float(_instrument.width), 2.32 / float(_instrument.depth))
    _rig.scale = Vector3.ONE * factor
    _rig.position.y = -float(_instrument.baseY) * factor

func preview_reading(input: float, result: float) -> void:
    var reveal := is_finite(result)
    var expected := ComparisonExperiment.measurement(_kind, input)
    if not is_finite(expected) or expected <= 0.0:
        return
    if _state.get("x") != input or _state.get("showResult") != reveal:
        _elapsed = 0.0
    _state = {
        "x": input, "result": expected, "showResult": reveal, "playing": reveal,
        "angle": deg_to_rad(8.0), "baseline": null, "ended": false,
        "braking": input * 9.81, "duration": 3.0 / (input * 9.81),
    }
    _apply_reading(_state)
    _advance_instrument(0.0)
    set_process(reveal and _kind != "lever")

func _process(delta: float) -> void:
    if _state.is_empty() or not is_visible_in_tree():
        return
    _advance_instrument(delta)
    if _kind == "sliding-friction" and _elapsed >= float(_state.duration):
        set_process(false)
