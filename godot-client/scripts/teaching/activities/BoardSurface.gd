class_name BoardSurface
extends Control
## BoardSurface — 构造盘面表面。
## 强制最小尺寸为盘面常量，避免绝对定位的槽位按钮把子控件最小尺寸向上传导撑高容器。

const MIN_SIZE := Vector2(500.0, 260.0)

func _get_minimum_size() -> Vector2:
    return MIN_SIZE
