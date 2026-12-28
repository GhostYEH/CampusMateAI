shader_type spatial;
render_mode unshaded, cull_disabled;

uniform vec4 deep_color : source_color = vec4(0.16, 0.42, 0.44, 0.94);
uniform vec4 shallow_color : source_color = vec4(0.42, 0.72, 0.69, 0.88);
uniform vec4 foam_color : source_color = vec4(0.92, 0.96, 0.92, 0.95);

varying vec3 world_pos;

void vertex() {
	world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	float wave_a = sin(world_pos.x * 0.85 + TIME * 0.55) * 0.5 + 0.5;
	float wave_b = sin(world_pos.z * 0.72 - TIME * 0.42) * 0.5 + 0.5;
	float ripple = sin((world_pos.x + world_pos.z) * 2.6 + TIME * 1.1) * 0.5 + 0.5;
	vec3 water = mix(deep_color.rgb, shallow_color.rgb, clamp(wave_a * 0.45 + wave_b * 0.35, 0.0, 1.0));
	float glint = smoothstep(0.82, 0.99, ripple) * 0.22;
	water = mix(water, foam_color.rgb, glint);
	ALBEDO = water;
	ALPHA = mix(deep_color.a, shallow_color.a, wave_a * 0.5);
}
