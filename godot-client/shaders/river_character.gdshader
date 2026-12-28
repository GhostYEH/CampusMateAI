shader_type spatial;
#include "river_lanterns.gdshaderinc"

uniform sampler2D skin : source_color, filter_linear_mipmap;
uniform vec4 tint : source_color = vec4(1.);
uniform float roughness = .95;
uniform float specular = .5;

void fragment() {
    ALBEDO = texture(skin,UV).rgb * tint.rgb;
    ROUGHNESS = roughness;
    SPECULAR = specular;
    EMISSION = lantern_light(ALBEDO,INV_VIEW_MATRIX,VERTEX,NORMAL);
}
