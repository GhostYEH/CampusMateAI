shader_type spatial;
render_mode diffuse_lambert;
uniform bool mineral = false;
global uniform vec4 river_light;
varying vec2 surface;
varying vec3 world_pos;
void vertex(){
    vec4 wp = MODEL_MATRIX * vec4(VERTEX,1.);
    surface = wp.xz;
    world_pos = wp.xyz;
}
void fragment(){
    vec2 p = surface;
    float wave = sin(p.y*3.2+p.x*.36+sin(p.x*1.71+TIME*.87)+sin(p.y*3.7-p.x+TIME*.88)+TIME*.64);
    float phase = p.y*10.0 - p.x*.93+wave*2.8+sin(p.x*5.)+TIME*1.45;
    float glint = sin(phase);
    float shimmer = 1.-smoothstep(.7,3.1,fwidth(phase));
    float t = sin(p.x*.69+p.y*.54+wave*.65+TIME*.34);
    vec3 aqua = mix(vec3(.105,.40,.46),vec3(.34,.66,.64),.52+.12*t+.053*wave);
    // 视角与时间相关的天空反射：掠射角更亮，正上方更透。
    vec3 view_dir = normalize(CAMERA_POSITION_WORLD - world_pos);
    float fres = pow(1.0 - clamp(view_dir.y, 0.0, 1.0), 3.2);
    float skyline = smoothstep(.82,1.0,sin(p.y*1.15+p.x*.23+TIME*.21)*.5+.5);
    vec3 sky = mix(vec3(.30,.52,.58), vec3(.66,.79,.83), clamp(view_dir.y*.7+.35,0.,1.));
    sky += vec3(.045,.04,.032)*skyline*smoothstep(.2,.7,fres);
    vec3 body = mix(aqua, sky, clamp(fres*.62, 0., .72));
    float crest = smoothstep(.61,1.,wave)*smoothstep(.0,.7,t)*(1.0-fres*.45);
    body += vec3(.44,.42,.32)*mix(.14,smoothstep(.78,1.,glint),shimmer)*crest;
    // A narrow sunlit edge on the wave, broadening into sky at grazing angles.
    body += vec3(.055,.065,.056)*crest*shimmer;
    if (mineral) {
        body=mix(vec3(.14,.29,.53),vec3(.44,.87,1.),.21+.31*glint*shimmer+.21*t)+.35*body;
    }
    // Moving trail of reflected light. The low sun paints only the ripples
    // viewed towards it. The moon is on the opposite side of the sky.
    vec3 source = river_light.y >= 0. ? river_light.xyz : -river_light.xyz;
    float reflected = dot(reflect(-view_dir,normalize(vec3(.08*t,1.,.14*wave))),source);
    float sparkle = smoothstep(.77,1.,reflected)*mix(.15,1.,crest)*smoothstep(.0,.13,source.y);
    vec3 tint = mix(vec3(1.,.52,.22),vec3(1.,.964,.796),smoothstep(.015,.49,river_light.y));
    EMISSION = mix(tint,vec3(.40,.69,.95),river_light.w)*sparkle*.73;
    ALBEDO = body;
    ROUGHNESS = mix(.38, .17, fres);
    SPECULAR = mix(.21, .34, fres);
}
