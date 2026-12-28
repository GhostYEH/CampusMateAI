class_name RhythmBoard
extends VBoxContainer
## One four-beat bar. The light pulse also makes the exercise usable on mute.

signal changed

var _beats: Array
var _parts: int
var _pads: Array[Button] = []
var _demo := Button.new()
var _listen := Button.new()
var _lamp := Label.new()
var _speaker := AudioStreamPlayer.new()
var _playing := false
var _demonstrating := false
var _heard := false
var _elapsed := 0.0
var _slot := -1

func setup(params: Dictionary) -> void:
    _beats = params.get("beats", [])
    _parts = int(params.get("subdivisions", 1))
    add_theme_constant_override("separation", 10)
    _speaker.stream = _drum()
    _speaker.volume_db = -9.0
    add_child(_speaker)
    _lamp.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
    _lamp.add_theme_font_size_override("font_size", 20)
    _lamp.add_theme_color_override("font_color", Palette.teal_dark())
    add_child(_lamp)
    var row := GridContainer.new()
    row.columns = _beats.size()
    add_child(row)
    for i in _beats.size():
        var pad := Button.new()
        pad.size_flags_horizontal = SIZE_EXPAND_FILL
        pad.custom_minimum_size = Vector2(30, 58)
        pad.toggle_mode = true
        pad.toggled.connect(_edit)
        row.add_child(pad)
        _pads.append(pad)
    var controls := HBoxContainer.new()
    add_child(controls)
    for button in [_demo, _listen]:
        button.size_flags_horizontal = SIZE_EXPAND_FILL
        button.custom_minimum_size.y = 44
        controls.add_child(button)
    _demo.text = "听示范"
    _listen.text = "听我的节奏"
    _demo.pressed.connect(_play.bind(true))
    _listen.pressed.connect(_play.bind(false))
    visibility_changed.connect(_stop_if_hidden)
    reset_board()

func _drum() -> AudioStreamWAV:
    var sample := AudioStreamWAV.new()
    sample.format = AudioStreamWAV.FORMAT_16_BITS
    sample.mix_rate = 22050
    var wave := PackedByteArray()
    wave.resize(4410 * 2)
    for i in 4410:
        var t := float(i) / sample.mix_rate
        var phase := TAU * (108.0 * t + 2.6 * (1.0 - exp(-50.0 * t)))
        wave.encode_s16(i * 2, roundi(27000 * exp(-27.0 * t) * sin(phase)))
    sample.data = wave
    return sample

func _play(demo: bool) -> void:
    if _playing:
        return
    _playing = true
    _demonstrating = demo
    _slot = -1
    _elapsed = 0.0
    _process(0)
    set_process(true)

func _process(delta: float) -> void:
    _elapsed += delta
    var index := floori(_elapsed * _parts / 0.72)
    if index == _slot:
        return
    if index >= _pads.size():
        _heard = _heard or _demonstrating
        _stop()
        return
    _slot = index
    var hit := int(_beats[index]) == 1 if _demonstrating else _pads[index].button_pressed
    _lamp.text = ("●  咚" if hit else "○  停") + "     " + _label(index)
    if hit:
        _speaker.play()
    _update_pads()

func _label(i: int) -> String:
    return str(1 + floori(float(i) / _parts)) + (" +" if i % _parts != 0 else "")

func _edit(_on: bool) -> void:
    _update_pads()

func _update_pads() -> void:
    for i in _pads.size():
        var pad := _pads[i]
        pad.text = _label(i) + ("\n●" if pad.button_pressed else "\n○")
        pad.disabled = _playing or not _heard
        pad.modulate = Palette.gold_light() if _slot == i else Color.WHITE
    _demo.disabled = _playing
    _listen.disabled = not is_complete()
    changed.emit()

func _stop_if_hidden() -> void:
    if _playing and not is_visible_in_tree():
        _stop()

func _stop() -> void:
    set_process(false)
    _speaker.stop()
    _slot = -1
    _playing = false
    _lamp.text = "现在轮到你了" if _heard else "先听示范，留意停顿"
    _update_pads()

func get_payload() -> Dictionary:
    var hits: Array = []
    for pad in _pads:
        hits.append(1 if pad.button_pressed else 0)
    return {"hits": hits, "heard": _heard}

func is_complete() -> bool:
    return _heard and not _playing and _pads.any(func(p): return p.button_pressed)

func reset_board() -> void:
    _heard = false
    for pad in _pads:
        pad.set_pressed_no_signal(false)
    _stop()

func progress_text() -> String:
    return "示范中" if _playing and _demonstrating else "试听中" if _playing else "每拍 %d 格" % _parts
