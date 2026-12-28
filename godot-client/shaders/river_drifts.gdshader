shader_type spatial;
render_mode cull_disabled, unshaded, fog_disabled, depth_draw_never;
uniform int weather = 0;
varying vec3 tint;
varying float opacity;
void vertex() {
    float i=float(INSTANCE_ID);
    float v=fract(i*.79143);
    float fall=(weather==1?1.55: .72) * (weather==2 || weather==4 ? -1. : 1.);
    vec3 p=MODEL_MATRIX[3].xyz;
    p.xz=CAMERA_POSITION_WORLD.xz + mod(p.xz-CAMERA_POSITION_WORLD.xz +vec2(19.+TIME*.48,19.),38.)-19.;
    p.y=CAMERA_POSITION_WORLD.y + mod(v*18.-TIME*fall*(.65+v*.5),18.)-9.;
    // Cross the boundary at zero opacity, including when the camera moves.
    vec3 margin=vec3(19.,9.,19.)-abs(p-CAMERA_POSITION_WORLD);
    float wrap_fade=smoothstep(0.,1.5,min(margin.x,min(margin.y,margin.z)));
    p.xz+=vec2(sin(TIME*1.5+i),cos(TIME*.78+i))*.55;
    vec4 view=VIEW_MATRIX*vec4(p,1.);
    float depth=-view.z;
    // Bound angular size at the edges of wide views too. A mote passing the
    // lens should never cover a patch of ground with a solid disc.
    float scale=(weather==1?.082:.115)*(.32+.68*v);
    float angular=scale*PROJECTION_MATRIX[1][1]/max(.1,depth);
    float ratio=angular/(weather==4?.022:.030);
    scale*=inversesqrt(1.+ratio*ratio);
    opacity=wrap_fade*smoothstep(1.2,4.2,depth)*.86;
    tint=weather==1?vec3(.94,.98,1.):(weather==2?vec3(1.,.46,.08):(weather==3?vec3(1.,.69,.18):(weather==4?vec3(.5,.83,1.):mix(vec3(1.,.73,.74),vec3(1.,.94,.63),v))));
    float a=i+TIME*(1.+v);
    vec2 q=VERTEX.xy*vec2(1.,weather==1?1.:.54+sin(a)*.25);
    vec2 b=mat2(vec2(cos(a),sin(a)),vec2(-sin(a),cos(a)))*q;
    POSITION=PROJECTION_MATRIX*(view+vec4(b*scale,0.,0.));
}
void fragment() {
    float r=length(UV-.5);
    float aa=clamp(.55*fwidth(r),.035,.20);
    float soft=1.-smoothstep(.40-aa,.47+aa,r);
    float glow=1.-smoothstep(.07,.50,r);
    ALBEDO=tint;
    ALPHA=opacity*soft*(weather==4 || weather==2 ? glow : 1.);
}
