shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_opaque;

uniform vec4 deep_color : source_color = vec4(0.180, 0.435, 0.443, 1.0);
uniform vec4 shallow_color : source_color = vec4(0.455, 0.733, 0.686, 1.0);
uniform vec4 foam_color : source_color = vec4(0.878, 0.925, 0.855, 1.0);

void fragment() {
	vec3 world_pos = (INV_VIEW_MATRIX * vec4(VERTEX, 1.0)).xyz;
	float long_wave = sin(world_pos.z * 1.35 + TIME * 0.55) * 0.5 + 0.5;
	float cross_wave = sin(world_pos.x * 0.42 + world_pos.z * 0.78 + TIME * 0.75) * 0.5 + 0.5;
	float glint = smoothstep(0.72, 0.98, sin(world_pos.x * 0.18 - world_pos.z * 0.32 + TIME * 0.42) * 0.5 + 0.5);
	vec3 water = mix(deep_color.rgb, shallow_color.rgb, clamp(long_wave * 0.38 + cross_wave * 0.28, 0.0, 1.0));
	water = mix(water, foam_color.rgb, glint * 0.16);
	ALBEDO = water;
	ALPHA = 1.0;
}
