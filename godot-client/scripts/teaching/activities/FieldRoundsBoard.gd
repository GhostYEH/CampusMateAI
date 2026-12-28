class_name FieldRoundsBoard
extends VBoxContainer
## 只展示当前线索。先前的回应留在工作台，错答可以在原地修正。

signal changed

var _turns: Array = []
var _choices: Array = []
var _retries: Array = []
var _turn_box := VBoxContainer.new()
var _note := Label.new()

func setup(params: Dictionary) -> void:
    _turns = params.get("turns", [])
    add_theme_constant_override("separation", 10)
    _turn_box.add_theme_constant_override("separation", 8)
    add_child(_turn_box)
    _note.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    _note.add_theme_color_override("font_color", Palette.teal_dark())
    add_child(_note)
    _show_turn()

func _show_turn() -> void:
    for child in _turn_box.get_children():
        _turn_box.remove_child(child)
        child.queue_free()
    var index := _choices.size()
    _note.text = ""
    if index > 0:
        var prev: Dictionary = _turns[index - 1]
        var record := Label.new()
        record.text = "你的判断 · " + str(prev.options[_choices.back()]) + "\n" + str(prev.why)
        record.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
        record.add_theme_color_override("font_color", Palette.teal_dark())
        _turn_box.add_child(record)
    if is_complete():
        _note.text = "线索已经核对完了。提交后把发现带回去吧。"
        return
    if _turns.is_empty():
        _note.text = "没有可核对的线索。"
        return
    var turn: Dictionary = _turns[index]
    var label := Label.new()
    label.text = "第 %d 轮   %s" % [index + 1, turn.text]
    label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    label.add_theme_font_size_override("font_size", 17)
    _turn_box.add_child(label)
    for i in turn.options.size():
        var button := Button.new()
        button.text = str(turn.options[i])
        button.alignment = HORIZONTAL_ALIGNMENT_LEFT
        button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
        button.custom_minimum_size.y = 48
        button.pressed.connect(_choose.bind(index, i))
        _turn_box.add_child(button)

func _choose(index: int, choice: int) -> void:
    if index != _choices.size() or index >= _turns.size():
        return
    var turn: Dictionary = _turns[index]
    if not ActivityRegistry.matches_turn(turn, choice):
        _note.text = "再想一想 · " + str(turn.why)
        if not _retries.has(index):
            _retries.append(index)
    else:
        _choices.append(choice)
        _show_turn()
    changed.emit()

func get_payload() -> Dictionary:
    return {"choices": _choices.duplicate(), "correctedTurns": _retries.duplicate()}

func is_complete() -> bool:
    return not _turns.is_empty() and _choices.size() == _turns.size()

func progress_text() -> String:
    return "已核对 %d / %d 轮" % [_choices.size(), _turns.size()]

func reset_board() -> void:
    _choices.clear()
    _show_turn()
    changed.emit()
