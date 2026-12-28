extends Node3D
## InteriorWorld — legacy 主元展厅专属室内 Scene（PivotGallery.tscn 挂载）。
## GameState/QuestManager 是 Autoload，因此室内外切换不会丢任务状态。
## 室内 ID 优先取 GameState.current_interior_id；generic 室内由 GenericInteriorWorld 承载。

var world_manager: WorldManager
var player: Node3D
var camera: Camera3D
var hud: CanvasLayer
var interaction_manager: Node

func _ready() -> void:
	var interior_id := GameState.current_interior_id
	if interior_id == "":
		interior_id = "interior.pivot-gallery"
	GameState.current_scene_id = interior_id
	_setup_environment()
	world_manager = WorldManager.new()
	world_manager.name = "InteriorWorldManager"
	add_child(world_manager)
	world_manager.build_interior(self, interior_id)
	_spawn_player()
	_setup_camera()
	_setup_hud()
	_setup_interaction()
	print("[Scene] interior ready %s spawn=%s" % [interior_id, str(player.global_position)])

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

func _spawn_player() -> void:
	var player_script := load("res://scripts/player/PlayerController.gd")
	player = player_script.new()
	player.name = "Player"
	add_child(player)
	var spawn_data := GameState.pending_interior_spawn
	if spawn_data.is_empty():
		spawn_data = WorldAdapter.get_spawn("spawn.pivot.interior")
	var spawn_position := WorldAdapter.vec3(spawn_data.get("position", [10, 0, 0]))
	player.global_position = Vector3(spawn_position.x, 0.08, spawn_position.z)
	var facing_value: Variant = spawn_data.get("facing", [-1, 0, 0])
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
	set_process_unhandled_input(true)

func _unhandled_input(event: InputEvent) -> void:
	if not (event is InputEventKey) or not event.pressed or event.echo:
		return
	match event.physical_keycode:
		KEY_F6:
			player.global_position = Vector3(11.0, 0.08, 0.0)
			print("[Debug] interior F6 exit portal")
		KEY_F8:
			player.global_position = Vector3(-2.0, 0.08, -2.2)
			print("[Debug] interior F8 cheng")
		KEY_F9:
			player.global_position = Vector3(0.0, 0.08, 5.3)
			print("[Debug] interior F9 rowop")
		KEY_F10:
			player.global_position = Vector3(-4.0, 0.08, -0.6)
			print("[Debug] interior F10 matrix")