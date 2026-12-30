shader_type canvas_item;
render_mode unshaded;

// Use the live view itself so every line meets its coloured silhouette.
uniform sampler2D scene : hint_screen_texture, repeat_disable, filter_linear;
uniform float draw_progress : hint_range(0., 1.) = 0.;
uniform float paint_progress : hint_range(0., 1.) = 0.;

float grain(vec2 p) {
	vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973));
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

float tone(vec2 p) {
	return dot(textureLod(scene,p,0.).rgb, vec3(.24,.64,.12));
}

float outline(vec2 uv, vec2 d) {
	float tl = tone(uv-d);
	float t = tone(uv-vec2(0.,d.y));
	float tr = tone(uv+vec2(d.x,-d.y));
	float l = tone(uv-vec2(d.x,0.));
	float r = tone(uv+vec2(d.x,0.));
	float bl = tone(uv+vec2(-d.x,d.y));
	float b = tone(uv+vec2(0.,d.y));
	float br = tone(uv+d);
	return length(vec2(tr + 2.*r + br - tl - 2.*l - bl,
		bl + 2.*b + br - tl - 2.*t - tr));
}

void fragment() {
	vec2 uv = SCREEN_UV;
	vec2 point = UV - .5;
	float tooth = grain(floor(FRAGCOORD.xy));
	float stain = sin(point.x*26. + sin(point.y*19.)) * .012
		+ sin(point.y*42. + sin(point.x*52.)*2.) * .008 + (tooth-.5) * .018;
	vec3 page = vec3(1., .994, .977) - .017*tooth;
	vec3 real = textureLod(scene,uv,0.).rgb;
	float edge = outline(uv,SCREEN_PIXEL_SIZE*max(1.,1./(SCREEN_PIXEL_SIZE.y * 870.)));
	float ink = smoothstep(.09, .88, edge) * (.78 + .22*tooth);

	// Broad contours first, then graphite in the shade and the finer details.
	float place = .14 + UV.x*.51 + abs(point.y)*.35 + stain*.92;
	float draw = smoothstep(place-.095,place+.055,draw_progress + ink*.09)
		* smoothstep(0.,.1,draw_progress);
	float value = dot(real,vec3(.24,.64,.12));
	float hatch = smoothstep(.78,1.,sin((FRAGCOORD.x + FRAGCOORD.y*.67)*1.37));
	float shade = (1.-value)*(.13 + hatch*.1)*smoothstep(.2,1.,draw_progress);
	vec3 sketch = mix(page,vec3(.066,.195,.222),clamp(shade + ink*.91,0.,1.));

	// The first wash blooms at the destination. Transparent pigment reaches
	// the paper edge just ahead of the full colour of the moving world.
	float radius = length(point * vec2(1.,.88)) + stain;
	float wash = smoothstep(radius-.115,radius+.12,paint_progress*.98-.12);
	float dry = smoothstep(radius-.08,radius+.13,paint_progress*1.11-.23);
	vec3 pigment = mix(real*vec3(.98,1.,1.) + vec3(.025,.018,.006),page,.17);
	pigment *= 1.-ink*.48;
	vec3 colour = mix(mix(page,sketch,draw),pigment,wash);
	COLOR = vec4(mix(colour,real,dry),1.);
}
