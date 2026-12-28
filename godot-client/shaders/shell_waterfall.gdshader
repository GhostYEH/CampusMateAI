shader_type spatial;
render_mode unshaded, cull_disabled;

uniform vec4 water_color : source_color = vec4(0.62, 0.86, 0.84, 0.82);
uniform vec4 foam_color : source_color = vec4(0.96, 0.99, 0.97, 0.92);
uniform float flow_speed = 1.5;

void fragment() {
	float flow = fract(UV.y * 2.6 - TIME * flow_speed);
	float streak = sin(UV.x * 44.0 + sin(UV.y * 15.0 + TIME * 2.2) * 3.5) * 0.5 + 0.5;
	float foam = smoothstep(0.55, 0.98, flow) * 0.42 + smoothstep(0.82, 1.0, streak) * 0.34;
	vec3 color = mix(water_color.rgb, foam_color.rgb, clamp(foam, 0.0, 1.0));
	ALBEDO = color;
	ALPHA = mix(water_color.a, foam_color.a, clamp(foam * 0.7, 0.0, 1.0));
}
