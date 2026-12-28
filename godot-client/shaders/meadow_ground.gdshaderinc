// Use the same half-metre field as the 3D grass. No camera threshold, so the
// colour and location of each patch remain stable on distant hills and at dusk.
uniform sampler2D meadow_soil : hint_default_black, filter_linear, repeat_disable;
uniform vec4 meadow_bounds = vec4(0.);

// A pixel spanning more than one noise cell should see the average, not
// a different random sample every time the camera takes a step.
float ground_grain(float value, float cells_per_pixel) {
    return mix(value,.5,smoothstep(.42,1.42,cells_per_pixel));
}

vec3 turf_colour(vec3 ground_tint, vec2 p, float clump, float grain, float pixel) {
    vec2 mask = texture(meadow_soil, (p-meadow_bounds.xy)*meadow_bounds.zw).ba;
    float cover = smoothstep(.06,.83,mask.x);
    float rich = smoothstep(.18,.88,mask.y+.27*(clump-.5));
    // Dark cool beds and tiny sunlit tufts between them. Fade the fine
    // marks as their projected footprint drops below one pixel.
    vec3 hue = mix(vec3(1.07,1.038,.954),vec3(.794,.924,1.034),rich);
    float specks = smoothstep(.58,.8,grain*.67+clump*.33);
    float grain_light = (specks-.14)*.16*(1.-smoothstep(.032,.14,pixel));
    return ground_tint * mix(vec3(1.),hue*(.932+.136*clump+grain_light),cover);
}
