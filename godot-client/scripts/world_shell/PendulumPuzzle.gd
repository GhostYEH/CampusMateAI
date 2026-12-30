extends Control
## Two small-angle pendulums, released together. Length is kept in decimetres
## to make the ten-centimetre adjustment exact across reloads and repeated taps.
signal solved

const TARGETS := [10, 7]
const GOLD := Color("#f1ca80")
const MINT := Color("#89e4c9")
const PAPER := Color("#fff5d7")
const DIM := Color("#a8c6c5")
const CORAL := Color("#fc8d6d")
const PANEL := Color("#183e49")

var _face: Font
var _length := 6
var _round := 0
var _elapsed := 0.
var _running := false
var _complete := false
var _feedback := ""
var _minus: Button
var _plus: Button
var _test: Button

func setup(face: Font) -> void:
	_face = face
	_minus = _key("－  10 厘米",Rect2(694,227,164,65),_adjust.bind(-1))
	_plus = _key("＋  10 厘米",Rect2(876,227,164,65),_adjust.bind(1))
	_test = _key("同时释放",Rect2(694,316,346,68),_release,true)
	_refresh()

func _key(title: String, rect: Rect2, action: Callable, primary := false) -> Button:
	var button := Button.new()
	button.position = rect.position
	button.size = rect.size
	button.text = title
	button.mouse_default_cursor_shape = CURSOR_POINTING_HAND
	button.add_theme_font_override("font",_face)
	button.add_theme_font_size_override("font_size",24)
	for state in ["normal","hover","pressed","disabled"]:
		var plate := StyleBoxFlat.new()
		plate.set_corner_radius_all(ceili(rect.size.y * .5))
		plate.set_border_width_all(1)
		plate.border_color = GOLD if primary else Color("#478079")
		var base := GOLD if primary else Color("#28535b")
		if state == "disabled":
			plate.bg_color = Color("#27454e")
			plate.border_color = Color("#45656c")
		else:
			plate.bg_color = base.lightened(.11) if state == "hover" else (base.darkened(.14) if state == "pressed" else base)
		button.add_theme_stylebox_override(state,plate)
		var key: String = "font_color" if state == "normal" else "font_"+state+"_color"
		var tint := Color("#12333a") if primary else PAPER
		button.add_theme_color_override(key,DIM if state == "disabled" else tint)
	button.add_theme_color_override("font_focus_color",Color("#12333a") if primary else PAPER)
	button.pressed.connect(action)
	add_child(button)
	return button

func _refresh() -> void:
	_minus.disabled = _running or _complete or _length <= 4
	_plus.disabled = _running or _complete or _length >= 13
	_test.disabled = _running or _complete
	_test.text = "校准完成" if _complete else ("测量中…" if _running else "同时释放")
	set_process(_running)
	queue_redraw()

func _period(dm: int) -> float:
	return TAU * sqrt(float(dm)*.1/9.81)

func _adjust(step: int) -> void:
	if _running or _complete: return
	_length = clampi(_length+step,4,13)
	_elapsed = 0.
	_feedback = ""
	_refresh()

func _release() -> void:
	if _running or _complete: return
	_elapsed = 0.
	_running = true
	_feedback = ""
	_refresh()

func _process(delta: float) -> void:
	if not _running: return
	_elapsed += delta
	var reference := _period(TARGETS[_round])
	queue_redraw()
	if _elapsed < reference: return
	_running = false
	_elapsed = reference
	if _length != TARGETS[_round]:
		_feedback = "你的摆慢了，试着缩短摆线。" if _length > TARGETS[_round] else "你的摆快了，试着加长摆线。"
	elif _round < TARGETS.size()-1:
		_round += 1
		_elapsed = 0.
		_feedback = "第一次校准成功。再试一组。"
	else:
		_complete = true
		_feedback = "两次同步，钟摆校准完成。"
	_refresh()
	if _complete: solved.emit()

func _caption(x: float, y: float, line: String, size_px: int, tone: Color) -> void:
	draw_string(_face,Vector2(x-156,y),line,HORIZONTAL_ALIGNMENT_CENTER,312,size_px,tone)

func _draw() -> void:
	if _face == null: return
	var plate := StyleBoxFlat.new()
	plate.bg_color = PANEL
	plate.set_corner_radius_all(18)
	draw_style_box(plate,Rect2(0,0,656,508))
	for n in range(1,20):
		for j in range(1,15):
			draw_circle(Vector2(8+n*32,11+j*32),1.1,Color("#32606a"))
	draw_line(Vector2(328,30),Vector2(328,469),Color("#315964"),1.5,true)
	for side in 2:
		var standard := side == 0
		var x := 164.+328.*side
		var dm: int = TARGETS[_round] if standard else _length
		var tone := MINT if standard else GOLD
		var pivot := Vector2(x,92.)
		var radius := 22.*dm
		var swing := .215*cos(_elapsed*TAU/_period(dm))
		var bob := pivot+Vector2.DOWN.rotated(swing)*radius
		_caption(x,47.,"标准摆" if standard else "你的摆",24,tone)
		draw_arc(pivot,radius,PI*.5-.28,PI*.5+.28,40,Color(tone,.55),2.,true)
		for k in range(-5,6):
			var ray := Vector2.DOWN.rotated(.054*k)
			draw_line(pivot+ray*(radius+4),pivot+ray*(radius+(16 if k==0 else 10)),Color(tone,.67),2.,true)
		draw_rect(Rect2(x-72,75,144,12),Color("#051f29"))
		draw_rect(Rect2(x-72,75,144,4),tone)
		draw_line(pivot,bob,PAPER,3.,true)
		for at in [pivot,bob]:
			var r := 10. if at==pivot else 23.
			draw_circle(at+Vector2(1,3),r+2.,Color("#0c2732"),true,-1.,true)
			draw_circle(at,r,tone.darkened(.36),true,-1.,true)
			draw_circle(at-Vector2.ONE*r*.12,r*.86,tone,true,-1.,true)
			draw_circle(at-Vector2.ONE*r*.35,r*.22,PAPER,true,-1.,true)
		_caption(x,454.,"往返一次",20,DIM)
		_caption(x,487.,"%.2f 秒" % _period(dm),27,tone)
	_caption(867,42.,"第 %d 轮  /  共 2 轮" % (_round+1),22,MINT)
	_caption(867,94.,"调整右侧摆长",27,PAPER)
	_caption(867,128.,"让两只摆同时回到起点",22,DIM)
	_caption(867,199.,"%d 厘米" % (_length*10),37,GOLD)
	if _feedback != "":
		_caption(867,445.,_feedback,21,MINT if _complete or _elapsed==0. else CORAL)
	else:
		_caption(867,434.,"小角度摆动时，摆线越长，",21,DIM)
		_caption(867,468.,"往返一次需要的时间越久。",21,DIM)
