extends CanvasLayer
## One compass fragment per district. Positions follow the actual ground at runtime.
signal track_requested(point: Vector3, title: String, island: String)
const STOPS := [
	["central", 5.8,94.6,"启程","沿湖畔石路往双塔门走","两座塔顶的旗帜指向同一片天空。"],
	["science",143.4,-22.5,"星轨","寻找通往圆顶大厅的第一段弯道","每个发现都始于一次仔细的观察。"],
	["workshop",142.3,64.7,"风轮","看风车的帆叶越过屋顶","工匠用风驱动轮轴，转动一整座工坊。"],
	["nature",-121.1,106.4,"涟漪","从木桥下到靠湖的草地","沿着涟漪，能找到一条隐入林间的溪流。"],
	["volcano",-157.4,-76.3,"余烬","循矿灯寻找山脚洞口","黑色石柱之间，矿石仍透出暖光。"],
	["snow",25.3,-184.6,"霜花","沿缆车站前的雪路向北","雪地里的足迹一直延伸到观测台。"],
	["history",111.8,172.3,"回声","走向老城的石拱门","石头记下了许多代人的脚步。"],
	["knowledge",-11.6,-118.2,"年轮","沿树岛小径走向树荫","每一圈年轮都是一个生长季的记忆。"],
	["airship",36.,148.,"信风","从桥头走向飞艇","收起缆绳的那一刻，甲板轻轻一颤。"],
	["rest",5.,201.6,"午后","在南方小岛的东桥边歇脚","云从两座桥下缓缓流过。"],
	["cave-chamber",-208.,-85.,"暗河","从火山洞口进入，沿地下石道向西","远处的晶门在黑暗里发亮。"],
	["crystal",-280.8,242.7,"棱镜","穿过地下晶门，走向矿脉","微光穿过晶体，化作满地彩虹。"]
]
const INK := Color("#102f38")
const GOLD := Color("#f1ca80")
const PAPER := Color("#fff5d7")
var player: CharacterBody3D
var shell: Dictionary
var stamps: Array[Node3D] = []
var locations: Array[Vector3] = []
var panel: Control
var title_label: Label
var cards: GridContainer
var selected := -1
var _timer := 0.
var _count := 0
var ui: CanvasLayer

func setup(avatar: CharacterBody3D, data: Dictionary) -> void:
	layer = 31
	player = avatar
	shell = data
	ui = get_tree().get_first_node_in_group("shell_ui")
	var space := player.get_world_3d().direct_space_state
	for i in STOPS.size():
		var row: Array = STOPS[i]
		var here := _island(i)
		var at := Vector3(row[1],here.topY,row[2])
		var ray := PhysicsRayQueryParameters3D.create(at+Vector3.UP*2.25,at-Vector3.UP*2.6,1,[player.get_rid()])
		var ground := space.intersect_ray(ray)
		if not ground.is_empty():
			at.y = ground.position.y
		locations.append(at)
		if _owned(i):
			_count += 1
			stamps.append(null)
		else:
			stamps.append(_place(at,i))
	_build()

func _island(i: int) -> Dictionary:
	return ui._island("island."+str(STOPS[i][0]))

func _key(i: int) -> String:
	return "world.shell.stamp."+str(STOPS[i][0])

func _owned(i: int) -> bool:
	return GameState.has_flag(_key(i))

func _place(pos: Vector3, i: int) -> Node3D:
	var node := Node3D.new()
	node.name = "Compass_"+str(i)
	get_parent().add_child(node)
	node.position = pos + Vector3.UP*1.4
	var glow := StandardMaterial3D.new()
	glow.albedo_color = Color("#ffda65")
	glow.emission_enabled = true
	glow.emission = Color("#ffae38")
	glow.emission_energy_multiplier = .65
	for s in [1.,-1.]:
		var tip := Geo.cylinder(node, .006 if s>0 else .25,.25 if s>0 else .006,.44,Vector3.UP*s*.22,GOLD,"Sunstone",6,false)
		tip.material_override = glow
	for side in [-1.,1.]:
		var ring := Geo.torus(node,.55,.58,Vector3.ZERO,GOLD,"Epicycle",32)
		ring.rotation = Vector3(1.18,side*.66,0.)
		ring.material_override = glow
		for h in [-1.,1.]:
			Geo.cylinder(node,.015,.067,.19,Vector3(.74*side,.39*h,.025),GOLD,"Spark",4,false).material_override = glow
	for mesh in node.get_children():
		mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		mesh.visibility_range_end = 58.
	return node

func _process(delta: float) -> void:
	_timer += delta
	if not is_instance_valid(player) or panel == null or not player.input_enabled:
		return
	for i in stamps.size():
		var token := stamps[i]
		if not is_instance_valid(token):
			continue
		var at := locations[i]
		if at.distance_squared_to(player.global_position) > 3600.:
			continue
		token.position.y = at.y + 1.49 + sin(_timer*2.05+i)*.155
		token.rotation = Vector3(.16*sin(_timer*2.1),_timer*1.18+i,.13)
		if absf(at.y-player.global_position.y) < 2.35 and Vector2(at.x,at.z).distance_to(Vector2(player.position.x,player.position.z)) < 2.12:
			_collect(i)

func _collect(i: int) -> void:
	if _owned(i):
		return
	stamps[i].queue_free()
	stamps[i] = null
	_count += 1
	GameState.set_flag(_key(i),true)
	var reward := ""
	match _count:
		3: reward = "溪岸旅人"
		6: reward = "群岛领航员"
		12: reward = "河湾探险家"
	if reward != "":
		GameState.add_item(reward)
	if selected == i:
		selected = -1
		ui.clear_target()
	GameState.toast_requested.emit("拾得「%s」   %d / 12%s" % [STOPS[i][3],_count,"    获得称号「"+reward+"」" if reward != "" else ""])
	if OS.has_feature("web"):
		JavaScriptBridge.eval("window.riverSound?.play('seal')")
	SaveClient.request_save()

func summary_text() -> String:
	return "印记  %d / 12" % _count

func _label(parent: Control, text: String, pt: int, color: Color) -> Label:
	var item := Label.new()
	item.text = text
	item.add_theme_font_size_override("font_size",pt)
	item.add_theme_color_override("font_color",color)
	parent.add_child(item)
	return item

func _build() -> void:
	panel = ColorRect.new()
	panel.color = Color("#071c26db")
	panel.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	panel.theme = ui._root.theme
	add_child(panel)
	panel.hide()
	var page := PanelContainer.new()
	panel.add_child(page)
	page.set_anchors_preset(Control.PRESET_CENTER)
	page.offset_left = -582
	page.offset_top = -364
	page.offset_right = 582
	page.offset_bottom = 364
	var frame: StyleBoxFlat = ui._style(INK, GOLD)
	frame.content_margin_left = 34
	frame.content_margin_right = 34
	frame.content_margin_top = 27
	frame.content_margin_bottom = 23
	page.add_theme_stylebox_override("panel",frame)
	var stack := VBoxContainer.new()
	stack.add_theme_constant_override("separation",12)
	page.add_child(stack)
	var head := HBoxContainer.new()
	stack.add_child(head)
	title_label = _label(head,"群岛手账",30,PAPER)
	title_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var close := Button.new()
	close.text = "返回世界   B"
	close.pressed.connect(close_journal)
	head.add_child(close)
	_label(stack,"每座岛都藏着一枚金色印记，走近即可收集。集齐 3、6、12 枚，各解锁一个旅行称号。",17,GOLD)
	cards = GridContainer.new()
	cards.columns = 3
	cards.size_flags_vertical = Control.SIZE_EXPAND_FILL
	cards.add_theme_constant_override("h_separation",12)
	cards.add_theme_constant_override("v_separation",11)
	stack.add_child(cards)
	_label(stack,"选择一条线索来追踪它。借助地图快速抵达已开放的设施，再沿罗盘指示寻找。",16,Color("#aad3c9"))

func open_journal() -> void:
	if not player.input_enabled:
		return
	player.set_input_enabled(false)
	panel.show()
	title_label.text = "群岛手账    /    "+summary_text()
	for card in cards.get_children():
		cards.remove_child(card)
		card.queue_free()
	for i in STOPS.size():
		var row: Array = STOPS[i]
		var done := _owned(i)
		var card := Button.new()
		card.custom_minimum_size = Vector2(344,118)
		card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		card.size_flags_vertical = Control.SIZE_EXPAND_FILL
		card.alignment = HORIZONTAL_ALIGNMENT_LEFT
		card.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		card.text = "%02d    %s   ·   %s\n%s\n%s" % [i+1,_island(i).name,row[3],row[5] if done else row[4],"◆   已收集" if done else ("正在追踪" if selected == i else "追踪线索   →")]
		card.add_theme_font_size_override("font_size",17)
		card.disabled = done
		card.add_theme_stylebox_override("focus", preload("res://scripts/ui/ButtonShape.gd").outline(GOLD, 28))
		for state in ["normal","disabled","hover","pressed"]:
			var bg: StyleBoxFlat = ui._style(Color("#2a6060") if state in ["hover","pressed"] else (Color("#4a4936") if done else Color("#19434b")),GOLD if done or i == selected or state=="hover" else Color("#45807c"))
			bg.set_corner_radius_all(28)
			bg.corner_detail = 12
			bg.content_margin_left = 17
			bg.content_margin_right = 14
			card.add_theme_stylebox_override(state,bg)
			card.add_theme_color_override("font_"+state+"_color",GOLD if done else PAPER)
		card.add_theme_color_override("font_color",PAPER)
		card.pressed.connect(_choose.bind(i))
		cards.add_child(card)

func _choose(i: int) -> void:
	selected = i
	close_journal()
	track_requested.emit(locations[i],str(STOPS[i][3])+"印记",str(_island(i).islandId))

func close_journal() -> void:
	panel.hide()
	player.set_input_enabled(true)

func is_open() -> bool:
	return panel != null and panel.visible
