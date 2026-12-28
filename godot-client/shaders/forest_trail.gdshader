shader_type spatial;
render_mode cull_disabled, diffuse_lambert, specular_disabled;
#include "river_lanterns.gdshaderinc"
#include "meadow_ground.gdshaderinc"

// R is the whole trail, G is the paving at landings and doors. Linear data, in metres.
uniform sampler2D trail_mask : repeat_disable, filter_linear;
uniform vec4 trail_rect;
varying vec2 ground;

float hash(vec2 p) {
	vec3 h = fract(p.xyx * vec3(.1031, .1030, .0973));
	h += dot(h, h.yzx + 33.33);
	return fract((h.x + h.y) * h.z);
}

float noise(vec2 p) {
	vec2 a = floor(p);
	vec2 b = smoothstep(vec2(0.), vec2(1.), fract(p));
	return mix(mix(hash(a), hash(a + vec2(1,0)), b.x),
			   mix(hash(a + vec2(0,1)), hash(a + 1.), b.x), b.y);
}

// Fieldstones have irregular edges, narrow packed-earth joints and a worn bevel.
vec3 stones(vec2 p, float grit, float pixel) {
	vec2 q = mat2(vec2(.82,-.57), vec2(.57,.82)) * p / vec2(.74,.55) + .035 * grit;
	vec2 cell = floor(q);
	vec2 uv = fract(q);
	float first = 9.;
	float second = 9.;
	float tint = 0.;
	vec2 offset = vec2(0.);
	for (int j = -1; j <= 1; j++) {
		for (int i = -1; i <= 1; i++) {
			vec2 index = vec2(float(i),float(j));
			vec2 seed = cell + index;
			vec2 v = uv - index - (.14 + .72 * vec2(hash(seed),hash(seed + 27.)));
			float d = dot(v, v);
			if (d < first) {
				second = first;
				first = d;
				tint = hash(seed - 14.);
				offset = v;
			} else {
				second = min(second, d);
			}
		}
	}
	float edge = sqrt(second) - sqrt(first);
	float bevel = smoothstep(.018, .10 + pixel, edge);
	vec3 granite = mix(vec3(.575,.53,.435), vec3(.88,.81,.68), tint);
	granite *= 1. + .10 * (grit - .5) - .12 * dot(offset,vec2(.4,.76));
	return mix(vec3(.43,.38,.29), granite, .22 + .78 * bevel);
}

void vertex() {
	ground = VERTEX.xz;
}

void fragment() {
	vec2 p = ground;
	float pixel = length(fwidth(p));
	vec2 field = (texture(trail_mask, (p - trail_rect.xy) / trail_rect.zw).rg - .5) * 5.;
	float grit = ground_grain(noise(p * 14.), 14. * pixel);
	float patch = noise(p * .28);
	float tuft = noise(p * 2.4);
	float clumps = patch * .65 + tuft * .24 + grit * .11;
	vec3 meadow = mix(vec3(.19,.39,.27), vec3(.63,.76,.32),.25 + .74 * clumps);
	vec3 land = turf_colour(meadow,p,tuft,grit,pixel) * (.83 + .21 * noise(p * .13));
	if (field.r > -1.2) {
		// Low grass, moss and loose grit soften the transition to the worn centre.
		float wear = field.r + .58 * (patch - .5) + .40 * (tuft - .5) + .23 * (grit - .5);
		float border = smoothstep(-.62,.08,wear);
		float path = smoothstep(-.15,.38,wear);
		float dry = smoothstep(.04,1.18,wear);
		float dust = .54 * noise(p * .92) + .24 * tuft + .22 * grit;
		vec3 earth = mix(vec3(.56,.417,.275), vec3(.91,.773,.546), .36 * dry + .64 * dust);
		// Tiny river gravel in varied sizes, densest near the shoulder.
		vec2 uv = p * 5.8;
		vec2 tile = floor(uv);
		float size = hash(tile);
		vec2 v = fract(uv) - .5 + .38 * (vec2(hash(tile + 7.), hash(tile - 13.)) - .5);
		float pebble = 1. - smoothstep(.11, .26 + pixel, length(v * vec2(1.12,1.55)));
		pebble *= smoothstep(.30 + .33 * dry, 1., size) * (1. - smoothstep(.025,.13,pixel));
		earth = mix(earth, vec3(.79,.717,.593) - .9 * v.y, pebble);
		if (field.g > -.5) {
			float setts = smoothstep(-.30,.76,field.g + .52 * (dust - .5));
			earth = mix(earth, stones(p, grit, pixel), setts);
		}
		land = mix(land, vec3(.47,.46,.24) * (.78 + .47 * tuft), .76 * border);
		land = mix(land, earth, path);
	}
	ALBEDO = land;
	EMISSION = lantern_light(ALBEDO,INV_VIEW_MATRIX,VERTEX,NORMAL);
	ROUGHNESS = 1.;
}
