extends RefCounted
## Only pass button styles here. The same factories also build panels and labels.

static func capsule(style: StyleBoxFlat, inset := 12.0) -> StyleBoxFlat:
	# Godot fits equal corner radii to half the shorter side at draw time.
	style.set_corner_radius_all(128)
	style.corner_detail = 12
	style.content_margin_left = inset
	style.content_margin_right = inset
	return style

static func outline(tint: Color, radius := 128) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.draw_center = false
	style.border_color = tint
	style.set_border_width_all(2)
	style.set_corner_radius_all(radius)
	style.corner_detail = 12
	return style

static func apply_theme(theme: Theme, focus_color: Color) -> void:
	for state in ["normal", "hover", "pressed", "disabled"]:
		var style := theme.get_stylebox(state, "Button") as StyleBoxFlat
		capsule(style)
		theme.set_stylebox(state, "OptionButton", style)
	var focus := outline(focus_color)
	for kind in ["Button", "OptionButton"]:
		theme.set_stylebox("focus", kind, focus)
		theme.set_stylebox("hover_pressed", kind, theme.get_stylebox("pressed", kind))
