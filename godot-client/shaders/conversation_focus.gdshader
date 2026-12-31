shader_type canvas_item;
render_mode unshaded;

// Sample the scene before the dialogue draws. The speaker stays in focus,
// while the banks, subtitle baseline and reply side fall out of focus.
uniform sampler2D scene : hint_screen_texture, repeat_disable, filter_linear_mipmap;
uniform bool reading = false;
uniform bool portrait = false;
uniform float subtitle_y = .72;
uniform float reply_x = .73;

void fragment() {
    vec2 p = UV - vec2(.5,portrait ? .32 : .42);
    float edge = smoothstep(.12,.54,length(p * vec2(portrait ? .82 : 1.24,1.)));
    float foot = smoothstep(subtitle_y - .19,subtitle_y + .1,UV.y);
    float side = portrait ? smoothstep(.30,.49,UV.y)
        : smoothstep(reply_x - .09,reply_x + .015,UV.x) * smoothstep(.05,.2,UV.y);
    float top = 1. - smoothstep(0.,.19,UV.y);
    float blur = reading ? 4.4 : max(edge * 1.75, max(foot * 2.9, side * side * 2.6));
    vec3 colour = textureLod(scene, SCREEN_UV, blur).rgb;
    // Lift faces standing in the shade of a pavilion. Snow and sky stay
    // at their scene exposure, as do the out-of-focus parts of the view.
    float shadow = 1. - smoothstep(.10,.56,dot(colour,vec3(.2126,.7152,.0722)));
    colour += colour * .36 * shadow * (1. - smoothstep(0.,1.5,blur));
    float shade = max(max(.65 * top,.66 * side),.81 * foot);
    shade = reading ? (.63 + .12 * edge) : max(shade, .15 * edge);
    COLOR = vec4(mix(colour,vec3(.018,.035,.069),shade),1.);
}
