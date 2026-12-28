shader_type spatial;
render_mode unshaded, cull_disabled, blend_mix, depth_draw_never;

// Shared plane for the soft contact and the four muted compass arcs.
uniform float clearance : hint_range(0.0,1.0) = 0.0;
uniform float impact : hint_range(0.0,1.0) = 0.0;

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float radius = length(p);
	float aa = clamp(fwidth(radius), .006, .15);
	float shade = 1.0 - smoothstep(.04, .84, length(p * vec2(1.06, 1.25)));
	shade *= shade * mix(.40, .14, clearance);
	float line = abs(radius - (.694 + .085 * impact));
	float ring = 1.0 - smoothstep(.012, .018 + aa, line);
	float accent = smoothstep(.035, .105, min(abs(p.x), abs(p.y)));
	float gleam = (1.0 - smoothstep(.015, .036 + aa, line)) * accent;
	float light = (.36 + .29 * clearance + .19 * impact) * (ring * .6 + gleam * .4);
	ALBEDO = mix(vec3(.044, .091, .105), vec3(1., .83, .46), light / max(light + shade, .001));
	ALPHA = (shade + light) * (1.0 - smoothstep(.82, 1., clearance));
}
