shader_type spatial;
render_mode diffuse_lambert_wrap, specular_disabled;

// The instance scale of each unit cube is the actual width, height and length in metres.
uniform bool masonry = false;
#include "river_lanterns.gdshaderinc"
varying float lantern;
varying vec2 deck_uv;
varying float half_width;
varying float deck;
varying vec3 tint;
float noise_tile(vec2 v) {
    vec3 a=fract(vec3(v.xyx)*vec3(.1031,.11369,.13787));
    a+=dot(a,a.yzx+19.19);
    return fract((a.x+a.y)*a.z);
}
void vertex() {
    vec3 span=vec3(length(MODEL_MATRIX[0].xyz),length(MODEL_MATRIX[1].xyz),length(MODEL_MATRIX[2].xyz));
    deck_uv=VERTEX.xz*span.xz;
    half_width=span.x*.5;
    deck=step(2.,span.x)*step(.99,NORMAL.y)*step(span.y,.22);
    tint = OUTPUT_IS_SRGB ? COLOR.rgb : pow(COLOR.rgb,vec3(2.2));
    lantern = (1.-COLOR.a)*river_light.w;
}
void fragment() {
    vec2 q=deck_uv;
    float aa=length(fwidth(q));
    vec3 paint=tint;
    if (deck>.5) {
        vec2 p=q/(masonry ? vec2(1.53,.88) : vec2(4.3,.54));
        p.x+=.5*mod(floor(p.y),2.);
        vec2 seam=abs(fract(p)-.5);
        float mortar=smoothstep(.462,.495,masonry ? max(seam.y,seam.x) : seam.y);
        float clarity=1.-smoothstep(.025,.22,aa);
        float tile=noise_tile(masonry?floor(p):vec2(floor(p.y),.5));
        float grain=noise_tile(floor(q*(masonry?vec2(22.):vec2(3.,34.))));
        paint*=.98+.18*tile+.084*(grain-.5)*clarity;
        paint*=1.-mortar*clarity*.35;
        float edge=half_width-abs(q.x);
        if (masonry) {
            paint=mix(paint,vec3(.73,.61,.425),1.-smoothstep(.22,.253,edge));
        } else {
            float nail=length(vec2(edge-.31,(fract(p.y)-.5)*.54));
            paint=mix(paint,vec3(.148,.135,.108),clarity*(1.-smoothstep(.034,.058,nail)));
        }
    }
    ALBEDO=paint;
    EMISSION=vec3(1.5,.99,.42)*lantern + lantern_light(ALBEDO,INV_VIEW_MATRIX,VERTEX,NORMAL);
    ROUGHNESS=.89;
}
