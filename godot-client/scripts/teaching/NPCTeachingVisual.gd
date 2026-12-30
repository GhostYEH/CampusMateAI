class_name NPCTeachingVisual
extends Node3D
## NPCTeachingVisual — 教师 NPC 的教学表现层。
## 复用资产库中的角色 GLB 与 idle 动画；补充朝向玩家、说话脉冲、阶段徽标与完成状态。
## 只读 TeachingDirector 的状态，不改变任何教学数据。资产缺失时优雅降级，保留程序化占位体。

var _npc_node: Node3D
var _npc: Dictionary
var _director: Node
var _model_root: Node3D
var _animation: AnimationPlayer
var _badge: Label3D
var _speech: Label3D
var _pulse_ring: MeshInstance3D
var _height := 1.72
var _state_timer := 0.0
var _stage := ""
var _talking := false
var _in_conversation := false
var _base_model_yaw := PI

func setup(npc_node: Node3D, npc: Dictionary, director: Node) -> void:
    _npc_node = npc_node
    _npc = npc
    _director = director
    _height = float(npc.get("placeholder", {}).get("height", npc.get("appearance", {}).get("height", 1.72)))
    _spawn_character()
    _build_badge()
    _refresh_state(true)

func _spawn_character() -> void:
    # NPCInteractable 已按固定角色资产挂载模型时不再重复加载，避免同一 NPC 两个身体。
    if _npc_node != null and _npc_node.get_node_or_null("CharacterModel") != null:
        return
    var extensions: Dictionary = _npc.get("extensions", {})
    var asset_id := str(extensions.get("characterAssetId", ""))
    if asset_id == "":
        return
    var asset := WorldAdapter.get_asset(asset_id)
    if asset.is_empty():
        return
    var path := str(asset.get("runtime", {}).get("glbPath", asset.get("source", "")))
    if path == "" or not ResourceLoader.exists(path):
        path = "res://assets/models/%s.glb" % asset_id.replace(".", "-")
    if not ResourceLoader.exists(path):
        push_warning("[NPCVisual] 角色资产缺失: " + asset_id)
        return
    var scene: PackedScene = load(path)
    if scene == null:
        return
    var instance := scene.instantiate()
    if instance == null:
        return
    _model_root = Node3D.new()
    _model_root.name = "TeacherModel"
    add_child(_model_root)
    _model_root.add_child(instance)
    var scale_factor := float(asset.get("runtime", {}).get("scale", 1.0))
    if scale_factor <= 0.0:
        scale_factor = 1.0
    _model_root.scale = Vector3.ONE * scale_factor
    var players := instance.find_children("*", "AnimationPlayer", true, false)
    if not players.is_empty():
        _animation = players[0] as AnimationPlayer
        _play_idle()
    # 角色模型朝向：GLB 默认面向 +Z，与交互体的 -Z 前向相差 180°。
    _base_model_yaw = PI
    _model_root.rotation.y = _base_model_yaw
    # 隐藏程序化占位体，保留脚下光环与姓名。
    for node_name in ["NpcBody", "NpcHead", "NpcVisor"]:
        var placeholder := _npc_node.get_node_or_null(node_name)
        if placeholder != null:
            placeholder.visible = false
    print("[NPCVisual] character=%s path=%s anims=%s" % [asset_id, path, str(_animation != null)])

func _play_idle() -> void:
    if _animation == null:
        return
    for animation_name in _animation.get_animation_list():
        if str(animation_name).to_lower().contains("idle"):
            _animation.play(str(animation_name))
            return
    var names := _animation.get_animation_list()
    if not names.is_empty():
        _animation.play(str(names[0]))

func _build_badge() -> void:
    _badge = Label3D.new()
    _badge.font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
    _badge.font_size = 30
    _badge.pixel_size = 0.008
    _badge.billboard = BaseMaterial3D.BILLBOARD_ENABLED
    _badge.no_depth_test = true
    _badge.outline_modulate = Color(0.05, 0.08, 0.07, 0.92)
    _badge.outline_size = 10
    _badge.position = Vector3(0, _height + 1.95, 0)
    _badge.text = "可授课"
    add_child(_badge)

    _speech = Label3D.new()
    _speech.font = _badge.font
    _speech.font_size = 46
    _speech.pixel_size = 0.008
    _speech.text = "…"
    _speech.billboard = BaseMaterial3D.BILLBOARD_ENABLED
    _speech.no_depth_test = true
    _speech.modulate = Palette.gold_light()
    _speech.position = Vector3(0.62, _height + 0.95, 0)
    _speech.visible = false
    add_child(_speech)

    var torus := TorusMesh.new()
    torus.inner_radius = 0.55
    torus.outer_radius = 0.6
    _pulse_ring = MeshInstance3D.new()
    _pulse_ring.mesh = torus
    _pulse_ring.rotation_degrees.x = 90.0
    _pulse_ring.position.y = 1.2
    _pulse_ring.material_override = Palette.material(Palette.gold_light(), Palette.gold(), 1.0, true)
    _pulse_ring.visible = false
    add_child(_pulse_ring)

func _process(delta: float) -> void:
    _state_timer += delta
    if _state_timer >= 0.3:
        _state_timer = 0.0
        _refresh_state(false)
    if _badge != null:
        _badge.position.y = _height + 1.95 + sin(Time.get_ticks_msec() * 0.0022) * 0.05
    if _talking and _speech != null:
        _speech.visible = fmod(Time.get_ticks_msec() * 0.001, 1.0) < 0.75
    if _pulse_ring != null and _talking:
        var s := 1.0 + sin(Time.get_ticks_msec() * 0.006) * 0.08
        _pulse_ring.scale = Vector3(s, 1.0, s)
    _face_nearby_player(delta)

func set_conversation(active: bool) -> void:
    _in_conversation = active
    _refresh_state(true)

func _refresh_state(force: bool) -> void:
    if _director == null:
        return
    var state: Dictionary = _director.call("npc_state", str(_npc.get("npcId", "")))
    var mode := str(state.get("mode", ""))
    var stage := str(state.get("stage", ""))
    var key := mode + "|" + stage
    if key == _stage and not force:
        return
    _stage = key
    var hud := get_tree().get_first_node_in_group("hud")
    var dialogue_visible := false
    if hud != null:
        var view = hud.get("teaching_dialogue")
        if view != null and view is Control:
            dialogue_visible = (view as Control).visible
    _talking = not _in_conversation and dialogue_visible and (mode == "continue" or mode == "summary" or mode == "resume")
    if _speech != null:
        _speech.visible = _talking
    if _pulse_ring != null:
        _pulse_ring.visible = _talking
    if _badge == null:
        return
    var label := "可授课"
    var color := Palette.gold_light()
    match mode:
        "start":
            label = "可授课"
        "resume":
            label = "继续课程"
        "continue":
            label = "讲解 · " + TeachingContract.stage_label(stage)
        "waiting":
            label = "实践进行中"
            color = Palette.teal_light()
        "summary":
            label = "待总结"
            color = Palette.teal_light()
        "review":
            label = "✓ 已完成"
            color = Palette.gold_light()
        _:
            label = ""
    if WorldAdapter.is_shell():
        label = str({"start":"有条线索","resume":"接着聊","continue":"聊一聊","waiting":"等你回来","summary":"分享发现","review":"✓ 已回访"}.get(mode,""))
    _badge.text = label
    _badge.modulate = color
    _badge.visible = not _in_conversation and label != ""

## 玩家进入 5.5m 内平滑转身面向玩家；离开后平滑恢复基础朝向。
func _face_nearby_player(delta: float) -> void:
    if _model_root == null:
        return
    var player_pos: Vector3 = GameState.player_outdoor_position
    var distance := player_pos.distance_to(_npc_node.global_position)
    var target_yaw := _base_model_yaw
    if distance <= 5.5:
        var to_player := player_pos - _npc_node.global_position
        if Vector2(to_player.x, to_player.z).length() >= 0.2:
            target_yaw = atan2(to_player.x, to_player.z) + PI
    var current := _model_root.rotation.y
    var difference := wrapf(target_yaw - current, -PI, PI)
    _model_root.rotation.y = current + difference * clampf(delta * 5.0, 0.0, 1.0)
