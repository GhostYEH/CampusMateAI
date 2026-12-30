extends Node3D
## OutdoorWorld — 户外 Scene 装配入口（双模分派）。
## legacy：WorldManager/SceneryBuilder 既有路径，行为保持《秩域》回归基线不变。
## generic：GenericWorldBuilder 按 bundle 快照数据驱动装配；出生点读 entryScene/spawnPoints，
## 并优先消费存档恢复的玩家位置。

var world_manager: WorldManager
var generic_builder: GenericWorldBuilder
var shell_builder: WorldShellBuilder
var shell_ui: CanvasLayer
var player: Node3D
var camera: Camera3D
var hud: CanvasLayer
var interaction_manager: Node
var _shell_overview := false
var _last_safe_position := Vector3.ZERO

var _last_saved_position := Vector3.ZERO

func _ready() -> void:
    var entry := WorldAdapter.get_entry_scene()
    var region_ids := WorldAdapter.get_region_scene_ids()
    var fallback_scene: String = str(region_ids[0]) if region_ids.size() > 0 else ""
    GameState.current_scene_id = str(entry.get("sceneKey", fallback_scene))
    GameState.current_interior_id = ""
    # 固定世界底座自带天空/光照；其他世界保持原有环境。
    if not WorldAdapter.is_shell():
        _setup_environment()
    if WorldAdapter.is_shell():
        shell_builder = WorldShellBuilder.new()
        shell_builder.name = "WorldShellBuilder"
        add_child(shell_builder)
        shell_builder.build_outdoor(self)
    elif WorldAdapter.is_legacy():
        world_manager = WorldManager.new()
        world_manager.name = "WorldManager"
        add_child(world_manager)
        world_manager.build_outdoor(self)
    else:
        generic_builder = GenericWorldBuilder.new()
        generic_builder.name = "GenericWorldBuilder"
        add_child(generic_builder)
        generic_builder.build_outdoor(self)
    await _await_restore()
    _spawn_player()
    _setup_camera()
    _setup_hud()
    _setup_interaction()
    if WorldAdapter.is_shell():
        _setup_shell_ui()
    _last_saved_position = player.global_position
    _last_safe_position = player.global_position
    print("[Scene] outdoor ready mode=%s world=%s spawn=%s" % [WorldAdapter.get_runtime_mode(), WorldAdapter.get_world_id(), str(player.global_position)])
    # Let an explicit first visit resolve its floor and mentor before exposing
    # any frame. Otherwise the home pier briefly appears behind the notebook.
    if shell_ui != null:
        if OS.has_feature("web"):
            var met: bool = await shell_ui.welcome_explorer()
            var arrival: Variant = JavaScriptBridge.get_interface("window").riverArrival
            if met and arrival != null and arrival.enabled:
                var shot := preload("res://scripts/camera/CourseArrival.gd").new()
                add_child(shot)
                await shot.begin(camera, player, hud, shell_ui, arrival)
        else:
            shell_ui.call_deferred("welcome_explorer")
    if OS.has_feature("web"):
        await RenderingServer.frame_post_draw
        JavaScriptBridge.eval("window.learningWorldDrawn?.()")

func _await_restore() -> void:
    var save_client := get_node_or_null("/root/SaveClient")
    if save_client == null or save_client.restore_finished:
        return
    await save_client.restore_completed
func _setup_environment() -> void:
    var art: Dictionary = WorldAdapter.spec.get("artDirection", {})
    var palette: Dictionary = art.get("palette", {})
    var sky_top := _color_from(palette.get("skyTop", "#6C7F80"), Palette.sky_top())
    var sky_horizon := _color_from(palette.get("skyHorizon", "#DDE4DD"), Palette.sky_horizon())
    var background := _color_from(palette.get("ground", "#B8C0B4"), Palette.lawn())
    background = background.lerp(Palette.lawn(), 0.45)
    var environment := Environment.new()
    environment.background_mode = Environment.BG_COLOR
    environment.background_color = sky_horizon.lerp(sky_top, 0.52)
    environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
    environment.ambient_light_color = sky_horizon
    environment.ambient_light_energy = 0.28
    environment.tonemap_mode = Environment.TONE_MAPPER_ACES
    environment.tonemap_exposure = 0.78
    environment.fog_enabled = true
    environment.fog_light_color = sky_horizon.lerp(Color(0.72, 0.80, 0.76), 0.45)
    environment.fog_light_energy = 0.45
    environment.fog_density = 0.0026
    environment.fog_sky_affect = 0.20
    var world_environment := WorldEnvironment.new()
    world_environment.environment = environment
    add_child(world_environment)
    var sun := DirectionalLight3D.new()
    sun.name = "Sun"
    sun.rotation_degrees = Vector3(-52.0, -30.0, 0.0)
    sun.light_energy = 0.52
    sun.light_color = Color(1.0, 0.97, 0.90, 1.0)
    sun.shadow_enabled = true
    sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
    sun.directional_shadow_max_distance = 85.0
    add_child(sun)
    var fill := DirectionalLight3D.new()
    fill.name = "Fill"
    fill.rotation_degrees = Vector3(-24.0, 150.0, 0.0)
    fill.light_energy = 0.16
    fill.light_color = Color(0.66, 0.84, 0.82, 1.0)
    fill.shadow_enabled = false
    add_child(fill)

func _color_from(value: Variant, fallback: Color) -> Color:
    var text := str(value)
    if text.begins_with("#"):
        return Color(text)
    return fallback

func _resolve_entry_spawn() -> Dictionary:
    var entry := WorldAdapter.get_entry_scene()
    var spawn_id := str(entry.get("spawnId", ""))
    if spawn_id != "":
        var spawn_point := WorldAdapter.get_spawn(spawn_id)
        if not spawn_point.is_empty():
            return spawn_point
    if entry.has("position"):
        return entry
    var scene_key := str(entry.get("sceneKey", ""))
    for sid in WorldAdapter.get_spawn_points():
        var spawn_point := WorldAdapter.get_spawn(str(sid))
        if str(spawn_point.get("scene", "")) == scene_key:
            return spawn_point
    return {}

func _spawn_player() -> void:
    var player_script := load("res://scripts/player/PlayerController.gd")
    player = player_script.new()
    player.name = "Player"
    add_child(player)
    var spawn := _resolve_entry_spawn()
    var spawn_position := WorldAdapter.vec3(spawn.get("position", [0, 0, 34]))
    # 存档恢复：若快照携带玩家位置，覆盖出生点。
    var restored: Dictionary = GameState.restored_player
    if GameState.returning_from_interior:
        spawn_position = GameState.outdoor_return_position
        GameState.returning_from_interior = false
    elif restored.has("position"):
        spawn_position = WorldAdapter.vec3(restored.get("position", [spawn_position.x, 0.0, spawn_position.z]))
    elif not WorldAdapter.is_legacy():
        # 教学/数据世界：教师 NPC 常与出生点重合，出生时后撤一段，保证「遇见教师」可见。
        spawn_position = _nudge_spawn_away_from_npcs(spawn_position)
    player.global_position = Vector3(spawn_position.x, spawn_position.y + 0.08, spawn_position.z)
    var facing_value: Variant = restored.get("facing", spawn.get("facing", [-1, 0, 0]))
    if player.has_method("set_facing"):
        player.set_facing(WorldAdapter.vec3(facing_value, Vector3(-1, 0, 0)))
    if WorldAdapter.is_shell() and restored.is_empty():
        player.call("set_facing",Vector3(0.585,0,-0.811))
    GameState.player_outdoor_position = player.global_position

func _nudge_spawn_away_from_npcs(pos: Vector3) -> Vector3:
    var scene_key := str(WorldAdapter.get_entry_scene().get("sceneKey", ""))
    for npc_value in WorldAdapter.get_npcs_in_scenes([scene_key]):
        if typeof(npc_value) != TYPE_DICTIONARY:
            continue
        var npc: Dictionary = npc_value
        var npc_pos := WorldAdapter.vec3(npc.get("position", npc.get("location", {}).get("position", [0, 0, 0])))
        var delta := Vector2(pos.x - npc_pos.x, pos.z - npc_pos.z)
        if delta.length() < 1.3:
            if delta.length() < 0.05:
                delta = Vector2(0.0, 1.0)
            delta = delta.normalized() * 2.4
            print("[Scene] spawn nudged away from %s by %.1fm" % [str(npc.get("npcId", "")), 2.4])
            return Vector3(npc_pos.x + delta.x, pos.y, npc_pos.z + delta.y)
    return pos

func _setup_camera() -> void:
    var camera_script := load("res://scripts/camera/CampusCamera.gd" if WorldAdapter.is_shell() else "res://scripts/camera/IsometricCamera.gd")
    camera = camera_script.new()
    camera.name = "IsometricCamera"
    add_child(camera)
    var art: Dictionary = WorldAdapter.spec.get("artDirection", {})
    var camera_cfg: Dictionary = art.get("camera", {})
    if WorldAdapter.is_shell():
        var facing: Vector3 = player.get_facing()
        camera.setup(player, float(camera_cfg.get("orthoSize", 27.0)))
        if GameState.restored_player.has("facing"):
            camera.look_forward(rad_to_deg(atan2(-facing.x,-facing.z)))
        return
    var ortho_size := float(camera_cfg.get("orthoSize", 24.0))
    camera.setup(player, clampf(ortho_size * 1.72, 36.0, 42.0))
    camera.look_offset = Vector3(-2.0, 0.8, -9.0)
    camera.snap_to_target()

func _setup_shell_ui() -> void:
    # 固定世界使用独立的 36 设施小地图/世界地图；隐藏通用小地图，避免两套地图叠加。
    var minimap_panel := hud.get_node_or_null("HUDRoot/MinimapPanel")
    if minimap_panel != null:
        minimap_panel.visible = false
    var runtime := QuestRuntime.new()
    runtime.accept_quest("quest.shell.orientation")
    var ui_script: GDScript = load("res://scripts/world_shell/ShellMapOverlay.gd")
    if ui_script == null:
        push_error("[Scene] 缺少 ShellMapOverlay，世界地图不可用")
        return
    shell_ui = ui_script.new()
    shell_ui.name = "ShellMapOverlay"
    add_child(shell_ui)
    if shell_ui.has_method("setup"):
        shell_ui.call("setup", player)

func _setup_hud() -> void:
    var hud_script := load("res://scripts/ui/HUD.gd")
    hud = hud_script.new()
    hud.name = "HUD"
    add_child(hud)
    hud.bind_player(player, "outdoor")

func _setup_interaction() -> void:
    var manager_script := load("res://scripts/interaction/InteractionManager.gd")
    interaction_manager = manager_script.new()
    interaction_manager.name = "InteractionManager"
    add_child(interaction_manager)


func _process(_delta: float) -> void:
    if player == null:
        return
    GameState.player_outdoor_facing = player.get_facing()
    if not WorldAdapter.is_shell():
        GameState.player_outdoor_position = player.global_position
    if WorldAdapter.is_shell() and (player.global_position.y < -26. or player.global_position.y < _last_safe_position.y - 12. and (player as CharacterBody3D).velocity.y < -13.):
        var point := _last_safe_position
        if point.y < -12. or not point.is_finite():
            point = _shell_island_arrival("island.central")
        player.call("teleport",point+Vector3.UP*.15)
        GameState.toast_requested.emit("已回到上一个落脚点")
    elif WorldAdapter.is_shell() and (player as CharacterBody3D).is_on_floor():
        GameState.player_outdoor_position = player.global_position
        if _last_safe_position.distance_to(player.global_position) > 1.7:
            _last_safe_position = player.global_position
    # 位置漂移超过阈值即标记待存档；SaveClient 内部做 ≥5s 节流。
    if player.global_position.distance_to(_last_saved_position) > 2.0:
        _last_saved_position = player.global_position
        var save_client := get_node_or_null("/root/SaveClient")
        if save_client != null:
            save_client.mark_dirty()

func _unhandled_input(event: InputEvent) -> void:
    if not WorldAdapter.is_shell():
        return
    if not (event is InputEventKey) or not event.pressed or event.echo:
        return
    var key := (event as InputEventKey).keycode
    if not is_instance_valid(player) or hud.modal_open() or shell_ui.is_modal_open() or not player.get("input_enabled"):
        return
    if key == KEY_ESCAPE and _shell_overview:
        key = KEY_F4
    if key == KEY_F4:
        _shell_overview = not _shell_overview
        if camera != null and camera.has_method("set_overview"):
            var bounds := WorldAdapter.bounds_rect(WorldAdapter.get_bounds())
            var center := Vector3(bounds.position.x + bounds.size.x * 0.5, 0.0, bounds.position.y + bounds.size.y * 0.5)
            var overview_size := maxf(240.0, maxf(bounds.size.x, bounds.size.y) * 0.72)
            camera.call("set_overview", _shell_overview, center, overview_size)
        get_viewport().set_input_as_handled()
        return
    # Browser function keys stay available for refresh and fullscreen in normal play.
    if OS.has_feature("web") and not shell_builder.qa_enabled:
        return
    # QA：F5 直接到化学演示课区域，便于验收 NPC 授课与实验台链路。
    if key == KEY_F5 and player != null:
        var point := Vector3.ZERO
        for anchor in WorldAdapter.spec.extensions.shell.npcAnchors:
            if anchor.anchorId == "npc.anchor.chemistry.mentor":
                point = WorldAdapter.vec3(anchor.position) + Vector3(-1.8, 0, -0.4)
                break
        if point == Vector3.ZERO:
            return
        player.call("teleport", point)
        _shell_overview = false
        if camera != null and camera.has_method("set_overview"):
            camera.call("set_overview", false, point, 27.0)
        print("[QA] teleport chemistry-demo")
        get_viewport().set_input_as_handled()
        return
    # QA 快速巡视：F6–F12 传送到主要岛屿到达点（不改变世界几何/存档规则）。
    var island_keys := {
        KEY_F6: "island.central",
        KEY_F7: "island.volcano",
        KEY_F8: "island.snow",
        KEY_F9: "island.science",
        KEY_F10: "island.workshop",
        KEY_F11: "island.nature",
        KEY_F12: "island.history",
    }
    # Shift reaches the remaining stops on the same QA route.
    if event.shift_pressed and shell_builder.qa_enabled:
        island_keys = {
            KEY_F6: "island.knowledge",
            KEY_F7: "island.airship",
            KEY_F8: "island.rest",
            KEY_F9: "island.crystal",
            KEY_F10: "island.cave-chamber",
        }
    if island_keys.has(key) and player != null:
        var island_id := str(island_keys[key])
        var arrival := _shell_island_arrival(island_id)
        # 到达点一律取 shell 数据里的 arrival（已按世界尺度编译），不再写死坐标，
        # 否则世界放大后会把玩家丢到岛外或空地。
        if player.has_method("teleport"):
            player.call("teleport", arrival)
        _shell_overview = false
        if camera != null and camera.has_method("set_overview"):
            camera.call("set_overview", false, arrival, 27.0)
        print("[QA] teleport " + island_id)
        get_viewport().set_input_as_handled()

func _shell_island_arrival(island_id: String) -> Vector3:
    var shell: Dictionary = WorldAdapter.spec.get("extensions", {}).get("shell", {})
    for island_value in shell.get("islands", []):
        if typeof(island_value) == TYPE_DICTIONARY and str(island_value.get("islandId", "")) == island_id:
            return WorldAdapter.vec3(island_value.get("arrival", [0, 0, 0]))
    return Vector3(0, 0, 30)
