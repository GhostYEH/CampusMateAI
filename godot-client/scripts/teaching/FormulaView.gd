class_name FormulaView
extends Control
## FormulaView — Web/桌面一致的教学公式排版（不依赖 KaTeX/CDN/网络）。
## 支持 ^{} _{}（含嵌套）、\frac{}{}、\sqrt{}、\sqrt[n]{}、\text{}、\cos/\sin/\tan/\log/\ln
## 函数名、常用希腊字母与运算符；CanvasItem 直接绘制。解析失败整段降级为可换行纯文本并告警，不崩溃。

const BASE_SIZE := 26.0
const SUP_SCALE := 0.62
const SUB_SCALE := 0.62
const MAX_WIDTH := 640.0

const ROMAN_FUNCS := ["cos", "sin", "tan", "cot", "sec", "csc", "log", "ln", "lg", "exp", "lim", "max", "min"]

var _nodes: Array = []
var _formula := ""
var _caption := ""
var _color := Color(0.145, 0.157, 0.145)
var _font: Font
var _fallback: Label
var _unknown := false

func _ready() -> void:
    mouse_filter = Control.MOUSE_FILTER_IGNORE
    _font = load("res://assets/fonts/LXGWWenKai-Regular.ttf") as Font
    if _font == null:
        _font = ThemeDB.fallback_font
    _fallback = Label.new()
    _fallback.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
    _fallback.add_theme_font_size_override("font_size", 17)
    _fallback.add_theme_color_override("font_color", Palette.ink())
    _fallback.visible = false
    _fallback.size_flags_horizontal = Control.SIZE_EXPAND_FILL
    add_child(_fallback)
    _fallback.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
    custom_minimum_size = Vector2(0, 56)

func set_formula(latex: String, caption: String = "") -> void:
    _formula = latex
    _caption = caption
    _unknown = false
    _nodes = _parse(_formula)
    if _nodes.is_empty() or _unknown:
        push_warning("[FormulaView] 公式解析降级为纯文本: " + _formula)
        _fallback.text = _strip_latex(_formula)
        _fallback.visible = true
        _nodes = []
    else:
        _fallback.visible = false
    queue_redraw()
    update_minimum_size()

func get_formula() -> String:
    return _formula

func _render_base() -> float:
    if _nodes.is_empty():
        return BASE_SIZE
    var measured := _measure_seq(_nodes, BASE_SIZE)
    if measured.x > MAX_WIDTH and measured.x > 0.0:
        return BASE_SIZE * MAX_WIDTH / measured.x
    return BASE_SIZE

func _get_minimum_size() -> Vector2:
    if _nodes.is_empty():
        return Vector2(0, 48)
    var base := _render_base()
    var measured := _measure_seq(_nodes, base)
    var caption_h := 24.0 if _caption != "" else 0.0
    return Vector2(minf(measured.x + 24.0, MAX_WIDTH), maxf(52.0, measured.y + 24.0 + caption_h))

func _draw() -> void:
    if _font == null or _nodes.is_empty():
        return
    var base := _render_base()
    var measured := _measure_seq(_nodes, base)
    var total_h := measured.y
    var origin := Vector2(12.0, (size.y - total_h) * 0.5 + measured.y * 0.5 - 4.0)
    if _caption != "":
        origin.y = (size.y - total_h - 20.0) * 0.5 + measured.y * 0.5
    _draw_seq(_nodes, origin, base)
    if _caption != "":
        var caption_size := 14
        var caption_width := _font.get_string_size(_caption, HORIZONTAL_ALIGNMENT_LEFT, -1, caption_size).x
        var caption_pos := Vector2((size.x - caption_width) * 0.5, size.y - 10.0)
        draw_string(_font, caption_pos, _caption, HORIZONTAL_ALIGNMENT_LEFT, -1, caption_size, Color(0.36, 0.35, 0.31, 1.0))

# —— 解析 ——

func _text_node(text: String) -> Dictionary:
    return {"t": "text", "s": text, "scale": 1.0, "dy": 0.0}

func _parse(source: String) -> Array:
    var result: Array = []
    var index := 0
    var text_run := ""
    while index < source.length():
        var ch := source.substr(index, 1)
        if ch == "\\":
            if text_run != "":
                result.append(_text_node(text_run))
                text_run = ""
            var parsed := _parse_command(source, index)
            index = int(parsed.get("next", index + 1))
            var node: Dictionary = parsed.get("node", {})
            if not node.is_empty():
                result.append(node)
            continue
        if ch == "^" or ch == "_":
            if text_run != "":
                result.append(_text_node(text_run))
                text_run = ""
            var group := _parse_group(source, index + 1)
            var inner: Array = _parse(str(group.get("text", "")))
            index = int(group.get("next", index + 1))
            result.append({
                "t": "script",
                "nodes": inner,
                "scale": SUP_SCALE if ch == "^" else SUB_SCALE,
                "dy": -0.42 if ch == "^" else 0.24,
                "sup": ch == "^"
            })
            continue
        if ch == "{":
            if text_run != "":
                result.append(_text_node(text_run))
                text_run = ""
            var group := _parse_group(source, index)
            index = int(group.get("next", index + 1))
            result.append_array(_parse(str(group.get("text", ""))))
            continue
        if ch == "}":
            index += 1
            continue
        text_run += ch
        index += 1
    if text_run != "":
        result.append(_text_node(text_run))
    return result

func _parse_command(source: String, index: int) -> Dictionary:
    var cursor := index + 1
    var name := ""
    while cursor < source.length():
        var c := source.substr(cursor, 1)
        if (c >= "a" and c <= "z") or (c >= "A" and c <= "Z"):
            name += c
            cursor += 1
        else:
            break
    if name == "":
        return {"next": index + 1, "node": {}}
    match name:
        "frac", "dfrac":
            var num := _parse_group(source, cursor)
            var den := _parse_group(source, int(num.get("next", cursor)))
            return {
                "next": int(den.get("next", cursor)),
                "node": {"t": "frac", "num": _parse(str(num.get("text", ""))), "den": _parse(str(den.get("text", ""))), "scale": 1.0, "dy": 0.0}
            }
        "sqrt":
            var bracket := _parse_bracket(source, cursor)
            var index_nodes: Array = []
            if bool(bracket.get("has", false)):
                index_nodes = _parse(str(bracket.get("text", "")))
            var after_bracket := int(bracket.get("next", cursor))
            var group := _parse_group(source, after_bracket)
            return {
                "next": int(group.get("next", cursor)),
                "node": {"t": "sqrt", "nodes": _parse(str(group.get("text", ""))), "index": index_nodes, "scale": 1.0, "dy": 0.0}
            }
        "text", "mathrm", "mathbf", "operatorname":
            var group := _parse_group(source, cursor)
            return {"next": int(group.get("next", cursor)), "node": {"t": "text", "s": str(group.get("text", "")), "scale": 1.0, "dy": 0.0}}
        "quad", "qquad", " ", ",", ";":
            return {"next": cursor, "node": {"t": "text", "s": " ", "scale": 1.0, "dy": 0.0}}
    if name in ROMAN_FUNCS:
        return {"next": cursor, "node": {"t": "text", "s": name, "scale": 1.0, "dy": 0.0}}
    var symbol := _symbol(name)
    if symbol == "":
        _unknown = true
        return {"next": cursor, "node": {"t": "text", "s": name, "scale": 1.0, "dy": 0.0}}
    return {"next": cursor, "node": {"t": "text", "s": symbol, "scale": 1.0, "dy": 0.0}}

func _parse_group(source: String, index: int) -> Dictionary:
    var cursor := index
    while cursor < source.length() and source.substr(cursor, 1) == " ":
        cursor += 1
    if cursor >= source.length():
        return {"text": "", "next": cursor}
    if source.substr(cursor, 1) == "{":
        var depth := 0
        var start := cursor + 1
        while cursor < source.length():
            var c := source.substr(cursor, 1)
            if c == "{":
                depth += 1
            elif c == "}":
                depth -= 1
                if depth == 0:
                    return {"text": source.substr(start, cursor - start), "next": cursor + 1}
            cursor += 1
        return {"text": source.substr(start), "next": source.length()}
    if source.substr(cursor, 1) == "[":
        return _parse_bracket(source, cursor)
    if source.substr(cursor, 1) == "\\":
        var cmd := _parse_command(source, cursor)
        var node: Dictionary = cmd.get("node", {})
        return {"text": str(node.get("s", "")), "next": int(cmd.get("next", cursor + 1))}
    return {"text": source.substr(cursor, 1), "next": cursor + 1}

func _parse_bracket(source: String, index: int) -> Dictionary:
    var cursor := index
    while cursor < source.length() and source.substr(cursor, 1) == " ":
        cursor += 1
    if cursor >= source.length() or source.substr(cursor, 1) != "[":
        return {"text": "", "next": cursor, "has": false}
    var start := cursor + 1
    while cursor < source.length() and source.substr(cursor, 1) != "]":
        cursor += 1
    var text := source.substr(start, cursor - start)
    return {"text": text, "next": cursor + 1, "has": true}

func _symbol(name: String) -> String:
    var table := {
        "alpha": "α", "beta": "β", "gamma": "γ", "delta": "δ", "theta": "θ",
        "lambda": "λ", "mu": "μ", "nu": "ν", "rho": "ρ", "sigma": "σ",
        "phi": "φ", "varphi": "φ", "omega": "ω", "tau": "τ", "eta": "η",
        "pi": "π", "psi": "ψ", "Delta": "Δ", "Sigma": "Σ", "Omega": "Ω",
        "times": "×", "cdot": "·", "div": "÷", "pm": "±", "mp": "∓",
        "to": "→", "rightarrow": "→", "rightleftharpoons": "⇌", "leftarrow": "←", "Rightarrow": "⇒",
        "Leftarrow": "⇐", "leftrightarrow": "↔", "approx": "≈", "neq": "≠",
        "le": "≤", "leq": "≤", "ge": "≥", "geq": "≥",
        "circ": "°", "angle": "∠", "degree": "°", "infty": "∞", "sum": "∑",
        "int": "∫", "partial": "∂", "nabla": "∇", "perp": "⊥", "parallel": "∥"
    }
    return str(table.get(name, ""))

## 降级纯文本：去掉反斜杠命令记号、花括号与上下标记号，保留可读字符与空格。
func _strip_latex(source: String) -> String:
    var text := source
    text = text.replace("\\", " ")
    text = text.replace("{", " ").replace("}", " ")
    text = text.replace("^", " ").replace("_", " ")
    while text.contains("  "):
        text = text.replace("  ", " ")
    return text.strip_edges()

# —— 测量与绘制 ——

func _measure_seq(nodes: Array, base: float) -> Vector2:
    var width := 0.0
    var height := 0.0
    for node_value in nodes:
        if typeof(node_value) != TYPE_DICTIONARY:
            continue
        var node: Dictionary = node_value
        var scale := float(node.get("scale", 1.0))
        var node_size := base * scale
        var node_dim := Vector2.ZERO
        match str(node.get("t", "")):
            "text":
                node_dim = _text_size(str(node.get("s", "")), node_size)
            "script":
                node_dim = _measure_seq(node.get("nodes", []), base * scale)
                node_dim.y += absf(float(node.get("dy", 0.0))) * base
            "frac":
                var num_dim := _measure_seq(node.get("num", []), base * 0.72)
                var den_dim := _measure_seq(node.get("den", []), base * 0.72)
                node_dim = Vector2(maxf(num_dim.x, den_dim.x) + 10.0, num_dim.y + den_dim.y + 12.0)
            "sqrt":
                var inner_dim := _measure_seq(node.get("nodes", []), base)
                var index_dim := _measure_seq(node.get("index", []), base * SUP_SCALE)
                node_dim = Vector2(index_dim.x + inner_dim.x + 20.0, inner_dim.y + 6.0)
        width += node_dim.x + 1.0
        height = maxf(height, node_dim.y)
    return Vector2(width, height)

func _text_size(text: String, font_size: float) -> Vector2:
    if _font == null or text == "":
        return Vector2.ZERO
    var measured := _font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, int(round(font_size)))
    return Vector2(measured.x, _font.get_height(int(round(font_size))))

func _draw_seq(nodes: Array, origin: Vector2, base: float) -> Vector2:
    var cursor := origin
    var height := 0.0
    for node_value in nodes:
        if typeof(node_value) != TYPE_DICTIONARY:
            continue
        var node: Dictionary = node_value
        var scale := float(node.get("scale", 1.0))
        var node_size := base * scale
        match str(node.get("t", "")):
            "text":
                var text := str(node.get("s", ""))
                var dim := _text_size(text, node_size)
                draw_string(_font, cursor, text, HORIZONTAL_ALIGNMENT_LEFT, -1, int(round(node_size)), _color)
                cursor.x += dim.x + 1.0
                height = maxf(height, dim.y)
            "script":
                var dim := _measure_seq(node.get("nodes", []), node_size)
                var dy := float(node.get("dy", 0.0)) * base
                _draw_seq(node.get("nodes", []), cursor + Vector2(0, dy), node_size)
                cursor.x += dim.x + 0.5
                height = maxf(height, dim.y + absf(dy))
            "frac":
                var num_dim := _measure_seq(node.get("num", []), base * 0.72)
                var den_dim := _measure_seq(node.get("den", []), base * 0.72)
                var frac_w := maxf(num_dim.x, den_dim.x) + 10.0
                var line_y := cursor.y - base * 0.34
                _draw_seq(node.get("num", []), Vector2(cursor.x + (frac_w - num_dim.x) * 0.5, line_y - 2.0), base * 0.72)
                draw_line(Vector2(cursor.x + 2.0, line_y), Vector2(cursor.x + frac_w - 2.0, line_y), _color, 2.0, true)
                _draw_seq(node.get("den", []), Vector2(cursor.x + (frac_w - den_dim.x) * 0.5, line_y + base * 0.78), base * 0.72)
                cursor.x += frac_w
                height = maxf(height, num_dim.y + den_dim.y + 12.0)
            "sqrt":
                var inner_dim := _measure_seq(node.get("nodes", []), base)
                var index_dim := _measure_seq(node.get("index", []), base * SUP_SCALE)
                var radical_x := cursor.x + index_dim.x
                var top := cursor.y - base * 0.86
                var bottom := cursor.y + base * 0.18
                if not node.get("index", []).is_empty():
                    _draw_seq(node.get("index", []), Vector2(cursor.x, top + 2.0), base * SUP_SCALE)
                draw_line(Vector2(radical_x + 2.0, cursor.y - base * 0.12), Vector2(radical_x + 8.0, bottom), _color, 2.0, true)
                draw_line(Vector2(radical_x + 8.0, bottom), Vector2(radical_x + 15.0, top), _color, 2.0, true)
                draw_line(Vector2(radical_x + 15.0, top), Vector2(radical_x + inner_dim.x + 18.0, top), _color, 2.0, true)
                _draw_seq(node.get("nodes", []), Vector2(radical_x + 19.0, cursor.y), base)
                cursor.x += index_dim.x + inner_dim.x + 20.0
                height = maxf(height, inner_dim.y + 6.0)
    return Vector2(cursor.x - origin.x, height)
