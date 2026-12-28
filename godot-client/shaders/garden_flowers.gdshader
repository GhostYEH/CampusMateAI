shader_type spatial;
render_mode world_vertex_coords, cull_disabled, diffuse_lambert_wrap, specular_disabled;
#include "river_lanterns.gdshaderinc"
global uniform vec4 garden_player;

varying vec3 pigment;
varying float pollen;
// xy are the coordinates of each individual blade or petal. z selects
// the pigment pattern without allocating a second material or texture.
varying vec3 detail;

void vertex() {
    // The two levels in border_flowers.py share these stem coordinates.
    // UV.y also packs 0 = green, 1 = petal, 2 = heart, away from the root Z.
    float organ = floor(UV.y+.5);
    vec3 root = (MODEL_MATRIX*vec4(UV.x,0.,UV.y-organ,1.)).xyz;
    vec3 up = MODEL_MATRIX[1].xyz;
    float size = max(length(up),.001);
    up /= size;
    float h = max(0.,dot(VERTEX-root,up)/size);
    float seed = fract(dot(root.xz,vec2(.735,.562)) + UV.x*.817);
    float head = smoothstep(.0,.45,h);
    float gust = sin(dot(root.xz,vec2(.48,.32))+TIME*1.42);
    float wave = sin(dot(root.xz,vec2(-.29,.83))+TIME*.92);
    float rustle = sin(dot(root.xz,vec2(1.71,.86))+TIME*2.68+seed*.73);
    float nod = sin(TIME*4.2 + seed*6.283 + gust);
    // The wind field travels in world space even around curves in the road.
    vec2 slope = vec2(.95,.39)*(.153*gust+.048*rustle)
               + vec2(-.47,.92)*(.062*wave+.031*nod);
    vec3 delta = root-garden_player.xyz;
    float r2 = dot(delta.xz,delta.xz);
    float push = (1.-smoothstep(.014,.89,r2)) * garden_player.w
               * (1.-smoothstep(.45,1.1,abs(delta.y)));
    slope += delta.xz*inversesqrt(r2+.042)*.57*push;
    slope *= (.54+.46*head)*(.86+.22*seed);
    VERTEX.xz += slope*(h*size);
    VERTEX.y -= .48*dot(slope,slope)*h*size;
    detail = vec3(UV2,0.);
    if (organ==1.) {
        detail = vec3((COLOR.a-.5)*2.174,length(UV2)*7.15,1.)*step(.01,COLOR.a);
        // Curl in from the rim at dusk, leaving the flower centre attached.
        vec3 arm = mat3(MODEL_MATRIX)*vec3(UV2.x,0.,UV2.y);
        float cup = 1.-smoothstep(-.09,.46,river_light.y+.065*(seed-.5));
        float flick = sin(6.3*TIME+seed*6.28+dot(arm.xz,vec2(21.,-17.)));
        VERTEX -= .47*cup*arm;
        VERTEX += up*(length(arm)*(.44*cup+.054*flick)-dot(arm.xz,slope)*.54);
        NORMAL = normalize(NORMAL-arm*(1.9*cup/size));
    }
    // Small gradients between stems, cool shadow at soil level.
    vec3 c = pow(max(COLOR.rgb,vec3(0.)),vec3(.47));
    c *= mix(vec3(.936,.978,1.055),vec3(1.057,1.015,.904),seed);
    if (organ==0.) c *= mix(vec3(.58,.68,.74),vec3(1.03),smoothstep(.0,.39,h));
    pigment = OUTPUT_IS_SRGB ? c : pow(c,vec3(2.2));
    pollen = step(1.5,organ);
}

void fragment(){
    if (!FRONT_FACING) NORMAL = -NORMAL;
    vec3 base = pigment;
    float x = abs(detail.x);
    float t = detail.y;
    float footprint = max(fwidth(detail.x),fwidth(t));
    float resolve = 1.-smoothstep(.055,.29,footprint);
    if (detail.z>.5) {
        // Striations fan out from the throat. Fade narrow veins before they alias.
        float fan = x/(.52+.46*t);
        float streak = pow(.5+.5*cos(fan*15.+.78*sin(5.*t+fan*3.)),5.);
        float wash = smoothstep(.11,.52,t)*(1.-smoothstep(.64,1.1,t));
        float rim = smoothstep(.76,1.,x);
        base *= 1.-.064*streak*wash*resolve;
        base = mix(base,vec3(1.,.94,.78),(.115*rim+.10*(1.-smoothstep(.0,.09,x))*wash)*resolve);
    } else if (t>0. && pollen<.5) {
        float midrib = 1.-smoothstep(.012,.071,x);
        float secondary = 1.-smoothstep(.01,.088,abs(fract(5.4*t-.62*x)-.5));
        float line = (.26*midrib+.129*secondary*(1.-x))*smoothstep(.04,.32,t);
        base = mix(base,vec3(.83,.93,.46),line*resolve);
    }
    ALBEDO = base;
    EMISSION = base*(.075+.078*pollen)*(1.-river_light.w)
             + lantern_light(ALBEDO,INV_VIEW_MATRIX,VERTEX,NORMAL);
    ROUGHNESS = 1.;
}
