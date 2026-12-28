class_name ConstructSlotButton
extends Button
## ConstructSlotButton — ConstructBoard 盘面槽位按钮（Agent B）。
## 作为拖拽放置目标；点击/Enter 逻辑由 board 处理。

var board: ConstructBoard
var slot_id := ""

func _can_drop_data(_at_position: Vector2, data: Variant) -> bool:
    return typeof(data) == TYPE_DICTIONARY and data.has("tokenId") and board != null

func _drop_data(_at_position: Vector2, data: Variant) -> void:
    if board == null:
        return
    board.place_token(slot_id, str(data.get("tokenId", "")))
