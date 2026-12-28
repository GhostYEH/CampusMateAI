class_name ConstructTokenButton
extends Button
## ConstructTokenButton — ConstructBoard 托盘里的可拖拽 token 按钮（Agent B）。
## 提供 Godot 原生拖拽数据源；点选逻辑由 board 处理。

var board: ConstructBoard
var token_id := ""

func _get_drag_data(_at_position: Vector2) -> Variant:
    if disabled or board == null:
        return null
    var preview := Button.new()
    preview.text = text
    preview.custom_minimum_size = Vector2(96, 40)
    preview.add_theme_stylebox_override("normal", board._token_preview_style())
    set_drag_preview(preview)
    return {"tokenId": token_id}
