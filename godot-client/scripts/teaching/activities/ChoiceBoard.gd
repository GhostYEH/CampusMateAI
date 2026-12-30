class_name ChoiceBoard
extends VBoxContainer
## ChoiceBoard — 轻量选择型活动（Quiz / 理解检查 / 探针）的共用操作界面。
## 只负责选择与 payload；判定仍由 ActivityEvaluation / CheckEvaluator 完成。

signal changed

var _options: Array = []
var _buttons: Dictionary = {}
var _selected := ""

func setup(params: Dictionary) -> void:
    _options = params.get("options", [])
    add_theme_constant_override("separation", 8)
    var index := 0
    for value in _options:
        if typeof(value) != TYPE_DICTIONARY:
            continue
        var option: Dictionary = value
        index += 1
        var button := Button.new()
        button.text = "%s.  %s" % [_letter(index), str(option.get("text", ""))]
        button.alignment = HORIZONTAL_ALIGNMENT_LEFT
        button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
        button.custom_minimum_size = Vector2(0, 54)
        button.focus_mode = Control.FOCUS_ALL
        button.add_theme_stylebox_override("focus", _focus_style())
        var option_id := str(option.get("id", ""))
        button.pressed.connect(func(): _select(option_id))
        add_child(button)
        _buttons[option_id] = button

func _letter(index: int) -> String:
    return String.chr(64 + clampi(index, 1, 26))

func _select(option_id: String) -> void:
    _selected = option_id
    for id in _buttons:
        var button: Button = _buttons[id]
        button.modulate = Palette.gold_light() if id == option_id else Color.WHITE
    changed.emit()

func get_payload() -> Dictionary:
    return {"choiceId": _selected}

func has_selection() -> bool:
    return _selected != ""

func get_selected() -> String:
    return _selected

func _focus_style() -> StyleBoxFlat:
    var style := StyleBoxFlat.new()
    style.bg_color = Color(0.0, 0.0, 0.0, 0.0)
    style.border_color = Palette.teal_dark()
    style.set_border_width_all(3)
    style.set_corner_radius_all(128)
    return style
