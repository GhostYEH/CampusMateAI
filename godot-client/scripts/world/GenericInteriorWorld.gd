extends Node3D
## GenericInteriorWorld — generic 模式通用室内 Scene。
## 按 GameState.current_interior_id 从 bundle 快照动态装配；出生点优先传送门目标，其次 interior.spawn。

var builder: GenericInteriorBuilder
var player: Node3D
var camera: Camera3D
var hud: CanvasLayer
var interaction_manager: Node

func _ready() -> void:
    var interior_id := GameState.current_interior_id
    if interior_id == "":
        var interiors := WorldAdapter.get_interiors()
        if interiors.size() > 0 and typeof(interiors[0]) == TYPE_DICTIONARY:
            interior_id = str(interiors[0].get("interiorId", ""))
    GameState.current_scene_id = interior_id
    _setup_environment()
    builder = GenericInteriorBuilder.new()
    builder.name = "GenericInteriorBuilder"
    add_child(builder)
    builder.build(self, interior_id)
    _spawn_player(interior_id)
    _setup_camera()
    _setup_hud()
    _setup_interaction()
    print("[Scene] generic interior ready %s spawn=%s" % [interior_id, str(player.global_position)])

func _setup_environment() -> void:
    var environment := Environment.new()
    environment.background_mode = Environment.BG_COLOR
    environment.background_color = Color(0.863, 0.812, 0.722, 1.0)
    environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
    environment.ambient_light_color = Color(1.0, 0.91, 0.78, 1.0)
    environment.ambient_light_energy = 0.30
    environment.tonemap_mode = Environment.TONE_MAPPER_ACES
    environment.tonemap_exposure = 0.85
    var world_environment := WorldEnvironment.new()
    world_environment.environment = environment
    add_child(world_environment)
    var sun := DirectionalLight3D.new()
    sun.name = "InteriorSun"
    sun.rotation_degrees = Vector3(-52.0, -30.0, 0.0)
    sun.light_energy = 0.45
    sun.light_color = Color(1.0, 0.90, 0.72, 1.0)
    sun.shadow_enabled = true
    sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
    sun.directional_shadow_max_distance = 40.0
    add_child(sun)
    var fill := DirectionalLight3D.new()
    fill.name = "InteriorFill"
    fill.rotation_degrees = Vector3(-24.0, 150.0, 0.0)
    fill.light_energy = 0.10
    fill.light_color = Color(0.62, 0.80, 0.78, 1.0)
    fill.shadow_enabled = false
    add_child(fill)

func _resolve_spawn(interior_id: String) -> Dictionary:
    if not GameState.pending_interior_spawn.is_empty():
        return GameState.pending_interior_spawn
    var interior := WorldAdapter.get_interior(interior_id)
    var spawn_value: Variant = interior.get("spawn", [])
    if typeof(spawn_value) == TYPE_ARRAY and spawn_value.size() >= 2:
        return {"position": spawn_value}
    for spawn_id in WorldAdapter.get_spawn_points():
        var sp: Dictionary = WorldAdapter.get_spawn(str(spawn_id))
        if str(sp.get("scene", "")) == interior_id:
            return sp
    return {}

func _spawn_player(interior_id: String) -> void:
    var player_script := load("res://scripts/player/PlayerController.gd")
    player = player_script.new()
    player.name = "Player"
    add_child(player)
    var spawn := _resolve_spawn(interior_id)
    var spawn_position := WorldAdapter.vec3(spawn.get("position", [10, 0, 0]))
    player.global_position = Vector3(spawn_position.x, 0.08, spawn_position.z)
    var facing_value: Variant = spawn.get("facing", [-1, 0, 0])
    if player.has_method("set_facing"):
        player.set_facing(WorldAdapter.vec3(facing_value, Vector3(-1, 0, 0)))

func _setup_camera() -> void:
    var camera_script := load("res://scripts/camera/IsometricCamera.gd")
    camera = camera_script.new()
    camera.name = "IsometricCamera"
    add_child(camera)
    camera.setup(player, 30.0)
    camera.look_offset = Vector3(-5.5, 1.0, -4.0)
    camera.snap_to_target()

func _setup_hud() -> void:
    var hud_script := load("res://scripts/ui/HUD.gd")
    hud = hud_script.new()
    hud.name = "HUD"
    add_child(hud)
    hud.bind_player(player, "interior")

func _setup_interaction() -> void:
    var manager_script := load("res://scripts/interaction/InteractionManager.gd")
    interaction_manager = manager_script.new()
    interaction_manager.name = "InteractionManager"
    add_child(interaction_manager)