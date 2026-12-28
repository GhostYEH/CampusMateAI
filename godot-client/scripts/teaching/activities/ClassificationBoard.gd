class_name ClassificationBoard
extends VBoxContainer

signal changed

var _pickers: Dictionary = {}

func setup(params: Dictionary) -> void:
    add_theme_constant_override("separation", 12)
    for card in params.get("cards", []):
        var group := VBoxContainer.new()
        var label := Label.new()
        label.text = str(card.label)
        label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
        group.add_child(label)
        var picker := OptionButton.new()
        picker.custom_minimum_size.y = 40
        picker.add_item("选择所属类别")
        for category in params.get("categories", []):
            picker.add_item(str(category.label))
            picker.set_item_metadata(picker.item_count - 1, str(category.id))
        picker.item_selected.connect(func(_index: int): changed.emit())
        group.add_child(picker)
        add_child(group)
        _pickers[str(card.id)] = picker

func get_payload() -> Dictionary:
    var assignments: Dictionary = {}
    for id in _pickers:
        var picker: OptionButton = _pickers[id]
        if picker.selected > 0:
            assignments[id] = picker.get_item_metadata(picker.selected)
    return {"assignments": assignments}

func progress_text() -> String:
    return "已归类 %d/%d 张" % [get_payload()["assignments"].size(), _pickers.size()]

func is_complete() -> bool:
    return not _pickers.is_empty() and get_payload()["assignments"].size() == _pickers.size()
