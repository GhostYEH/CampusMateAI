shader_type spatial;
render_mode world_vertex_coords, cull_disabled, diffuse_lambert, specular_disabled;
#include "river_lanterns.gdshaderinc"

global uniform vec4 garden_player;
uniform sampler2D soil : filter_linear, repeat_disable;
uniform vec4 bounds;
uniform vec2 reach;
uniform bool lush;
uniform vec3 grass_tint;
varying vec3 tint;

void vertex() {
    vec3 root = (MODEL_MATRIX*vec4(UV.x,0.,UV.y,1.)).xyz;
    vec3 blade = VERTEX-root;
    vec4 field = textureLod(soil,(root.xz-bounds.xy)*bounds.zw,0.);
    // Two non-sRGB bytes, little endian. Decoding is affine so bilinear
    // interpolation also works across the low byte's wrap to zero.
    root.y += dot(field.rg,vec2(255.,65280.))/512.-4.;
    float layer = UV2.x;
    float hue = UV2.y;
    float limit = layer == 1. ? reach.y : reach.x;
    float distance_to_eye = distance(CAMERA_POSITION_WORLD,root);
    float lod = 1.-smoothstep(limit*.67,limit-.4,distance_to_eye);
    float room = smoothstep(.13,.88,field.b);
    float meadow = field.a;
    float tall = smoothstep(.07,.83,meadow);
    float growth = (.69+.47*tall) * (lush ? 1.13 : .97);
    if (layer == 1.) growth *= smoothstep(.01,.54,meadow);
    if (layer>1.5) growth *= smoothstep(.30,.56,meadow-.15*hue);
    growth *= room*lod;
    // Collapse the whole tuft on paving or beyond the fade, before applying wind.
    VERTEX = root;
    tint = vec3(0.);
    if (growth>.012) {
        float stem = max(0.,blade.y);
        float gust = sin(dot(root.xz,vec2(.48,.32))+TIME*1.42);
        float flutter = sin(dot(root.xz,vec2(1.71,.86))+TIME*2.68);
        blade.xz += vec2(.95,.39)*(.093*gust+.049*flutter)*stem*stem*3.;
        vec3 delta = root-garden_player.xyz;
        float r2 = dot(delta.xz,delta.xz);
        if (r2 < .87) {
            float push = (1.-smoothstep(.03,.87,r2)) *
                         (1.-smoothstep(.52,1.09,abs(delta.y))) * garden_player.w;
            blade.xz += delta.xz*inversesqrt(r2+.042)*push*stem*.74;
            blade.y -= stem*.69*push;
        }
        float spread = min(1.16,growth*1.32);
        VERTEX += blade * vec3(spread,growth,spread);
        if (layer>2.5) {
            vec3 petal = hue<.24 ? vec3(.985,.718,.091) : (hue<.53 ? vec3(.735,.635,1.) : vec3(1.,.992,.854));
            tint = layer>3.5 ? vec3(1.,.566,.063) : petal;
        } else {
            float warm = .58*hue+.42*(1.-meadow);
            vec3 bottom = mix(vec3(.134,.322,.178),vec3(.317,.486,.163),warm);
            vec3 top = mix(vec3(.349,.705,.36),vec3(.798,.866,.325),warm);
            float light = smoothstep(.0,layer<.5 ? .28 : .43,stem);
            tint = mix(bottom,top,light)*grass_tint*(.91+.16*hue+.049*gust*light);
        }
    }
}

void fragment() {
    if (!FRONT_FACING) NORMAL = -NORMAL;
    ALBEDO = OUTPUT_IS_SRGB ? tint : pow(tint,vec3(2.2));
    EMISSION = lantern_light(ALBEDO,INV_VIEW_MATRIX,VERTEX,NORMAL);
    ROUGHNESS = 1.;
}
