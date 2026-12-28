extends Node
## SceneRouter — 室内外场景切换。
## legacy 模式：interior.pivot-gallery 仍走专属 PivotGallery.tscn；
## generic 模式（及 legacy 其他室内）走通用 GenericInterior.tscn，由 InteriorId 动态装配。
## 进入室内时保存户外返回点；退出时由场景层恢复该位置。

const OUTDOOR_SCENE := "res://scenes/Main.tscn"
const PIVOT_INTERIOR_SCENE := "res://scenes/interiors/PivotGallery.tscn"
const GENERIC_INTERIOR_SCENE := "res://scenes/interiors/GenericInterior.tscn"

var transitioning := false

func enter_interior(portal_id: String, interior_id: String, return_position: Vector3, target_spawn: Dictionary = {}) -> void:
    if transitioning:
        return
    if interior_id == "":
        push_warning("[SceneRouter] enter_interior 缺少 interior_id（portal=%s）" % portal_id)
        return
    GameState.outdoor_return_position = return_position
    GameState.current_interior_id = interior_id
    GameState.returning_from_interior = false
    GameState.pending_interior_spawn = target_spawn if not target_spawn.is_empty() else {}
    var scene_path := _resolve_interior_scene(interior_id)
    print("[Scene] enter %s via %s -> %s return=%s" % [interior_id, portal_id, scene_path, str(return_position)])
    _change_scene(scene_path)

func exit_interior() -> void:
    if transitioning:
        return
    GameState.returning_from_interior = true
    GameState.current_interior_id = ""
    GameState.pending_interior_spawn = {}
    print("[Scene] exit interior, return=%s" % str(GameState.outdoor_return_position))
    _change_scene(OUTDOOR_SCENE)

func _resolve_interior_scene(interior_id: String) -> String:
    if WorldAdapter.is_legacy() and interior_id == "interior.pivot-gallery":
        return PIVOT_INTERIOR_SCENE
    return GENERIC_INTERIOR_SCENE

func _change_scene(path: String) -> void:
    transitioning = true
    await get_tree().create_timer(0.18).timeout
    var error := get_tree().change_scene_to_file(path)
    if error != OK:
        push_error("场景切换失败 %s: %s" % [path, error])
    transitioning = false