class_name PairBoard
extends VBoxContainer
## The same pair number appears on both cards. Picking a used card frees its previous partner.

signal changed

var _cards: Array
var _matches := {}
var _left := {}
var _right := {}
var _active := ""

func setup(params: Dictionary) -> void:
    _cards = params.cards
    var guide := Label.new()
    guide.text = "选左边的线索，再选右边的搭档。相同编号表示一对。"
    guide.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    guide.add_theme_font_size_override("font_size", 14)
    add_child(guide)
    var grid := GridContainer.new()
    grid.columns = 2
    grid.add_theme_constant_override("h_separation", 10)
    grid.add_theme_constant_override("v_separation", 8)
    add_child(grid)
    for i in _cards.size():
        var card: Dictionary = _cards[i]
        var option: Dictionary = params.categories[i]
        _left[card.id] = _button(grid, card.label, _select.bind(card.id))
        _right[option.id] = _button(grid, option.label, _pair.bind(option.id))
    reset_board()

func _button(grid: GridContainer, text: String, handler: Callable) -> Button:
    var button := Button.new()
    button.set_meta("caption",text)
    button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    button.custom_minimum_size = Vector2(0,58)
    button.size_flags_horizontal = SIZE_EXPAND_FILL
    button.alignment = HORIZONTAL_ALIGNMENT_LEFT
    button.add_theme_font_size_override("font_size",15)
    button.pressed.connect(handler)
    grid.add_child(button)
    return button

func _select(id: String) -> void:
    _active = id
    _refresh()

func _pair(id: String) -> void:
    if _active.is_empty():
        return
    _matches.erase(_matches.find_key(id))
    _matches[_active] = id
    _active = ""
    for card in _cards:
        if not _matches.has(card.id):
            _active = card.id
            break
    _refresh()
    changed.emit()

func _refresh() -> void:
    for id in _right:
        var button: Button = _right[id]
        button.text = "·   " + str(button.get_meta("caption"))
        button.modulate = Color.WHITE
        button.disabled = _active.is_empty()
    for i in _cards.size():
        var id: String = _cards[i].id
        var button: Button = _left[id]
        var prefix := "%d   " % (i + 1)
        button.text = prefix + str(button.get_meta("caption"))
        button.modulate = Palette.gold_light() if _active == id else Color.WHITE
        if _matches.has(id):
            var other: Button = _right[_matches[id]]
            other.text = prefix + str(other.get_meta("caption"))
            other.modulate = Palette.gold_light() if _active == id else Color("#bde5d5")

func get_payload() -> Dictionary:
    return {"assignments": _matches.duplicate()}

func is_complete() -> bool:
    return _matches.size() == _cards.size() and not _cards.is_empty()

func reset_board() -> void:
    _matches.clear()
    _active = _cards[0].id
    _refresh()
    changed.emit()

func progress_text() -> String:
    return "已匹配 %d / %d 对" % [_matches.size(), _cards.size()]
