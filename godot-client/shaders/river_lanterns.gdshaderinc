// xyz is the fixture position in metres. w is the fixture energy, faded
// near the range limit. river_light.w fades all four sources at dusk.
global uniform vec4 river_light;
global uniform vec4 river_lamp_0;
global uniform vec4 river_lamp_1;
global uniform vec4 river_lamp_2;
global uniform vec4 river_lamp_3;

float lamp_irradiance(vec4 source, vec3 point, vec3 normal) {
    vec3 ray = source.xyz - point;
    float d2 = dot(ray,ray);
    float r2 = d2 / (7.5 * 7.5);
    float falloff = max(1.0-r2*r2,0.0);
    // A warm, diffuse bounce fills the space between paired bridge lamps.
    // Soften the peak at the glass and keep the far side of a surface dark.
    float inv_dist = inversesqrt(d2+1.1);
    float facing = max(.0,.39+.61*dot(ray,normal)*inv_dist);
    return source.w * facing * inv_dist * falloff * falloff;
}

// Use the same shader throughout the day. No extra WebGL programs on the
// frame where the first lamp comes on, or when crossing a light boundary.
vec3 lantern_light(vec3 color, mat4 inv_view, vec3 vertex, vec3 normal) {
    if (river_light.w <= 0.0) return vec3(0.);
    vec3 point = (inv_view*vec4(vertex,1.)).xyz;
    vec3 n = mat3(inv_view)*normal;
    float intensity = lamp_irradiance(river_lamp_0,point,n)
                    + lamp_irradiance(river_lamp_1,point,n)
                    + lamp_irradiance(river_lamp_2,point,n)
                    + lamp_irradiance(river_lamp_3,point,n);
    return color * vec3(1.,.741,.408) * intensity * river_light.w;
}
