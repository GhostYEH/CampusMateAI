shader_type spatial;
render_mode cull_disabled, diffuse_lambert, specular_disabled;
// The terrain carries signed distance to the nearest path in UV.x.
uniform bool wild = false;
uniform bool mill = false;
uniform bool mineral = false;
uniform bool science = false;
varying vec2 ground;
float hash(vec2 p) {
    vec3 v = fract(p.xyx * vec3(.1031,.1030,.0973));
    v += dot(v, v.yzx + 33.33);
    return fract((v.x + v.y) * v.z);
}
float noise(vec2 p) {
    vec2 a = floor(p);
    vec2 b = smoothstep(vec2(0.0),vec2(1.0),fract(p));
    return mix(mix(hash(a),hash(a+vec2(1,0)),b.x),mix(hash(a+vec2(0,1)),hash(a+1.0),b.x),b.y);
}
#include "walk_inlays.gdshaderinc"
#include "meadow_ground.gdshaderinc"

vec3 compass_rose(vec3 floor_tint, vec2 local, float aa) {
    float r=length(local);
    vec3 brass=vec3(.93,.706,.367);
    vec3 teal=vec3(.222,.442,.45);
    vec3 inlay=mix(teal,vec3(.834,.776,.608),1.-smoothstep(1.31-aa,1.31+aa,r));
    float rings=line_at(r,1.23,.023,aa)+line_at(r,1.543,.038,aa)+line_at(r,.86,.037,aa);
    inlay=mix(inlay,brass,min(1.,rings));
    float angle=atan(local.y,local.x);
    float tick=1.-smoothstep(.02-aa,.032+aa,abs(sin(12.*angle))*.12);
    inlay=mix(inlay,brass,tick*line_at(r,1.415,.043,aa));
    // Two four-point diamonds of unequal length, split into lit and shaded halves.
    vec2 a=abs(local);
    vec2 b=abs(vec2(local.x+local.y,local.x-local.y)*.707107);
    float outer=min(max(a.x,a.y)+min(a.x,a.y)*3.86,
                    max(b.x,b.y)*1.47+min(b.x,b.y)*3.56);
    inlay=mix(inlay,teal,1.-smoothstep(1.15-aa*2.,1.15+aa*2.,outer));
    vec3 metal=mix(vec3(.725,.428,.211),vec3(1.,.86,.505),step(.0,sin(8.*angle)));
    inlay=mix(inlay,metal,1.-smoothstep(.97-aa*2.,.97+aa*2.,outer));
    inlay=mix(inlay,teal,1.-smoothstep(.242-aa,.242+aa,r));
    inlay=mix(inlay,brass,1.-smoothstep(.162-aa,.162+aa,r));
    return mix(floor_tint,inlay,1.-smoothstep(1.625-aa,1.625+aa,r));
}
vec3 paving(vec2 p,vec2 q,float primary,float d,float grain,float clumps,float pixel,float aa) {
    float detail=1.-smoothstep(.065,.34,pixel);
    vec3 slab;
    vec3 frame;
    vec3 trim;
    vec3 setts;
    if (mill) {
        // Baskets of three parallel, kiln-fired bricks with alternating grain.
        vec2 block=q*.934;
        vec2 course=fract(block);
        if (mod(floor(block.x)+floor(block.y),2.)>.5) course=course.yx;
        float id=floor(course.x*3.);
        float tone=hash(floor(block)+vec2(11.*id,0.));
        float gap=min(min(fract(3.*course.x),1.-fract(3.*course.x))/3.,min(course.y,1.-course.y));
        slab=mix(vec3(.63,.347,.263),vec3(.94,.691,.461),mix(.5,tone,detail)*.66+.29*clumps);
        slab*=mix(1.,joint_light(gap,aa),detail);
        frame=vec3(.479,.277,.226);
        trim=vec3(.954,.735,.401);
        setts=cobbles(q,clumps,pixel,vec3(.9,.74,.564),vec3(.56,.45,.388));
    } else if (science) {
        // Cut-corner porcelain, with glazed blue lozenges between octagons.
        vec2 uv=mat2(vec2(.94,.341),vec2(-.341,.94))*p*.859;
        vec2 h=abs(fract(uv)-.5);
        float corner=(.734-h.x-h.y)*.7071;
        float gap=min(abs(corner),box_gap(uv));
        slab=mix(vec3(.589,.735,.751),vec3(.878,.838,.743),.54*hash(floor(uv))+.35*clumps);
        vec3 glaze=mix(vec3(.398,.699,.695),vec3(.234,.507,.536),smoothstep(-.155,-.02,corner));
        slab=mix(glaze,slab,smoothstep(-aa,aa,corner));
        slab*=mix(1.,joint_light(gap,aa),detail);
        frame=vec3(.226,.51,.591);
        trim=vec3(.965,.818,.479);
        setts=cobbles(q,clumps,pixel,vec3(.896,.881,.755),vec3(.537,.657,.642));
    } else {
        vec2 uv=q/vec2(1.34,.814)+.015*grain;
        uv.x+=.5*mod(floor(uv.y),2.);
        vec2 h=.5-abs(fract(uv)-.5);
        float seam=min(1.34*h.x,.814*h.y);
        float tone=hash(floor(uv));
        slab=mix(vec3(.687,.606,.503),vec3(.979,.866,.685),.18+.58*tone+.23*clumps);
        slab*=mix(1.,joint_light(seam,aa),detail);
        frame=vec3(.274,.465,.435);
        trim=vec3(.947,.737,.393);
        if (length(p-vec2(3.9,97.2))<2.) {
            slab=compass_rose(slab,mat2(vec2(.81,-.586),vec2(.586,.81))*(p-vec2(3.9,97.2)),aa);
        }
        setts=cobbles(q,clumps,pixel,vec3(.91,.797,.623),vec3(.607,.493,.381));
    }
    slab=mix(setts,slab,primary)*(.96+.078*grain);
    return edge_bands(slab,d,aa,mix(vec3(.64,.5,.358),frame,.51+.49*primary),trim,primary);
}
void vertex() {
    ground = (MODEL_MATRIX*vec4(VERTEX,1.0)).xz;
}
void fragment() {
    vec2 p=ground;
    float pixel=length(fwidth(p));
    float grain=ground_grain(noise(p*14.),14.*pixel);
    float tuft=noise(p*2.4);
    float clumps=noise(p*.28)*.65+tuft*.24+grain*.11;
    float d=UV.x+(clumps-.5)*.079;
    vec3 lane_info=road_data(p);
    EMISSION=vec3(0.);
    float aa=clamp(pixel*.38,.008,.10);
    vec2 q=mat2(vec2(.808,-.589),vec2(.589,.808))*p;
    if (wild) {
        vec3 meadow = mix(vec3(.19,.39,.27),vec3(.63,.76,.32),.25+.74*clumps);
        ALBEDO = turf_colour(meadow,p,tuft,grain,pixel)*(.83+.21*noise(p*.13));
    } else if (mineral) {
        float band=noise(p*.62+vec2(UV.y*.35))+grain*.08;
        vec3 slate=mix(vec3(.12,.15,.28),vec3(.48,.45,.71),band);
        slate*=.88+.14*sin(2.4*UV.y+band*2.6)+.11*grain;
        float vein=1.-smoothstep(.005,.062,abs(band-.59));
        slate=mix(slate,vec3(.34,.74,.82),vein*.55);
        vec2 gems=vec2(q.x+.62*q.y,q.x-.62*q.y)*.92;
        float tint=hash(floor(gems));
        vec3 glass=mix(vec3(.315,.401,.629),vec3(.53,.757,.841),tint);
        float facet=1.-smoothstep(.004,.045+aa,box_gap(gems));
        glass=mix(glass,vec3(.562,.961,.93),facet*.8);
        glass=edge_bands(glass,d,aa,vec3(.246,.274,.511),vec3(.72,.97,.951),1.);
        ALBEDO=mix(glass,slate,smoothstep(-.094,.10,d))*lane_info.y;
        EMISSION=vec3(.02,.05,.078)*mix(facet,vein,smoothstep(-.06,.13,d));
    } else {
        vec3 grass=mix(vec3(.20,.47,.33),vec3(.72,.83,.32),clumps);
        if (mill) {
            grass = mix(vec3(.32,.45,.29),vec3(.77,.77,.33),clumps);
            vec3 shale = mix(vec3(.33,.27,.26),vec3(.81,.63,.45),.32*grain+.68*noise(p*.69));
            grass = mix(grass,shale,smoothstep(3.8,9.,UV.y+1.7*noise(p*.19)));
        }
        grass=turf_colour(grass,p,tuft,grain,pixel);
        vec3 land=plant_edge(grass,d,clumps,mill ? vec3(.41,.319,.229) : vec3(.246,.344,.171));
        // Beyond the existing blend edge the paving contribution is exactly zero.
        if (d < .11) {
            vec3 slab=paving(p,q,lane_info.x,d,grain,clumps,pixel,aa);
            land=mix(slab,land,smoothstep(-.036,.11,d));
        }
        ALBEDO=.89*mix(land,vec3(.82,.72,.50),smoothstep(.01,.12,-UV.y))*lane_info.y;
    }
    EMISSION+=lamp_light(ALBEDO,lane_info.z)+lantern_light(ALBEDO,INV_VIEW_MATRIX,VERTEX,NORMAL);
    ROUGHNESS=1.0;
}
