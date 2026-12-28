shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled;
global uniform vec4 river_light;
global uniform vec4 garden_player;
varying vec3 ink;

void vertex() {
    vec3 home = MODEL_MATRIX[3].xyz;
    float seed = fract(dot(home.xz,vec2(.237,.583)));
    float phase = seed*6.283;
    float sun = smoothstep(.08,.32,river_light.y);
    float show = sun*(1.-smoothstep(15.,25.,distance(home,CAMERA_POSITION_WORLD)));
    vec3 body = VERTEX;
    if (show>.001) {
        vec3 delta = home-garden_player.xyz;
        float alert = garden_player.w*(1.-smoothstep(.4,2.45,dot(delta.xz,delta.xz)))
                   * (1.-smoothstep(.91,1.88,abs(delta.y)));
        float t = TIME*(1.11+.37*seed)+phase;
        float cruise = smoothstep(-.85,.15,sin(.49*t+phase));
        float fly = mix(cruise,1.,alert);
        float beat = TIME*(29.+5.*seed)+phase+.54*sin(t*3.);
        float stroke = mix(1.13+.083*sin(t*4.),.42+.86*sin(beat-.29*(1.-UV.y)),fly);
        if (abs(UV.x)>.5) {
            // Distinct hinges for each wing. The hindwing follows the forewing.
            body.y += abs(body.x)*sin(stroke);
            body.x *= cos(stroke);
        }
        float bank = .2*sin(2.*t)*fly;
        body.xy = mat2(vec2(cos(bank),sin(bank)),vec2(-sin(bank),cos(bank)))*body.xy;
        vec2 tangent = normalize(vec2(.69*cos(t),.56*cos(2.*t+.56)));
        body.xz = tangent*(-body.z)+vec2(-tangent.y,tangent.x)*body.x;
        body *= show;
        body.xz += vec2(.69*sin(t),.28*sin(2.*t+.56))*fly;
        body.xz += vec2(.095,.039)*sin(dot(home.xz,vec2(.48,.32))+TIME*1.42)*(1.-fly);
        body.y += fly*(.26+.16*sin(2.84*t)+.038*sin(beat-.79));
        body.y += alert*.46;
    } else {
        body = vec3(0.);
    }
    VERTEX = body;
    vec3 c = pow(max(COLOR.rgb,vec3(.0)),vec3(.46));
    if (seed<.49 && c.r>.73 && c.b<.44) {
        c = mix(vec3(.19,.39,.98),vec3(.42,1.,.98),c.g);
    }
    c *= .68+.39*sun;
    ink = OUTPUT_IS_SRGB ? c : pow(c,vec3(2.2));
}
void fragment() {
    ALBEDO=ink;
}
