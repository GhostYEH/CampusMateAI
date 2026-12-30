extends TeachingDialogueView
## The same in-world conversation handles an encounter, a follow-up question
## and a return visit. Only TeachingDirector may advance or award evidence.
const INK := Color("#102e36")
const SEA := Color("#c1ddd6")
const GOLD := Color("#ffda92")
const PAPER := Color("#f8f5e6")
const ENGRAVING := preload("res://assets/river-etching.svg")
const GATE := "npc.anchor.central.guide"
var _nameplate: Label
var _badge: Label
var _message: RichTextLabel
var _reading := preload("res://scripts/teaching/CourseVisual.gd").new()
var _illustrated := false
var _actions: HBoxContainer
var _picks: GridContainer
var _input_box: LineEdit
var _choices: Array = []
var _default_action: Callable
var _listen: Button
var _automatic: Button
var _auto := true
var _current_line := ""
var _emphasis := ""
var _mode := ""
var _utterance := 0
var _auto_line := false
var _last_step: Dictionary = {}
var _call_id := 0
var _polling := false
var _job := ""
var _destination := ""
var _job_note := ""
var _invitations: Array = []
var _encounter: Dictionary = {}
var _title_strip: HBoxContainer
var _voice_poll := 0.0
var _audio_state := ""
var _page_signature := ""
var _response := ""
var _npc_id := ""
var _world_task := false
var _web_text := false
var _recent_turn := ""
var _walking_view := {}

func _ready() -> void:
    name = "WorldConversation"
    set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
    visible = false
    var skin := _style(INK,Color("#b9925b"),0.965)
    skin.set_corner_radius_all(2)
    skin.set_border_width_all(1)
    skin.content_margin_left = 26
    skin.content_margin_right = 26
    skin.content_margin_top = 14
    skin.content_margin_bottom = 14
    add_theme_stylebox_override("panel",skin)
    var stack := VBoxContainer.new()
    stack.add_theme_constant_override("separation",10)
    add_child(stack)
    _title_strip = HBoxContainer.new()
    _title_strip.add_theme_constant_override("separation",14)
    stack.add_child(_title_strip)
    var crest := Control.new()
    crest.custom_minimum_size = Vector2(36, 40)
    crest.draw.connect(_draw_compass.bind(crest))
    _title_strip.add_child(crest)
    _nameplate = _label(23, GOLD)
    _title_strip.add_child(_nameplate)
    _badge = _label(16,SEA)
    _badge.size_flags_horizontal = Control.SIZE_EXPAND_FILL
    _badge.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
    _title_strip.add_child(_badge)
    _listen = _button("重听",_toggle_audio,_title_strip)
    _automatic = _button("自动  开",_toggle_auto,_title_strip)
    _listen.visible = OS.has_feature("web")
    _automatic.visible = _listen.visible
    _button("离开  Esc",_leave,_title_strip)
    _message = RichTextLabel.new()
    _message.size_flags_vertical = Control.SIZE_EXPAND_FILL
    _message.selection_enabled = true
    _message.add_theme_color_override("default_color",PAPER)
    _message.add_theme_constant_override("line_separation",7)
    stack.add_child(_reading)
    _reading.attach(_message)
    # Give the learner time to inspect an annotation after the voice ends.
    _reading.annotation_opened.connect(func(label: String):
        _auto_line = false
        _paint_line(_current_line, label if not label.is_empty() else _emphasis)
    )
    _picks = GridContainer.new()
    _picks.columns = 2
    _picks.add_theme_constant_override("h_separation",10)
    _picks.add_theme_constant_override("v_separation",6)
    stack.add_child(_picks)
    _input_box = LineEdit.new()
    _input_box.custom_minimum_size.y = 46
    _input_box.add_theme_font_size_override("font_size",20)
    _input_box.add_theme_color_override("font_color",PAPER)
    _input_box.add_theme_color_override("caret_color",GOLD)
    _input_box.add_theme_color_override("font_placeholder_color",Color("#b5c9c6"))
    var writing := StyleBoxFlat.new()
    writing.bg_color = Color("#09232bf0")
    writing.border_color = SEA
    writing.border_width_bottom = 1
    writing.content_margin_left = 12
    _input_box.add_theme_stylebox_override("normal",writing)
    var focus := StyleBoxFlat.new()
    focus.bg_color = Color.TRANSPARENT
    focus.border_color = GOLD
    focus.border_width_bottom = 2
    _input_box.add_theme_stylebox_override("focus",focus)
    _input_box.text_submitted.connect(func(_value: String): _submit_input())
    stack.add_child(_input_box)
    _actions = HBoxContainer.new()
    _actions.add_theme_constant_override("separation",18)
    stack.add_child(_actions)
    get_viewport().size_changed.connect(_fit)
    _fit()

func _draw_compass(crest: Control) -> void:
    var center := crest.size / 2
    crest.draw_arc(center,14,0,TAU,64,GOLD,1.5,true)
    for i in 8:
        var ray := Vector2.UP.rotated(i * PI / 4)
        var end := center + ray * (18 if i % 2 == 0 else 9)
        var fin := ray.orthogonal() * (4 if i % 2 == 0 else 2)
        crest.draw_colored_polygon(PackedVector2Array([center,center+fin,end]), GOLD)
        crest.draw_line(end,center-fin,GOLD,1,true)

func _draw() -> void:
    # Fade into the slate beside the notes and keep the waterline at the rail.
    var width := minf(size.x * 0.57, 610)
    var extent := Vector2(width, width * ENGRAVING.get_height() / ENGRAVING.get_width())
    var corner := size - Vector2(2,5)
    var uv := PackedVector2Array([Vector2.ZERO, Vector2.RIGHT, Vector2.ONE, Vector2.DOWN])
    var vertices := PackedVector2Array()
    for point in uv: vertices.append(corner - extent + extent * point)
    var tint := PackedColorArray([Color(1,1,1,0),Color(1,1,1,0.05),Color(1,1,1,0.49),Color(1,1,1,0)])
    draw_polygon(vertices,tint,uv,ENGRAVING)
    var brass := Color("#c19b62")
    for edge in [3.0,size.y-4]:
        draw_line(Vector2(1,edge),Vector2(size.x-1,edge),Color("#745035"),4)
        draw_line(Vector2(1,edge-1),Vector2(size.x-1,edge-1),brass,1)
    var rail := 70 if get_window().size.y <= 600 else 58
    draw_line(Vector2(26,rail),Vector2(size.x-26,rail),Color("#dcb57761"))
    for i in 25:
        var x := size.x * 0.59 + i * 8
        draw_line(Vector2(x,rail),Vector2(x,rail-(7 if i % 5 == 0 else 3)),Color("#dcb57780"))

func _label(px: int, tint: Color) -> Label:
    var text_label := Label.new()
    text_label.add_theme_font_size_override("font_size",px)
    text_label.add_theme_color_override("font_color",tint)
    return text_label

func _button(caption: String, callback: Callable, host: Container, primary := false) -> Button:
    var b := Button.new()
    b.text = caption
    b.focus_mode = Control.FOCUS_NONE
    b.custom_minimum_size = Vector2(0,40)
    b.add_theme_font_size_override("font_size",18)
    b.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
    for state in ["normal","hover","pressed"]:
        var skin := StyleBoxFlat.new()
        skin.bg_color = Color.TRANSPARENT if state == "normal" else Color("#39717295")
        skin.content_margin_left = 10
        skin.content_margin_right = 10
        if host != _title_strip:
            skin.border_width_bottom = 2 if primary or state != "normal" else 1
            skin.border_color = GOLD if primary or state != "normal" else Color("#93bbb765")
        b.add_theme_stylebox_override(state,skin)
    b.add_theme_color_override("font_color",GOLD if primary else SEA)
    b.add_theme_color_override("font_hover_color",PAPER)
    b.add_theme_color_override("font_pressed_color",GOLD)
    b.add_theme_color_override("font_disabled_color",Color("#87a1a0"))
    b.pressed.connect(callback)
    host.add_child(b)
    return b

func _fit() -> void:
    var vp := get_viewport().get_visible_rect().size
    var compact := get_window().size.y <= 600
    var half := minf((587.0 if _illustrated else 517.0) + (72 if compact else 0), vp.x * 0.47)
    _message.add_theme_font_size_override("normal_font_size",24 if compact else 21)
    _reading.set_compact(compact)
    for bar in [_title_strip, _actions, _picks]:
        for control in bar.get_children():
            if control is Button:
                control.add_theme_font_size_override("font_size",22 if compact else 18)
                control.custom_minimum_size.y = 52 if compact or bar == _picks else 40
    offset_left = -half
    offset_right = half
    offset_bottom = -26
    var h := 378.0 if _illustrated else 242.0
    if _input_box.visible: h = 244 if _mode == "question" else 277
    if _picks.visible:
        if _mode=="gate_list":
            h = 259 if _choices.size()<=2 else 327
        else:
            h = 335 if _current_line.length()<=80 else 406
            if _choices.size()<=2: h -= 48
            for choice in _picks.get_children():
                if choice.text.length()>23:
                    h += 45
                    break
    offset_top = offset_bottom - minf(h + (54 if compact else 0), vp.y * 0.78)
    queue_redraw()

func _wipe(host: Node) -> void:
    for n in host.get_children():
        host.remove_child(n)
        n.queue_free()

func _panel(mode: String, tag: String) -> void:
    _close_input()
    _reading.clear_visual()
    _illustrated = false
    _mode = mode
    _default_action = Callable()
    _choices.clear()
    _wipe(_actions)
    _wipe(_picks)
    _picks.visible = false
    _input_box.visible = false
    _input_box.release_focus()
    _badge.text = tag
    _listen.disabled = false
    _fit()

func _respond(label: String, action: Callable) -> void:
    _choices.append(action)
    var button := _button(label,action,_picks)
    button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    button.alignment = HORIZONTAL_ALIGNMENT_LEFT
    button.custom_minimum_size = Vector2(325,52)
    button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
    _picks.visible = true
    _fit()

func _reply(label: String, action: Callable, primary := false) -> void:
    if primary: _default_action = action
    _button(label,action,_actions,primary)

func _say(text: String, highlight := "", continues := false) -> void:
    _current_line = text.strip_edges()
    _emphasis = highlight
    _fit()
    _paint_line(_current_line, highlight)
    _utterance += 1
    _auto_line = continues
    _audio_state = ""
    if OS.has_feature("web"):
        JavaScriptBridge.eval("window.riverVoice?.say("+JSON.stringify(_current_line)+")",true)

func _paint_line(text: String, highlight: String) -> void:
    _message.clear()
    var pos := text.find(highlight) if not highlight.is_empty() else -1
    if pos < 0 and _lesson != null and not _mode.begins_with("gate"):
        # 只标出这句话里确实出现的词，不把模型提供的标记当作富文本。
        var terms := [_lesson.station_name(),_lesson.kp_title()]
        for term in terms:
            var needle := str(term)
            if needle.length()>=2 and needle.length()<=18 and text.contains(needle):
                highlight = needle
                pos = text.find(needle)
                break
        if pos < 0:
            var start := text.find("“")
            var end := text.find("”",start+1)
            if start>=0 and end-start>=3 and end-start<=20:
                pos = start+1
                highlight = text.substr(pos,end-pos)
    if pos < 0:
        _message.add_text(text)
    else:
        _message.add_text(text.left(pos))
        _message.push_color(GOLD)
        _message.push_underline()
        _message.add_text(highlight)
        _message.pop()
        _message.pop()
        _message.add_text(text.substr(pos+highlight.length()))
    _message.scroll_to_line(0)

func _stop_voice() -> void:
    _utterance += 1
    _auto_line = false
    if OS.has_feature("web"): JavaScriptBridge.eval("window.riverVoice?.stop()",true)

func _toggle_audio() -> void:
    if not OS.has_feature("web"): return
    match _audio_state:
        "speaking": JavaScriptBridge.eval("window.riverVoice?.pause()",true)
        "paused": JavaScriptBridge.eval("window.riverVoice?.resume()",true)
        _: JavaScriptBridge.eval("window.riverVoice?.say("+JSON.stringify(_current_line)+")",true)

func _toggle_auto() -> void:
    _auto = not _auto
    _automatic.text = "自动  开" if _auto else "自动  关"

func _process(delta: float) -> void:
    if not visible or not OS.has_feature("web"): return
    _voice_poll += delta
    if _voice_poll < 0.12: return
    _voice_poll = 0.0
    if _web_text:
        _layout_input()
        var action: Variant = JavaScriptBridge.eval("window.riverInput.take()",true)
        if action=="Escape":
            _leave()
            return
        if action=="Enter":
            _submit_input()
            return
    var status := str(JavaScriptBridge.eval("window.riverVoice?.state || 'idle'",true))
    if status == _audio_state: return
    _audio_state = status
    _listen.text = "暂停" if status=="speaking" else ("继续听" if status=="paused" else "重听")
    if status=="ended" and _auto_line and _auto:
        var token := _utterance
        await get_tree().create_timer(0.52).timeout
        if visible and token==_utterance and _audio_state=="ended" and _auto and _auto_line and _default_action.is_valid():
            _default_action.call()

func _leave() -> void:
    closed.emit()

func _frame_conversation() -> void:
    var camera := get_viewport().get_camera_3d()
    if camera==null or not camera.has_method("face") or not _walking_view.is_empty(): return
    var player: Variant = camera.get("target")
    if not player is Node3D: return
    var npc := WorldAdapter.get_npc(_npc_id)
    if not npc.has("position"): return
    var bearing: Vector3 = player.global_position - WorldAdapter.vec3(npc.position)
    if bearing.length()>5.0: return
    _walking_view = {"heading":camera.get("heading"),"pitch":camera.get("pitch"),"distance":camera.get("distance")}
    # Leave room for the mentor and their marker at the edge of a phone.
    var width_factor := smoothstep(.46,.82,get_viewport_rect().size.aspect())
    camera.set("distance",lerpf(7.6,5.0,width_factor))
    camera.set("pitch",15.0)
    # Keep the mentor on the same side of the student as we move closer.
    var direct := rad_to_deg(atan2(bearing.x,bearing.z))
    var side := 1.0 if wrapf(_walking_view.heading-direct,-180.,180.) > 0.0 else -1.0
    camera.set("heading",direct+side*lerpf(26.0,35.0,width_factor))

func _restore_view() -> void:
    var camera := get_viewport().get_camera_3d()
    if camera!=null and camera.has_method("face"):
        for prop in _walking_view: camera.set(prop,_walking_view[prop])
    _walking_view.clear()

func close_panel() -> void:
    if not visible: return
    _reading.clear_visual()
    _illustrated = false
    _restore_view()
    _close_input()
    _call_id += 1
    _stop_voice()
    _page_signature = ""
    _input_box.release_focus()
    visible = false
    _mode = ""

func _unhandled_input(event: InputEvent) -> void:
    if not visible or not (event is InputEventKey) or not event.pressed or event.echo: return
    var key: Key = event.keycode
    if key==KEY_ESCAPE:
        _leave()
    elif _input_box.visible:
        if key in [KEY_ENTER,KEY_KP_ENTER]: _submit_input()
        else: return
    elif key in [KEY_ENTER,KEY_KP_ENTER] and _default_action.is_valid():
        _default_action.call()
    elif key>=KEY_1 and key<=KEY_4 and key-KEY_1 < _choices.size():
        _choices[key-KEY_1].call()
    elif key==KEY_H and _mode=="knowledge_check" and not _runtime.check_passed:
        hint_requested.emit()
    elif key==KEY_Q and _lesson != null and not _mode.begins_with("gate"):
        _ask()
    else: return
    get_viewport().set_input_as_handled()


func open_for(lesson: LessonSpec, runtime: LessonRuntime) -> void:
    _lesson = lesson
    _runtime = runtime
    _encounter = lesson.data.get("encounter",{})
    _npc_id = lesson.npc_id
    _frame_conversation()
    _world_task = not _encounter.is_empty()
    _recent_turn = ""
    _nameplate.text = str(WorldAdapter.get_npc(_npc_id).get("name",lesson.title))
    _page_signature = ""
    _response = ""
    _call_id += 1
    visible = true
    show_step(runtime.step_index,runtime.current_step())

func _observation(id: String) -> String:
    var ui := get_tree().get_first_node_in_group("shell_ui")
    if id.is_empty() or ui==null: return ""
    return str(ui.call("observation_status",id))

func _side_trip() -> void:
    var trip: Dictionary = _encounter.get("sideTrip",{})
    if _observation(str(trip.get("facilityId","")))!="open":
        _restore_turn()
        return
    _panel("outing","顺路看看 · "+str(trip.place))
    _reply("我自己走过去",_head_out.bind(str(trip.facilityId),false),true)
    _reply("带我过去",_head_out.bind(str(trip.facilityId),true))
    _reply("先听你的线索",_restore_turn)
    _say("去%s，靠近后按 E。%s 看完可以按 T 回来找我，也可以接着逛。" % [str(trip.place),str(trip.question)],str(trip.place))

func _head_out(id: String, fast: bool) -> void:
    var ui := get_tree().get_first_node_in_group("shell_ui")
    if ui==null or _observation(id)!="open": return
    # A detour never advances the lesson, unlocks its station or awards evidence.
    _leave()
    ui.call_deferred("visit_practice" if fast else "track_facility",id)

func _show_course_visual(kind: String) -> void:
    if kind not in ["introduction", "concept"] or _runtime.page_index != 0: return
    if _runtime.step_index != _lesson.index_of_kind(kind): return
    var teaching: Variant = WorldAdapter.spec.get("extensions", {}).get("teaching")
    if not teaching is Dictionary or not teaching.get("studio") is Dictionary: return
    var studio: Dictionary = teaching.studio
    if not studio.has("visual"): return
    # A studio illustration belongs to the course opening, not every island.
    var route: Variant = studio.get("itinerary", teaching.get("lessons"))
    if route is Array and not route.is_empty() and route[0] is Dictionary:
        if route[0].get("lessonId", _lesson.lesson_id) != _lesson.lesson_id: return
    _illustrated = _reading.display(studio.visual)

func show_step(_index: int, step: Dictionary) -> void:
    if _runtime==null or not visible: return
    var signature := str([_lesson.lesson_id,_index,_runtime.page_index,_runtime.check_passed,_runtime.application_done,_runtime.completed_flag,step.get("points",[])])
    if signature == _page_signature: return
    _page_signature = signature
    _last_step = step
    var kind := _runtime.current_kind()
    var place := str(_encounter.get("start",_lesson.title))
    var station := _lesson.station_name()
    var clue := str(_encounter.get("clue",""))
    _panel(kind,place)
    _show_course_visual(kind)
    var words := _runtime.current_page_text()
    var emphasis := ""
    var focus: Array = step.get("focus",[])
    if _runtime.page_index < focus.size(): emphasis = str(focus[_runtime.page_index])
    var speak_next := false
    match kind:
        "introduction":
            var trip: Dictionary = _encounter.get("sideTrip",{})
            var status := _observation(str(trip.get("facilityId","")))
            if status=="seen":
                words = str(trip.recall)
            elif _world_task and _observation(str(_encounter.get("facilityId","")))=="seen":
                words = "你已经去过%s了！那里的发现能帮你想明白这件事吗？\n%s" % [station,words]
            _reply("听听你的线索",_advance,true)
            if _world_task: _reply("我先试试看",_try_now)
            _reply("我有个问题",_ask)
            if status=="open": _reply(str(trip.label),_side_trip)
            speak_next = false
        "knowledge_check":
            _show_question()
            return
        "application":
            words = str(step.get("guidance",""))
            if words.is_empty(): words = "去%s试试，回来告诉我你发现了什么。" % station
            emphasis = station
            _reply("我自己去找",_start_walk,true)
            _reply("带我去现场",_go_site)
            _reply("再给点提示",_ask)
        "summary":
            words = _recap(step)
            _reply("下次见" if _runtime.completed_flag else "记下发现",_complete,true)
            _reply("我来说说看",_ask)
            var next := _next_mentor()
            if not next.is_empty():
                _reply("去找"+str(next.get("teacher","另一位导师")),_handoff.bind(str(next.npcId)))
            _say(words)
            return
        _:
            if words.is_empty(): words = str(step.get("prompt",step.get("title","")))
            var has_example := _runtime.step_index+1<_lesson.steps.size() and _lesson.kind_at(_runtime.step_index+1)=="worked_example" and not _runtime.has_more_pages()
            _reply("举个例子" if has_example else "接着说",_advance,true)
            if _world_task and kind=="concept": _reply("我想试试",_try_now)
            _reply("等等，我想问",_ask)
            speak_next = true
    if emphasis.is_empty() or not words.contains(emphasis):
        for word in [station,_lesson.kp_title(),clue]:
            if not str(word).is_empty() and words.contains(str(word)):
                emphasis = str(word)
                break
    _say(words,emphasis,speak_next)

func _show_question() -> void:
    var step := _runtime.current_step()
    _panel("knowledge_check","说说你的判断")
    if _runtime.check_passed:
        var feedback := _response if not _response.is_empty() else "你已经说清楚了自己的判断。接下来去验证吧。"
        _reply("去哪里验证？",_advance,true)
        _reply("再问一句",_ask)
        _say(feedback)
        return
    var params: Dictionary = _lesson.get_activity(str(step.activityId)).get("interaction",{}).get("params",{})
    var options: Array = params.get("options",[])
    for opt in options:
        _respond("%d　%s" % [_choices.size()+1,str(opt.text)],_answer.bind(str(opt.id)))
    _reply("给我一个提示  H",func(): hint_requested.emit())
    _reply("我想追问",_ask)
    var prompt := str(step.get("prompt",params.get("prompt","你怎么想？")))
    _say(prompt if _response.is_empty() else _response+"\n"+prompt)

func _answer(id: String) -> void:
    if _runtime.check_passed: return
    check_submitted.emit(id)

func show_check_result(result: Dictionary) -> void:
    var ok := bool(result.get("ok",false))
    var reply := str(result.get("feedback",""))
    var why := str(result.get("diagnosis",""))
    if not ok and not why.is_empty() and why!=reply: reply += " "+why
    if not ok and _runtime.check_attempts>=2:
        var tip := str(_encounter.get("clue",result.get("remedy","")))
        if not tip.is_empty() and not reply.contains(tip): reply += " "+tip
    _response = reply.strip_edges()
    _show_question()

func show_hint(hint: Dictionary) -> void:
    _response = str(hint.get("text",""))
    _show_question()

func _advance() -> void:
    _response = ""
    advance_requested.emit()

func _try_now() -> void:
    _response = ""
    var director := get_tree().get_first_node_in_group(TeachingDirector.GROUP)
    if director!=null: director.try_challenge()

func _start_walk() -> void:
    application_requested.emit()

func _go_site() -> void:
    var target := str(_lesson.station.get("facilityId",""))
    if target.is_empty():
        for f in WorldAdapter.spec.extensions.shell.facilities:
            if f.interaction.interactableId==_lesson.station_interactable_id(): target=str(f.facilityId)
    _start_walk()
    var ui := get_tree().get_first_node_in_group("shell_ui")
    if ui!=null and not target.is_empty(): ui.call_deferred("visit_practice",target)

func _complete() -> void:
    if _runtime.completed_flag: _leave()
    else: finish_requested.emit()

func _next_mentor() -> Dictionary:
    var studio: Dictionary = WorldAdapter.spec.extensions.get("teaching",{}).get("studio",{})
    for stop in studio.get("itinerary",[]):
        if stop.lessonId==_lesson.lesson_id or not stop.has("npcId"): continue
        if not GameState.get_lesson_progress(str(stop.lessonId)).get("completed",false): return stop
    return {}

func _handoff(id: String) -> void:
    _complete()
    if visible: return
    _visit(id)

func _visit(id: String) -> void:
    var ui := get_tree().get_first_node_in_group("shell_ui")
    if ui!=null: ui.call_deferred("visit_mentor",id)

func _recap(step: Dictionary) -> String:
    var points: Array = step.get("points",[])
    var has_review := not str(_encounter.get("review","")).is_empty()
    var body := "你从%s带回的记录，我看到了。" % _lesson.station_name() if _runtime.application_done else "我们把刚才的发现串起来。"
    var practice := _lesson.get_activity(_lesson.application_activity_id())
    var ev := str(practice.get("evidence",{}).get("evidenceId",""))
    var detail: Dictionary = GameState.evidence.get(ev,{}).get("detail",{})
    var observations: Dictionary = detail.get("exploration",{})
    var records: Array = observations.get("records",[])
    if records.size() >= 2:
        var changed := records.find_custom(func(r): return r.prediction != r.result)
        var sample: Dictionary = records[changed if changed >= 0 else 0]
        body += "\n「%s」里你试了 %d 组条件。" % [observations.title,records.size()]
        if changed>=0:
            body += "在「%s」你先选了「%s」，核对后得到「%s」。%s" % [sample.label,sample.prediction,sample.result,sample.why]
        else:
            body += "你对「%s」的判断符合结果。%s" % [sample.label,sample.why]
    var reading := str(detail.get("readingSummary",""))
    var corrected: Array = detail.get("correctedTurns", [])
    var turns: Array = practice.get("interaction", {}).get("params", {}).get("turns", [])
    if not corrected.is_empty() and not turns.is_empty():
        var first := int(corrected.front())
        if first >= 0 and first < turns.size():
            body += "\n还记得第 %d 轮你修正的判断吗？%s" % [first + 1, str(turns[first].get("why", ""))]
            if reading == str(turns[first].get("why", "")):
                reading = ""
    if not reading.is_empty() and not points.has(reading): body += "\n"+reading
    if detail.has("prediction") and detail.has("conclusion"):
        if detail.prediction != detail.conclusion:
            body += "\n你根据读数改变了预测。"
            if not has_review: body += "哪一组数据让你改了主意？"
        else:
            body += "\n读数支持了你的猜想。"
            if not has_review: body += "换一个条件，这条规律还成立吗？"
    if _runtime.check_attempts>1: body += "你重新想了%d次，最后修正了判断。" % (_runtime.check_attempts-1)
    for p in points:
        body += "\n"+str(p)
    var next := _next_mentor()
    if not has_review and not next.is_empty(): body += "\n还有个疑问，可以去问%s。%s" % [str(next.teacher),str(next.get("question",""))]
    return body

func _restore_turn() -> void:
    _call_id += 1
    _page_signature = ""
    show_step(_runtime.step_index,_last_step)

func _ask() -> void:
    if _mode not in ["question","reply","thinking"]:
        _recent_turn = _current_line.left(320)
    var review := _runtime.current_kind()=="summary"
    _panel("question","学习回顾" if review else "课堂提问")
    _input_box.visible = true
    _input_box.text = ""
    _input_box.max_length = 300
    _input_box.placeholder_text = "说说你的发现…" if review else "想问什么？"
    _reply("告诉你我的想法" if review else "提问",_submit_input,true)
    if not review: _reply("换个例子",_preset.bind("我还是不太明白，能用生活里的例子再讲讲吗？"))
    _reply("给我一条线索",_fallback_tip)
    _reply("继续刚才的话题",_restore_turn)
    _fit()
    _say("用你的话说一说，我来帮你看看。" if review else "哪里还没想通？我们可以换个角度。")
    _begin_input()

func _begin_input() -> void:
    if OS.has_feature("web"):
        var js := "window.riverInput?.open(%s,%d)" % [JSON.stringify(_input_box.placeholder_text),_input_box.max_length]
        _web_text = str(JavaScriptBridge.eval(js+" ? 'ready' : 'missing'",true))=="ready"
        if _web_text:
            _layout_input()
            call_deferred("_layout_input")
            return
    _input_box.grab_focus()

func _layout_input() -> void:
    if not _web_text: return
    var r := _input_box.get_global_rect()
    var vp := get_viewport().get_visible_rect().size
    JavaScriptBridge.eval("window.riverInput.layout(%f,%f,%f,%f)" % [r.position.x/vp.x,r.position.y/vp.y,r.size.x/vp.x,r.size.y/vp.y],true)

func _close_input() -> void:
    if _web_text: JavaScriptBridge.eval("window.riverInput.close()",true)
    _web_text = false

func _preset(value: String) -> void:
    if _web_text:
        JavaScriptBridge.eval("window.riverInput.set("+JSON.stringify(value)+")",true)
    else:
        _input_box.text = value
        _input_box.grab_focus()
        _input_box.caret_column = value.length()

func _fallback_tip(reason := "") -> void:
    var clue := str(_encounter.get("clue",""))
    var studio: Dictionary = WorldAdapter.spec.extensions.get("teaching",{}).get("studio",{})
    if clue.is_empty(): clue = str(studio.get("remedy",_lesson.subtitle))
    if clue.is_empty(): clue = _lesson.kp_title()
    _panel("reply","线索")
    _reply("继续刚才的话题",_restore_turn,true)
    _reply("再问一句",_ask)
    _say(reason+clue)

func _submit_input() -> void:
    if _mode not in ["question","gate_input"]: return
    var text := _input_box.text.strip_edges()
    if _web_text: text = str(JavaScriptBridge.eval("window.riverInput.read()",true)).strip_edges()
    if text.is_empty():
        _say("把想法写在这里，也可以选一个问题试试。")
        return
    if _mode=="gate_input":
        if text.length()<2:
            _say("多告诉我一点，至少写两个字。")
            return
        _start_job(text)
        return
    var studio: Dictionary = WorldAdapter.spec.extensions.get("teaching",{}).get("studio",{})
    var starter := WorldAdapter.get_world_id()=="world.shell.hewang" and bool(_encounter.get("allowTutor",false))
    if not starter and not studio.get("allowTutor",false):
        _fallback_tip("这次只能查看已经准备好的线索。")
        return
    _panel("thinking","正在想你的问题")
    _reply("先回到刚才的话题",_restore_turn)
    _say("让我想想。")
    _call_id += 1
    var ticket := _call_id
    var reply := await _api("/api/worlds/"+WorldAdapter.get_world_id().uri_encode()+"/tutor",{
        "mode":"explain" if _runtime.current_kind()=="summary" else "ask","lessonId":_lesson.lesson_id,
        "step":_runtime.current_kind(),"question":text,"mistakes":_response.left(200),"observation":_recent_turn})
    if not visible or ticket!=_call_id: return
    if not reply.has("reply"):
        _fallback_tip("现在无法连线。先看看这条线索。")
        return
    _panel("reply","回答你的问题")
    _reply("继续刚才的话题",_restore_turn,true)
    _reply("再问一句",_ask)
    _recent_turn = ("你问："+text.left(110)+"\n我说："+str(reply.reply).left(180)+"\n"+_recent_turn).left(420)
    _say(str(reply.reply))


func open_directions(npc_id: String) -> void:
    _call_id += 1
    _lesson = null
    _runtime = null
    _npc_id = npc_id
    _frame_conversation()
    _nameplate.text = str(WorldAdapter.get_npc(npc_id).get("name","岛上的伙伴"))
    visible = true
    _panel("directions","问路")
    var studio: Dictionary = WorldAdapter.spec.extensions.get("teaching",{}).get("studio",{})
    var candidates: Array = []
    var local_island := str(WorldAdapter.get_npc(npc_id).get("sceneId",""))
    var director := get_tree().get_first_node_in_group(TeachingDirector.GROUP)
    for stop in studio.get("itinerary",[]):
        if not stop.has("npcId") or GameState.get_lesson_progress(str(stop.lessonId)).get("completed",false): continue
        var nearby := str(WorldAdapter.get_npc(str(stop.npcId)).get("sceneId",""))==local_island
        if nearby: candidates.push_front(stop)
        else: candidates.append(stop)
    var line := "去世界之门找阿禾吧，他会帮你寻找对这个问题感兴趣的人。"
    if director!=null and director.is_teaching() and not director.runtime().completed_flag:
        var current: LessonSpec = director.active_lesson()
        var who := str(WorldAdapter.get_npc(current.npc_id).get("name","导师"))
        if director.runtime().application_done:
            line = "你有新发现了？回去找%s聊聊吧。" % who
            _reply("去找"+who,_depart.bind(current.npc_id),true)
        elif director.runtime().current_kind()=="application":
            line = "%s提过的地方是%s。到那里按 E 就能试一试。" % [who,current.station_name()]
            _reply("去现场",_depart_station.bind(str(current.station.get("facilityId",""))),true)
        else:
            line = "%s还在等你，可以接着聊上次的问题。" % who
            _reply("去找"+who,_depart.bind(current.npc_id),true)
        candidates = candidates.filter(func(stop): return str(stop.npcId)!=current.npc_id)
    if not candidates.is_empty():
        var lead: Dictionary = candidates.front()
        var alt := _default_action.is_valid()
        line = (line+"\n也可以去" if alt else "去")+"%s找%s。%s" % [str(lead.start),str(lead.teacher),str(lead.get("question",""))]
        _reply("去找"+str(lead.teacher),_depart.bind(str(lead.npcId)),not alt)
    _reply("找阿禾",_depart.bind(GATE),not _default_action.is_valid())
    _reply("我自己逛逛",_leave)
    _say(line)

func _depart_station(id: String) -> void:
    _leave()
    var ui := get_tree().get_first_node_in_group("shell_ui")
    if ui!=null and not id.is_empty(): ui.call_deferred("visit_practice",id)

# A job belongs to the guide. It can finish while the player explores.
func open_gate() -> void:
    _call_id += 1
    _lesson = null
    _runtime = null
    _npc_id = GATE
    _frame_conversation()
    _nameplate.text = str(WorldAdapter.get_npc(GATE).get("name","阿禾"))
    visible = true
    if OS.has_feature("web") and not _polling and _destination.is_empty():
        var pending: Variant = JavaScriptBridge.eval("window.riverTravel?.pending() || ''",true)
        if pending is String and not pending.is_empty():
            _job = pending
            _polling = true
            _job_note = "我还记得你问的事。让我看看伙伴们准备得怎么样了。"
            _poll_job()
    _gate_turn()

func _gate_turn() -> void:
    _panel("gate","世界之门")
    if not _destination.is_empty():
        _reply("出发，去见导师",_enter_world,true)
        _reply("看看其他邀请",_browse)
        _reply("我先逛一会儿",_leave)
        _say(_job_note)
        return
    if _polling:
        _reply("我先去探索",_leave,true)
        _reply("看看已有邀请",_browse)
        _say(_job_note)
        return
    var studio: Dictionary = WorldAdapter.spec.extensions.get("teaching",{}).get("studio",{})
    for stop in studio.get("itinerary",[]):
        if not stop.has("npcId") or GameState.get_lesson_progress(str(stop.lessonId)).get("completed",false): continue
        _reply("去找"+str(stop.teacher),_depart.bind(str(stop.npcId)),true)
        _reply("我想学别的",_new_topic)
        _reply("已有探索",_browse)
        _reply("我自己走走",_leave)
        _say(_job_note if not _job_note.is_empty() else "%s在%s。%s" % [str(stop.teacher),str(stop.start),str(stop.get("question","去聊一聊吧。"))])
        return
    _reply("我想学……",_new_topic,true)
    _reply("已有探索",_browse)
    _reply("附近有什么？",_local_story)
    _reply("随便逛逛",_leave)
    _say(_job_note if not _job_note.is_empty() else "欢迎来到河湾！你可以沿着桥自由探索，也可以告诉我一个你一直想弄明白的问题。我来帮你找对这件事感兴趣的人。")

func _browse() -> void:
    _panel("gate_list","岛上伙伴的邀请")
    _reply("返回",_gate_turn)
    _say("我找找大家留下的邀请。")
    _call_id += 1
    var ticket := _call_id
    var response := await _api("/api/ai-course/invitations")
    if not visible or ticket!=_call_id or _mode!="gate_list": return
    _invitations.clear()
    for row in response.get("invitations",[]):
        if not row is Dictionary or not row.has("worldId") or row.worldId==WorldAdapter.get_world_id(): continue
        if not str(row.worldId).begins_with("world."): continue
        var label := ""
        if OS.has_feature("web"):
            label = str(JavaScriptBridge.eval("window.riverTravel?.visit("+JSON.stringify(row)+") || ''",true))
        row["visit"] = label
        _invitations.append(row)
    if WorldAdapter.get_world_id()!="world.shell.hewang":
        _invitations.append({"worldId":"world.shell.hewang","title":"回到自由探索的河湾学苑","teacher":"阿禾","visit":"回到出发地"})
    if _invitations.is_empty():
        _say("我暂时收不到伙伴们的邀请，过一会儿再来吧。" if response.is_empty() else "还没有人留下邀请。想研究什么？我可以帮你去问问。")
        if not _polling and _destination.is_empty(): _reply("我想学……",_new_topic,true)
        return
    _invitation_page(0)

func _invitation_page(page: int) -> void:
    _panel("gate_list","岛上伙伴的邀请")
    for i in range(page*4,mini(_invitations.size(),page*4+4)):
        var item: Dictionary = _invitations[i]
        var label := str(item.visit) if not str(item.visit).is_empty() else "初见"
        var title := str(item.title)
        if title.length()>32: title = title.left(31)+"…"
        _respond("%d　%s · %s\n%s" % [i%4+1,str(item.teacher),label,title],_choose_visit.bind(i,page))
    if page>0: _reply("上一页",_invitation_page.bind(page-1))
    if _invitations.size()>(page+1)*4: _reply("下一页",_invitation_page.bind(page+1))
    _reply("返回",_gate_turn)
    _say("想接着上次的发现往下找，还是听个新问题？选一封邀请看看。")

func _choose_visit(index: int, page: int) -> void:
    var item: Dictionary = _invitations[index]
    var id := str(item.worldId)
    var returning := not str(item.visit).is_empty()
    _panel("gate_visit",str(item.teacher)+"的邀请")
    var home := id=="world.shell.hewang"
    if returning: _reply("返回学苑" if home else "接着上次探索",_travel.bind(id,false),true)
    if not home: _reply("出发去见导师",_travel.bind(id,true),not returning)
    _reply("看看别的",_invitation_page.bind(page))
    if home:
        _say("我会把这趟发现留好。回去后，随时可以来找我继续。")
    else:
        _say("%s在%s等你。%s\n%s" % [item.teacher,item.start,item.question,"这条线索已有存档，你可以从上次的位置继续。" if returning else "这趟探索会单独存档。"],str(item.teacher))

func _local_story() -> void:
    _panel("gate_story","附近的发现")
    _reply("我想学……",_new_topic,true)
    _reply("回到刚才的话题",_gate_turn)
    _reply("去看看",_leave)
    _say("广场的喷泉边藏着一道方向题。再往前走，露天剧场正在为新生排座位。靠近设施按 E，看看你能帮上什么忙。")

func _depart(id: String) -> void:
    _leave()
    _visit(id)

func _new_topic() -> void:
    _panel("gate_input","请阿禾帮忙寻找导师")
    _input_box.text = ""
    _input_box.placeholder_text = "例如，云为什么会变成雨？"
    _input_box.max_length = 120
    _input_box.visible = true
    _reply("帮我找导师",_submit_input,true)
    _reply("雨从哪里来",_preset.bind("云为什么会变成雨？"))
    _reply("史料可信吗",_preset.bind("怎样判断两份史料能不能互相证明？"))
    _reply("我再想想",_gate_turn)
    _fit()
    _say("写下你想研究的问题。岛上的伙伴会一起准备线索和实践任务。这趟探索会单独存档。")
    _begin_input()

func _api(path: String, payload := {}) -> Dictionary:
    var origin := "http://127.0.0.1:18946"
    if OS.has_feature("web"):
        origin = str(JavaScriptBridge.eval("window.learningWorldApiOrigin || location.origin",true))
    var http := HTTPRequest.new()
    http.timeout = 26.0
    add_child(http)
    var err := http.request(origin+path,["Content-Type: application/json"],HTTPClient.METHOD_GET if payload.is_empty() else HTTPClient.METHOD_POST,"" if payload.is_empty() else JSON.stringify(payload))
    if err!=OK:
        http.queue_free()
        return {}
    var args: Array = await http.request_completed
    http.queue_free()
    if int(args[1])<200 or int(args[1])>=300: return {}
    var bytes: PackedByteArray = args[3]
    var parsed: Variant = JSON.parse_string(bytes.get_string_from_utf8())
    return parsed if parsed is Dictionary else {}

func _start_job(text: String) -> void:
    if _polling: return
    _polling = true
    _job_note = "我正请岛上的伙伴为你安排探索任务。你可以先去逛逛，回来再问我。"
    _gate_turn()
    var job := await _api("/api/ai-course/generate",{"courseName":text,"worldShell":"shell.hewang","mode":"ai","duration":20})
    _job = str(job.get("jobId",""))
    if OS.has_feature("web") and not _job.is_empty():
        JavaScriptBridge.eval("window.riverTravel?.pending("+JSON.stringify(_job)+")",true)
    _poll_job()

func _poll_job() -> void:
    var lost := 0
    var failure_note := ""
    while not _job.is_empty():
        await get_tree().create_timer(1.5).timeout
        var status := await _api("/api/ai-course/jobs/"+_job.uri_encode())
        if status.is_empty():
            lost += 1
            if lost>=4: break
            continue
        lost = 0
        if status.get("status")=="failed":
            var failure: Dictionary = status.get("error", {})
            failure_note = str(failure.get("message", "生成中断，请检查本机模型服务后重试。"))
            break
        if status.get("status")=="done":
            var dest := str(status.get("worldId",""))
            if dest.begins_with("world.") and status.get("result") is Dictionary and status.result.get("published",false):
                _destination = dest
                var stops: Array = status.result.get("mapDesign",{}).get("itinerary",[])
                _job_note = "你的探索任务准备好了。按 T 可以随时找到导师。"
                if not stops.is_empty():
                    _job_note = "我联系到了%s。去%s找这位导师吧。到达后，按 E 开口交谈。" % [str(stops[0].teacher),str(stops[0].start)]
            break
        if visible and _mode=="gate":
            var names := PackedStringArray()
            for agent in status.get("agents",[]):
                if agent.get("status")=="running": names.append(str(agent.get("label","")))
            _badge.text = "正在准备线索" if names.is_empty() else "、".join(names)+"正在准备"
    _polling = false
    if OS.has_feature("web"): JavaScriptBridge.eval("window.riverTravel?.pending('')",true)
    if _destination.is_empty():
        _job_note = failure_note if not failure_note.is_empty() else "暂时没收到备课结果，请检查本机服务。你也可以先看已有探索。"
    if visible and _mode=="gate": _gate_turn()
    else: GameState.toast_requested.emit("阿禾有回信了，按 T 找到他。")

func _enter_world() -> void:
    _travel(_destination,true)

func _travel(id: String, meet: bool) -> void:
    if not id.begins_with("world.") or id==WorldAdapter.get_world_id(): return
    SaveClient.request_save()
    _stop_voice()
    if OS.has_feature("web"):
        JavaScriptBridge.eval("window.riverTravel.go("+JSON.stringify(id)+","+JSON.stringify(meet)+")",true)
    else:
        OS.shell_open("http://127.0.0.1:18946/play/index.html?world="+id.uri_encode()+("&meet=1" if meet else ""))
