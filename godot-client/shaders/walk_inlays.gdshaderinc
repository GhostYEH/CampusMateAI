// Road class, verge shade, lamps and trunk contact share one texture read.
#include "river_lanterns.gdshaderinc"
uniform sampler2D boulevards : hint_default_white, filter_linear, repeat_disable;
uniform vec4 map_rect = vec4(0.);

vec3 road_data(vec2 p) {
    // Open lawns have no packed paving mask. White fallback texels would
    // turn the entire island into a lamp at dusk.
    if (map_rect.z <= 0. || map_rect.w <= 0.) return vec3(1.,1.,0.);
    vec4 mask = texture(boulevards,(p-map_rect.xy)/map_rect.zw);
    return vec3(smoothstep(.22,.78,mask.x),(1.-.34*mask.y)*mask.a,mask.b*river_light.w);
}

vec3 lamp_light(vec3 ground_color,float power) {
    return (ground_color+.11)*vec3(1.25,.79,.31)*power;
}

float line_at(float coord, float mid, float radius, float aa) {
    return 1.-smoothstep(radius-aa, radius+aa, abs(coord-mid));
}

float joint_light(float gap, float aa) {
    // A thin lit bevel next to the recessed mortar line.
    return .74+.35*smoothstep(.004-aa,.035+aa,gap)-.09*smoothstep(.042,.069+aa,gap);
}

float box_gap(vec2 xy) {
    vec2 edge=.5-abs(fract(xy)-.5);
    return min(edge.x,edge.y);
}

// Small weathered setts in irregular courses on subsidiary walks.
vec3 cobbles(vec2 p, float chips, float pixel, vec3 light, vec3 dark) {
    vec2 uv=p*vec2(1.72,2.41)+chips*.085;
    uv.x+=.5*mod(floor(uv.y),2.)+.13*floor(uv.y);
    vec2 r=abs(fract(uv)-.5);
    float shoulder=length(max(r-.285,vec2(0.)));
    // Resolve the rounded shoulder over the footprint of the pixel.
    float aa=clamp(pixel*.85,.042,.12);
    float top=1.-smoothstep(.188-aa,.188+aa,shoulder);
    float near_detail=1.-smoothstep(.055,.245,pixel);
    float tone=mix(.5,hash(floor(uv)),near_detail);
    vec3 stone=mix(dark,light,.31+tone*.68);
    stone*=.96+.09*chips;
    return mix(mix(dark,light,.53),mix(dark*.84,stone,top),near_detail);
}

// Shaded planting bed immediately outside each stone shoulder.
vec3 plant_edge(vec3 grass, float d, float noise_value, vec3 soil) {
    float width=.41+.49*noise_value;
    float shadow=1.-smoothstep(.08,width+.24,d);
    return mix(grass,soil,shadow*(.39+.53*shadow));
}

vec3 edge_bands(vec3 tile, float d, float aa, vec3 frame, vec3 trim, float primary) {
    float border=mix(.26,.425,primary);
    tile=mix(tile,frame,smoothstep(-border-aa,-border+aa,d)*.83);
    tile=mix(tile,trim,line_at(d,-border+.075,.026,aa));
    tile=mix(tile,trim,line_at(d,-.185,.024,aa)*primary);
    return tile*(1.-.32*smoothstep(-.175,.018,d));
}
