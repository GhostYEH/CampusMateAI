extends VBoxContainer
## First phase of the field task. Predict before uncovering an outcome.
## Reopening an observed state shows the original prediction and evidence.
signal changed

const PAPER := Color("#e5efea")
const INK := Color("#183c42")
const JADE := Color("#166c5c")
const AMBER := Color("#ad5925")
var model: Dictionary
var records: Dictionary = {}
var current := 0
var _diagram := Control.new()
var _prompt := Label.new()
var _feedback := Label.new()
var _actions := VBoxContainer.new()
var _selector := OptionButton.new()
var _switches: Array[Button] = []

func setup(data: Dictionary) -> void:
    model = data
    add_theme_constant_override("separation", 8)
    var context := Label.new()
    context.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    context.text = data.context
    context.add_theme_color_override("font_color", INK)
    add_child(context)
    var row := HBoxContainer.new()
    row.add_theme_constant_override("separation", 8)
    add_child(row)
    if model.kind == "logic":
        for j in 2:
            var toggle := Button.new()
            toggle.size_flags_horizontal = SIZE_EXPAND_FILL
            toggle.custom_minimum_size.y = 40
            toggle.pressed.connect(_toggle.bind(j))
            _switches.append(toggle)
            row.add_child(toggle)
        _selector.free()
    else:
        var instruction := Label.new()
        instruction.text = str(model.x) if model.kind == "quantity" else "切换路径" if model.kind == "network" else "切换情境"
        row.add_child(instruction)
        _selector.size_flags_horizontal = SIZE_EXPAND_FILL
        _selector.custom_minimum_size.y = 40
        _selector.fit_to_longest_item = false
        for state in model.states:
            _selector.add_item(str(state.label))
        _selector.item_selected.connect(select_state)
        row.add_child(_selector)
    _diagram.custom_minimum_size.y = 154
    _diagram.draw.connect(_draw_model)
    add_child(_diagram)
    _prompt.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    _prompt.add_theme_font_size_override("font_size",17)
    add_child(_prompt)
    add_child(_actions)
    _feedback.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    _feedback.add_theme_color_override("font_color",JADE)
    add_child(_feedback)
    select_state(0)

func _toggle(j: int) -> void:
    var bits: Array = model.states[current].bits.duplicate()
    bits[j] = not bits[j]
    for i in model.states.size():
        if model.states[i].bits == bits:
            select_state(i)
            return

func select_state(index: int) -> void:
    if index < 0 or index >= model.states.size():
        return
    current = index
    var state: Dictionary = model.states[current]
    if model.kind == "logic":
        for j in 2:
            _switches[j].text = ("P" if j==0 else "Q") + ("   真   ⇄" if state.bits[j] else "   假   ⇄")
    else:
        _selector.select(current)
    for child in _actions.get_children():
        _actions.remove_child(child)
        child.queue_free()
    _prompt.text = str(state.condition)
    _feedback.text = ""
    if records.has(current):
        var choice := int(records[current])
        var result := str(state.choices[int(state.answer)])
        _feedback.text = ("预测吻合  ·  " if choice == int(state.answer) else "对照一下  ·  ") + result + "\n" + str(state.why)
        if records.size() < model.states.size():
            var more := Button.new()
            more.text = "换一组条件" if not is_complete() else "再试一组"
            more.custom_minimum_size.y = 38
            more.pressed.connect(_next_unseen)
            _actions.add_child(more)
    else:
        var options: Container = HBoxContainer.new() if model.kind in ["quantity","logic"] else VBoxContainer.new()
        _actions.add_child(options)
        for i in state.choices.size():
            var button := Button.new()
            button.text = str(state.choices[i])
            button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
            button.custom_minimum_size.y = 40
            button.size_flags_horizontal = SIZE_EXPAND_FILL
            button.pressed.connect(predict.bind(current,i))
            options.add_child(button)
    _diagram.queue_redraw()
    changed.emit()

func _next_unseen() -> void:
    for i in model.states.size():
        if not records.has(i):
            select_state(i)
            return

func predict(index: int, choice: int) -> void:
    if index != current or records.has(index) or choice < 0 or choice >= model.states[index].choices.size():
        return
    records[index] = choice
    select_state(index)

func progress_text() -> String:
    return "已验证 %d / %d   ·   %s" % [records.size(), model.states.size(),"可进入现场任务" if is_complete() else "先预测再对照"]

func is_complete() -> bool:
    return records.size() >= (model.states.size() if model.kind in ["logic","network"] else 2)

func observations() -> Array:
    var out := []
    for i in records:
        out.append({"state":i,"choice":records[i]})
    return out

func _text(x: float,y: float,width: float,s: String,tint: Color=INK,px: int=15) -> void:
    var font := get_theme_default_font()
    while px>10 and font.get_string_size(s,HORIZONTAL_ALIGNMENT_LEFT,-1,px).x>width:
        px -= 1
    _diagram.draw_string(font,Vector2(x,y),s,HORIZONTAL_ALIGNMENT_CENTER,width,px,tint)

func _arrow(a: Vector2,b: Vector2,tint: Color) -> void:
    var v := a.direction_to(b)
    _diagram.draw_line(a,b,tint,2.2,true)
    _diagram.draw_colored_polygon(PackedVector2Array([b,b-v*8+v.orthogonal()*4,b-v*8-v.orthogonal()*4]),tint)

func _draw_model() -> void:
    var width := _diagram.size.x
    if width < 60: return
    _diagram.draw_rect(Rect2(Vector2.ZERO,_diagram.size),PAPER)
    match model.kind:
        "logic": _draw_logic(width)
        "quantity": _draw_quantity(width)
        "network": _draw_network(width)
        "cases": _draw_cases(width)

func _draw_logic(w: float) -> void:
    _text(0,18,w,"P   "+str(model.p))
    _text(0,38,w,"Q   "+str(model.q))
    for col in 3:
        _text(col*w/3.0,60,w/3.0,["P","Q",model.rule][col],JADE,14)
    for i in model.states.size():
        var row: Dictionary=model.states[i]
        var top: float = 65.0 + i*21.0
        if current==i:
            _diagram.draw_rect(Rect2(4,top,w-8,21),Color("#f6deb4"))
        for j in 2:
            _text(j*w/3.0,top+16,w/3.0,"真" if row.bits[j] else "假")
        var known := records.has(i)
        var result := str(row.choices[int(row.answer)]) if known else "?"
        _text(2*w/3.0,top+16,w/3.0,result,AMBER if result=="假" else JADE)

func _draw_quantity(w: float) -> void:
    var states: Array = model.states
    var x0 := float(states.front().input)
    var dx := float(states.back().input)-x0
    var lo := 0.0
    var hi := 0.0
    for i in records:
        lo=minf(lo,float(states[i].result))
        hi=maxf(hi,float(states[i].result))
    var span := maxf(hi-lo,0.000001)
    var zero := 115.0 + lo*70.0/span
    _text(4,19,w-8,str(model.y)+"  ·  "+str(model.rule) if not records.is_empty() else str(model.y),JADE)
    _diagram.draw_line(Vector2(19,zero),Vector2(w-19,zero),INK,1.2)
    var previous := Vector2.ZERO
    for i in states.size():
        var s: Dictionary=states[i]
        var x := 40.0+(w-80.0)*(float(s.input)-x0)/dx
        _text(x-38,145,76,str(s.label),AMBER if i==current else INK)
        if records.has(i):
            var point := Vector2(x,zero-float(s.result)*70.0/span)
            if previous!=Vector2.ZERO: _diagram.draw_line(previous,point,JADE,2.5,true)
            _diagram.draw_circle(point,5,AMBER if i==current else JADE)
            _text(x-40,point.y-8,80,str(s.result))
            previous=point
        else:
            _diagram.draw_circle(Vector2(x,zero),4,AMBER if i==current else JADE,false,1.5)

func _draw_network(w: float) -> void:
    var points: Array[Vector2]=[]
    var size_x := w*0.31
    for i in model.nodes.size():
        var angle: float = TAU*i/model.nodes.size()-PI*0.5
        points.append(Vector2(w*0.5+cos(angle)*w*0.32,76+sin(angle)*54))
    for i in records:
        var link: Dictionary = model.states[i]
        var a:=points[int(link.from)]
        var b:=points[int(link.to)]
        var direction := b.direction_to(a)
        var inset := minf(size_x*0.5/maxf(0.001,absf(direction.x)),15.0/maxf(0.001,absf(direction.y)))
        _arrow(a,b+direction*(inset+3.0),AMBER if current==i else JADE)
    var source := int(model.states[current].from)
    for i in points.size():
        var p := points[i]
        var rect := Rect2(p.x-size_x*0.5,p.y-15,size_x,30)
        _diagram.draw_rect(rect,Color("#f6deb4") if i==source else Color("#fff9eb"))
        _diagram.draw_rect(rect,JADE,false,1.3)
        _text(rect.position.x+3,p.y+5,size_x-6,str(model.nodes[i]))

func _draw_cases(w: float) -> void:
    for i in model.states.size():
        var state: Dictionary=model.states[i]
        var y: float = 28.0+i*49
        if current==i:
            _diagram.draw_rect(Rect2(4,y-22,w-8,44),Color("#f6deb4"))
        _text(7,y+5,w*0.29,str(state.label))
        _arrow(Vector2(w*0.31,y),Vector2(w*0.37,y),JADE)
        var answer := str(state.choices[int(state.answer)]) if records.has(i) else "待验证"
        var area := Rect2(w*0.39,y-19,w*0.58,39)
        _diagram.draw_multiline_string(get_theme_default_font(),area.position+Vector2(0,15),answer,HORIZONTAL_ALIGNMENT_LEFT,area.size.x,14,2,JADE)
