extends TeachingDialogueView
## The same in-world conversation handles an encounter, a follow-up question
## and a return visit. Only TeachingDirector may advance or award evidence.
const GOLD := Color("#ffda87")
const PAPER := Color("#fffdf5")
const SHADOW := Color("#0c1620cd")
const GATE := "npc.anchor.central.guide"
var _nameplate: Label
var _badge: Label
var _message: RichTextLabel
var _reading := preload("res://scripts/teaching/CourseVisual.gd").new()
var _illustrated := false
var _actions: VBoxContainer
var _replies := ScrollContainer.new()
var _stage := Control.new()
var _focus := ShaderMaterial.new()
var _inspect: Button
var _back: Button
var _advance_arrow: Button
var _exit: Button
var _selected_reply := -1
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
var _speaker: NPCInteractable

func _ready() -> void:
    name = "WorldConversation"
    visible = false
    set_anchors_and_offsets_preset(PRESET_FULL_RECT)
    add_theme_stylebox_override("panel",StyleBoxEmpty.new())
    add_child(_stage)
    var world := ColorRect.new()
    _focus.shader = preload("res://shaders/conversation_focus.gdshader")
    world.material = _focus
    world.mouse_filter = MOUSE_FILTER_IGNORE
    _stage.add_child(world)
    world.set_anchors_and_offsets_preset(PRESET_FULL_RECT)
    _badge = _label(18,GOLD)
    _badge.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
    _stage.add_child(_badge)
    _title_strip = HBoxContainer.new()
    _title_strip.alignment = BoxContainer.ALIGNMENT_END
    _title_strip.add_theme_constant_override("separation",16)
    _stage.add_child(_title_strip)
    _listen = _button("重听",_toggle_audio,_title_strip)
    _automatic = _button("自动  开",_toggle_auto,_title_strip)
    _listen.visible = OS.has_feature("web")
    _automatic.visible = _listen.visible
    _stage.add_child(_reading)
    _reading.attach(_title_strip)
    _back = _button("收起图解  Esc",_toggle_visual,_title_strip)
    _exit = _button("离开  Esc",_leave,_title_strip)
    _nameplate = _label(28,GOLD)
    _nameplate.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
    _nameplate.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
    _nameplate.draw.connect(_draw_name)
    _stage.add_child(_nameplate)
    _message = RichTextLabel.new()
    _message.selection_enabled = true
    _message.add_theme_color_override("default_color",PAPER)
    _message.add_theme_color_override("font_shadow_color",SHADOW)
    _message.add_theme_color_override("font_outline_color",Color("#07132699"))
    _message.add_theme_constant_override("outline_size",3)
    _message.add_theme_constant_override("shadow_offset_y",2)
    _message.add_theme_constant_override("line_separation",7)
    _message.add_theme_stylebox_override("normal",StyleBoxEmpty.new())
    _stage.add_child(_message)
    _reading.annotation_opened.connect(func(label: String):
        _paint_line(_current_line, label if not label.is_empty() else _emphasis)
    )
    _stage.add_child(_replies)
    _replies.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
    _replies.follow_focus = true
    var replies := VBoxContainer.new()
    replies.size_flags_vertical = SIZE_EXPAND_FILL
    replies.alignment = BoxContainer.ALIGNMENT_CENTER
    replies.size_flags_horizontal = SIZE_EXPAND_FILL
    replies.add_theme_constant_override("separation",12)
    _replies.add_child(replies)
    _picks = GridContainer.new()
    _picks.columns = 1
    _picks.add_theme_constant_override("v_separation",5)
    replies.add_child(_picks)
    _actions = VBoxContainer.new()
    _actions.add_theme_constant_override("separation",6)
    replies.add_child(_actions)
    _inspect = _button("查看图解",_toggle_visual,_stage)
    _inspect.draw.connect(_draw_picture_icon)
    _advance_arrow = _button("",_continue_line,_stage)
    _advance_arrow.draw.connect(_draw_arrow)
    _input_box = LineEdit.new()
    _input_box.add_theme_color_override("font_color",PAPER)
    _input_box.add_theme_color_override("caret_color",GOLD)
    _input_box.add_theme_color_override("font_placeholder_color",Color("#d3d7da"))
    var writing := StyleBoxFlat.new()
    writing.bg_color = Color("#07142508")
    writing.border_color = GOLD
    writing.border_width_bottom = 2
    writing.content_margin_left = 12
    _input_box.add_theme_stylebox_override("normal",writing)
    _input_box.add_theme_stylebox_override("focus",StyleBoxEmpty.new())
    _input_box.text_submitted.connect(func(_value: String): _submit_input())
    _stage.add_child(_input_box)
    get_viewport().size_changed.connect(_resize_view)
    _fit()

func _draw_name() -> void:
    var font := _nameplate.get_theme_font("font")
    var px := _nameplate.get_theme_font_size("font_size")
    var width := font.get_string_size(_nameplate.text,HORIZONTAL_ALIGNMENT_CENTER,-1,px).x
    if width > _nameplate.size.x - 120: return
    for side in [-1,1]:
        var at := _nameplate.size * .5 + Vector2(side * (width * .5 + 20),0)
        var wing: Vector2 = Vector2.RIGHT * side * minf(px * 5,(_nameplate.size.x - width) * .42)
        _nameplate.draw_primitive(PackedVector2Array([at,at+wing]),PackedColorArray([GOLD,Color(GOLD,0)]),PackedVector2Array())
        _nameplate.draw_colored_polygon(PackedVector2Array([at+Vector2.UP*4,at+Vector2.RIGHT*4,at+Vector2.DOWN*4,at+Vector2.LEFT*4]),GOLD)

func _draw_picture_icon() -> void:
    var scale_factor := _inspect.get_theme_font_size("font_size") / 19.
    var at := Vector2(22 * scale_factor,_inspect.size.y * .5)
    _inspect.draw_set_transform(at,0,Vector2.ONE * scale_factor)
    var ink := GOLD if _inspect.is_hovered() else PAPER
    _inspect.draw_polyline(PackedVector2Array([Vector2(-14,7),Vector2(-7,-4),Vector2(-1,2),Vector2(6,-9),Vector2(14,7),Vector2(-14,7)]),ink,2,true)
    _inspect.draw_circle(Vector2(-4,-9),2.5,ink,true,-1,true)

func _draw_arrow() -> void:
    var p := _advance_arrow.size * .5
    var tint := PAPER if _advance_arrow.is_hovered() else GOLD
    _advance_arrow.draw_set_transform(p,0,Vector2.ONE * _advance_arrow.size.y/54.)
    _advance_arrow.draw_colored_polygon(PackedVector2Array([Vector2(-11,-4),Vector2(11,-4),Vector2(0,5)]),tint)

func _continue_line() -> void:
    if _default_action.is_valid() and not _reading.visible: _default_action.call()

func _toggle_visual() -> void:
    if not _illustrated: return
    # A voice completion already queued before the learner opened the image
    # must not take them to another page, even after they come back.
    _auto_line = false
    _reading.visible = not _reading.visible
    _fit()

func _label(px: int, tint: Color) -> Label:
    var line := Label.new()
    line.add_theme_font_size_override("font_size",px)
    line.add_theme_color_override("font_color",tint)
    line.add_theme_color_override("font_shadow_color",SHADOW)
    line.add_theme_constant_override("shadow_offset_y",2)
    line.add_theme_color_override("font_outline_color",Color("#05121e88"))
    line.add_theme_constant_override("outline_size",3)
    line.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
    line.mouse_filter = MOUSE_FILTER_IGNORE
    return line

func _button(caption: String, callback: Callable, host: Control, primary := false) -> Button:
    var b := Button.new()
    b.text = caption
    b.focus_mode = FOCUS_NONE
    b.mouse_default_cursor_shape = CURSOR_POINTING_HAND
    var option := host == _actions or host == _picks
    var style := StyleBoxEmpty.new()
    style.content_margin_left = 46 if option or host == _stage else 10
    style.content_margin_right = 12
    style.content_margin_top = 6
    style.content_margin_bottom = 6
    for state in ["normal","hover","pressed","hover_pressed","disabled"]:
        b.add_theme_stylebox_override(state,style)
    b.add_theme_color_override("font_color",GOLD if primary else PAPER)
    b.add_theme_color_override("font_hover_color",GOLD)
    b.add_theme_color_override("font_pressed_color",GOLD)
    b.add_theme_color_override("font_outline_color",SHADOW)
    b.add_theme_constant_override("outline_size",4)
    if option:
        b.alignment = HORIZONTAL_ALIGNMENT_LEFT
        b.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
        b.draw.connect(_draw_reply.bind(b,primary))
        b.set_meta("primary",primary)
        b.mouse_entered.connect(_select_reply.bind(-1))
    b.pressed.connect(callback)
    host.add_child(b)
    return b

func _draw_reply(b: Button, primary: bool) -> void:
    var active: bool = (b.is_hovered() and _selected_reply < 0) or b.is_pressed() or b.get_meta("chosen",false) == true
    var scale_factor := b.get_theme_font_size("font_size") / 22.
    var at := Vector2(20 * scale_factor,b.size.y * .5)
    var pointed := active or (primary and _selected_reply < 0)
    var ink := GOLD if pointed else PAPER
    if active:
        var tint := Color(GOLD,.16)
        var length := b.size.x * .85
        b.draw_polygon(PackedVector2Array([Vector2(0,at.y),Vector2(at.x,3),Vector2(length,3),Vector2(length,b.size.y-3),Vector2(at.x,b.size.y-3)]),
            PackedColorArray([Color(tint,0),tint,Color(tint,0),Color(tint,0),tint]))
    # A speech tail for a reply, a gilt pointer for the default response.
    b.draw_set_transform(at,0,Vector2.ONE * scale_factor)
    if pointed:
        b.draw_colored_polygon(PackedVector2Array([Vector2(-7,-8),Vector2(7,0),Vector2(-7,8),Vector2(-4,0)]),ink)
    else:
        b.draw_arc(Vector2.ZERO,8.5,2.12,TAU+1.39,30,ink,2,true)
        b.draw_polyline(PackedVector2Array([Vector2(-4,7),Vector2(-6,11),Vector2(2,8)]),ink,2,true)

func _select_reply(index: int) -> void:
    var buttons := _picks.get_children() + _actions.get_children()
    if buttons.is_empty(): return
    _selected_reply = index
    if index >= 0: _auto_line = false
    for i in buttons.size():
        var b := buttons[i] as Button
        b.set_meta("chosen",i == index)
        b.add_theme_color_override("font_color",GOLD if i == index or (index < 0 and b.get_meta("primary")) else PAPER)
        b.queue_redraw()
        if i == index: _replies.ensure_control_visible(b)

func _subtitle_width(available: float, px: int) -> float:
    # Balance short dialogue without inserting line breaks into speech,
    # selected text or a lesson's own paragraph breaks.
    if _current_line.is_empty() or _current_line.contains("\n"): return available
    var font := _message.get_theme_font("normal_font")
    var natural := font.get_string_size(_current_line,HORIZONTAL_ALIGNMENT_LEFT,-1,px).x
    var lines := ceili(natural / available)
    if lines < 2 or lines > 4: return available
    var balanced := ceilf(natural / lines + px)
    if balanced >= available: return available
    var flags := TextServer.BREAK_MANDATORY | TextServer.BREAK_WORD_BOUND | TextServer.BREAK_ADAPTIVE
    var height := font.get_multiline_string_size(_current_line,HORIZONTAL_ALIGNMENT_LEFT,available,px,-1,flags).y
    if font.get_multiline_string_size(_current_line,HORIZONTAL_ALIGNMENT_LEFT,balanced,px,-1,flags).y > height:
        return available
    return balanced

func _fit() -> void:
    var vp := get_viewport().get_visible_rect().size
    var compact := get_window().size.y <= 600
    var portrait := vp.y > vp.x
    var px := clampi(roundi(vp.y * .022),32,56) if portrait else (29 if compact else 24)
    var small := roundi(px * .84)
    var inspecting := _reading.visible
    var margin := roundf(minf(vp.x * .04,px * 2.2))
    var row := px * (2.65 if portrait else 2.25)
    var space := vp.x - margin * 2
    _title_strip.position = Vector2(margin,margin * .4)
    _title_strip.size = Vector2(space,row)
    _exit.visible = not inspecting
    _back.visible = inspecting
    _reading.show_colour_control(inspecting)
    _inspect.visible = _illustrated and not inspecting
    _badge.visible = not inspecting
    _inspect.text = "查看图解" if portrait else "查看图解   V"
    _badge.add_theme_font_size_override("font_size",small)
    _badge.position = _title_strip.position
    _badge.size = Vector2(space * (.33 if portrait and OS.has_feature("web") else .48),row)
    _nameplate.add_theme_font_size_override("font_size",roundi(px * 1.19))
    _message.add_theme_font_size_override("normal_font_size",px)
    _message.add_theme_constant_override("line_separation",roundi(px * .32))
    _input_box.add_theme_font_size_override("font_size",px)
    for button in _title_strip.get_children() + [_inspect]:
        button.add_theme_font_size_override("font_size",small)
        button.custom_minimum_size.y = row
    _inspect.get_theme_stylebox("normal").content_margin_left = small * 2.4
    for button in _actions.get_children() + _picks.get_children():
        button.add_theme_font_size_override("font_size",roundi(px * .91))
        button.custom_minimum_size.y = row
        button.get_theme_stylebox("normal").content_margin_left = px * 1.85
    var width := minf(space,px * 42)
    var text_h := minf(vp.y * .24,px * (6.5 if _current_line.length() > 105 or portrait else 4.95))
    var bottom := vp.y - row
    var input_h := row + 12 if _input_box.visible else 0.
    var name_y := bottom - text_h - row - input_h
    _nameplate.position = Vector2((vp.x-width)*.5,name_y)
    _nameplate.size = Vector2(width,row)
    _nameplate.queue_redraw()
    var subtitle_width := _subtitle_width(width,px)
    _message.position = Vector2((vp.x-subtitle_width)*.5,name_y+row)
    _message.size = Vector2(subtitle_width,text_h)
    _input_box.position = Vector2(_nameplate.position.x,bottom - row)
    _input_box.size = Vector2(width,row)
    _advance_arrow.visible = _default_action.is_valid() and not inspecting and not _input_box.visible
    _advance_arrow.position = Vector2(vp.x*.5 - 60,bottom)
    _advance_arrow.size = Vector2(120,row)
    var top := _title_strip.position.y + row + 10
    var area := name_y - top
    _focus.set_shader_parameter("reading",inspecting)
    _focus.set_shader_parameter("subtitle_y",name_y/vp.y)
    _focus.set_shader_parameter("portrait",portrait)
    _replies.visible = not inspecting
    if inspecting:
        _reading.fit(Rect2(margin,top,space,area-12),small)
    else:
        _inspect.position = Vector2(margin,top if portrait else name_y - row - 12)
        _inspect.size = Vector2(px * (6.5 if portrait else 8),row)
        var w := minf(vp.x * .405,px * (24 if _picks.visible else 14))
        var h := area
        if portrait:
            w = space if _picks.visible else minf(space,px * 14)
            h = minf(area - row, vp.y * .32)
        _focus.set_shader_parameter("reply_x",1. - (w + margin)/vp.x)
        _replies.get_child(0).alignment = BoxContainer.ALIGNMENT_END if portrait else BoxContainer.ALIGNMENT_CENTER
        _replies.size = Vector2(w,h)
        _replies.position = Vector2(vp.x - margin - w,name_y - h)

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
    _selected_reply = -1
    _replies.scroll_vertical = 0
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
    button.custom_minimum_size = Vector2(0,52)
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
    _message.push_paragraph(HORIZONTAL_ALIGNMENT_CENTER)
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
        _message.add_text(highlight)
        _message.pop()
        _message.add_text(text.substr(pos+highlight.length()))
    _message.pop()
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
    for actor in get_tree().get_nodes_in_group("interactable"):
        if actor is NPCInteractable and actor.npc_id == _npc_id:
            _speaker = actor
            _speaker.set_conversation(true)
            break
    _walking_view = {"heading":camera.get("heading"),"pitch":camera.get("pitch"),"distance":camera.get("distance")}
    if "conversation_pan" in camera: _walking_view.conversation_pan = camera.conversation_pan
    _compose_view(camera,bearing)

func _resize_view() -> void:
    _fit()
    if _walking_view.is_empty(): return
    var camera := get_viewport().get_camera_3d()
    if camera != null and camera.get("target") is Node3D:
        _compose_view(camera,camera.target.global_position - WorldAdapter.vec3(WorldAdapter.get_npc(_npc_id).position))

func _compose_view(camera: Camera3D, bearing: Vector3) -> void:
    # Keep both characters in frame when a touch display rotates.
    var aspect := get_viewport_rect().size.aspect()
    var width_factor := smoothstep(.46,1.05,aspect)
    var side_room := smoothstep(.84,1.13,aspect)
    camera.set("distance",lerpf(4.7,3.25,width_factor))
    camera.set("pitch",10.0)
    # Keep the mentor on the same side of the student as we move closer.
    var direct := rad_to_deg(atan2(bearing.x,bearing.z))
    var side := 1.0 if wrapf(_walking_view.heading-direct,-180.,180.) > 0.0 else -1.0
    var angle := side * lerpf(29.0,35.0,width_factor)
    camera.set("heading",direct+angle)
    if _walking_view.has("conversation_pan"):
        var to_npc := Vector2(bearing.x,bearing.z).length()
        var across := sin(deg_to_rad(angle)) * to_npc
        var depth: float = camera.distance + cos(deg_to_rad(angle)) * to_npc
        var tilt := (1. - side_room) * lerpf(.19,.10,width_factor)
        camera.conversation_pan = Vector2(atan2(across,depth)*.5 + side_room*.12,tilt)

func _restore_view() -> void:
    if is_instance_valid(_speaker): _speaker.set_conversation(false)
    _speaker = null
    var camera := get_viewport().get_camera_3d()
    if camera!=null and camera.has_method("face"):
        for prop in _walking_view: camera.set(prop,_walking_view[prop])
    _walking_view.clear()

func close_panel() -> void:
    if not visible: return
    _reading.clear_visual()
    _illustrated = false
    _close_input()
    _call_id += 1
    _stop_voice()
    _page_signature = ""
    _input_box.release_focus()
    visible = false
    _restore_view()
    _mode = ""

func _unhandled_input(event: InputEvent) -> void:
    if not visible or not (event is InputEventKey) or not event.pressed or event.echo: return
    var key: Key = event.keycode
    if _illustrated and (key == KEY_V or (_reading.visible and key == KEY_ESCAPE)):
        _toggle_visual()
    elif _reading.visible:
        if key >= KEY_1 and key <= KEY_3:
            _reading.activate_point(key - KEY_1)
        elif key in [KEY_LEFT,KEY_RIGHT]:
            _reading.cycle_point(1 if key == KEY_RIGHT else -1)
        elif key not in [KEY_ENTER,KEY_KP_ENTER,KEY_Q]: return
    elif key==KEY_ESCAPE:
        _leave()
    elif _input_box.visible:
        if key in [KEY_ENTER,KEY_KP_ENTER]: _submit_input()
        else: return
    elif key in [KEY_UP,KEY_DOWN]:
        var count := _picks.get_child_count() + _actions.get_child_count()
        if count > 0:
            var next := _selected_reply + (1 if key == KEY_DOWN else -1)
            if _selected_reply < 0: next = 0 if key == KEY_DOWN else count - 1
            _select_reply(posmod(next,count))
    elif key in [KEY_ENTER,KEY_KP_ENTER] and _selected_reply >= 0:
        (_picks.get_children() + _actions.get_children())[_selected_reply].pressed.emit()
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
    if _runtime == null: return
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
            _input_box.self_modulate.a = 0.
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
    _input_box.self_modulate.a = 1.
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


# Ambient neighbours share the same framing and controls. The HUD retains
# ownership of scripted branches, quest callbacks and their save effects.
func open_encounter(npc_id: String, speaker: String, line: String, options: Array) -> void:
    _call_id += 1
    _lesson = null
    _runtime = null
    _npc_id = npc_id
    _frame_conversation()
    _nameplate.text = speaker
    visible = true
    _panel("encounter","")
    for option in options:
        if not option is Dictionary: continue
        var callback: Callable = option.get("callback",Callable())
        _reply(str(option.get("text","继续")),callback if callback.is_valid() else _leave,not _default_action.is_valid())
    if not _default_action.is_valid(): _reply("下次见",_leave,true)
    _say(line)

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
