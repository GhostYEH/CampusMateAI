shader_type spatial;
render_mode cull_disabled, diffuse_lambert_wrap, specular_disabled;
uniform bool foliage = false;
uniform bool kerb = false;
uniform bool fixtures = false;
uniform bool post = false;
global uniform vec4 garden_player;
#include "river_lanterns.gdshaderinc"
varying float lit_glass;
varying vec3 pos;
varying vec3 paint;
float hash(vec2 p) {
    vec3 a = fract(p.xyx * vec3(.1031,.1030,.0973));
    a += dot(a, a.yzx + 33.33);
    return fract((a.x + a.y)*a.z);
}
void vertex() {
    pos = (MODEL_MATRIX * vec4(VERTEX, 1.)).xyz;
    // GLB COLOR_0 stores linear RGB. The Web compatibility renderer lights in sRGB.
    paint = OUTPUT_IS_SRGB ? pow(max(COLOR.rgb,vec3(0.)),vec3(.51)) : COLOR.rgb;
    lit_glass = 0.;
    // Each lamp is an instance. Exclude just the offending post when it lies
    // on the finite camera-to-player segment. Its light and shadow stay put.
    if (post && !IN_SHADOW_PASS && garden_player.w>.5) {
        vec3 along = CAMERA_POSITION_WORLD-garden_player.xyz;
        vec3 offset = MODEL_MATRIX[3].xyz-garden_player.xyz;
        float t = dot(offset.xz,along.xz)/max(.001,dot(along.xz,along.xz));
        float height = mix(1.14,along.y,t)-offset.y;
        float radius = .46-.21*t;
        vec2 gap = offset.xz-along.xz*t;
        if (t>.0 && t<1. && height>.0 && height<3.72*length(MODEL_MATRIX[1].xyz)
                && dot(gap,gap)<radius*radius) {
            VERTEX = vec3(0.);
        }
    }
    if (fixtures && river_light.w > 0.) {
        // The palette in garden_models.py stores the lantern and graded window
        // panes as linear 8-bit vertex colours. Test them before interpolation.
        vec3 c = floor(COLOR.rgb*255.+.5);
        if (c == vec3(255.,188.,68.)) {
            lit_glass = 1.4;
        } else if (c == vec3(26.,83.,87.) || c == vec3(57.,186.,194.) ||
                   c == vec3(10.,48.,69.) || c == vec3(20.,106.,154.) ||
                   c == vec3(3.,19.,38.) || c == vec3(6.,41.,83.) || c == vec3(10.,60.,72.)) {
            lit_glass = .59+.46*c.b/194.;
        }
        lit_glass *= river_light.w;
    }
    if (kerb) {
        // Block-specific tint and a dark contact strip along the buried edge.
        paint *= (.893+.133*hash(MODEL_MATRIX[3].xz*5.)) * (.66+.34*smoothstep(.0,.085,VERTEX.y));
    }
    if (foliage) {
        float breeze = sin(pos.x*1.1 + pos.z*.71 + TIME*1.22);
        VERTEX.x += breeze*.045*(smoothstep(1.5,6.,VERTEX.y)+.43*smoothstep(.12,.51,VERTEX.y));
        // Sky tint on up-facing leaves, cool shade beneath the crown.
        // Foliage instances are uniformly scaled and rotated around Y.
        float sky = smoothstep(-.64,.84,NORMAL.y);
        paint *= mix(vec3(.86,.925,.998),vec3(1.064,1.028,.991),sky);
    }
}
void fragment(){
    vec3 base = paint;
    if (foliage){
        // Small broken patches of light follow the crown, independent of camera orientation.
        vec2 uv = vec2(pos.x+pos.z*.61,pos.y+pos.z*.81-pos.x*.36);
        vec2 a = uv*vec2(6.,10.);
        float footprint = length(fwidth(a));
        // Resolve sub-pixel leaf flecks to their mean, keeping nearby texture.
        float leaf = .205;
        if (footprint < 1.4) {
            a.x += 1.6*hash(vec2(floor(a.y),1.0));
            a.y += .55*hash(vec2(floor(a.x),0.0));
            float fleck = hash(floor(a))*(1.-smoothstep(.21,.50,length(fract(a)-.5)));
            leaf = mix(fleck,.205,smoothstep(.55,1.4,footprint));
        }
        float dapple = .91+.16*leaf+.085*mix(hash(floor(uv*3.)),.5,smoothstep(1.4,3.8,footprint));
        base *= dapple;
        base = mix(base,vec3(.25,.44,.35),.105);
    } else {
        vec2 grain_uv = (pos.xz+pos.y)*18.;
        float grain = mix(hash(floor(grain_uv)),.5,smoothstep(.6,1.8,length(fwidth(grain_uv))));
        base *= .959+.055*grain;
    }
    ALBEDO = base*(1.-min(.91,lit_glass));
    EMISSION = vec3(1.26,.78,.30)*lit_glass + lantern_light(ALBEDO,INV_VIEW_MATRIX,VERTEX,NORMAL);
    ROUGHNESS=1.;
}
