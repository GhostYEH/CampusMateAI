class_name OrderBoard
extends VBoxContainer
## 同一组事件只能排一次。撤回一步或点选已排入的事件从该处改起。

signal changed

var _cards: Array
var _ids: Array = []

func setup(params: Dictionary) -> void:
    _cards = params.get("cards", [])
    add_theme_constant_override("separation", 6)
    _refresh()

func _refresh() -> void:
    for child in get_children():
        remove_child(child)
        child.queue_free()
    var library := {}
    for card in _cards:
        library[card.id] = card.label
    for i in _ids.size():
        _card("%d    %s" % [i + 1, library[_ids[i]]], _rollback.bind(i), true)
    var instruction := Label.new()
    instruction.text = "点选下一步" if not is_complete() else "检查首尾和顺序，确认后提交。"
    if not _ids.is_empty():
        instruction.text += "  点已排好的步骤可从那里重排。"
    instruction.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    instruction.add_theme_font_size_override("font_size", 13)
    add_child(instruction)
    for card in _cards:
        if not _ids.has(card.id):
            _card("+    " + str(card.label), _place.bind(card.id), false)

func _card(text: String, action: Callable, placed: bool) -> void:
    var button := Button.new()
    button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    button.text = text
    button.custom_minimum_size.y = 44
    button.alignment = HORIZONTAL_ALIGNMENT_LEFT
    if placed:
        button.modulate = Palette.gold_light()
    button.pressed.connect(action)
    add_child(button)

func _place(id: String) -> void:
    if not _ids.has(id):
        _ids.append(id)
        _refresh()
        changed.emit()

func _rollback(index: int) -> void:
    _ids.resize(index)
    _refresh()
    changed.emit()

func reset_board() -> void:
    _rollback(0)

func get_payload() -> Dictionary:
    var assignments := {}
    for i in _ids.size():
        assignments[_ids[i]] = "position-%d" % (i + 1)
    return {"assignments": assignments}

func is_complete() -> bool:
    return not _cards.is_empty() and _ids.size() == _cards.size()

func progress_text() -> String:
    return "已排好 %d / %d 步" % [_ids.size(), _cards.size()]
