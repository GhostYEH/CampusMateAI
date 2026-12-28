shader_type spatial;
render_mode cull_disabled, diffuse_lambert_wrap, specular_disabled;
#include "river_lanterns.gdshaderinc"

// UVs inside [0,1] point into a 4x5 sheet. Negative X denotes branches
// and the inner, opaque foliage. Both share the same draw and depth buffer.
uniform sampler2D sprays : filter_linear_mipmap, repeat_disable;
uniform bool low_shrub = false;
uniform bool groundcover = false;
uniform bool canopy = false;
global uniform vec4 garden_player;
uniform bool rose = false;
varying vec3 paint;
varying vec2 canopy_ray;
const vec2 GRID = vec2(4., 5.);

float jitter(vec2 p) {
    vec3 v = fract(p.xyx * vec3(.1031,.1030,.0973));
    v += dot(v, v.yzx + 33.33);
    return fract((v.x + v.y) * v.z);
}

void vertex() {
    vec3 pos = (MODEL_MATRIX*vec4(VERTEX,1.)).xyz;
    vec2 base = MODEL_MATRIX[3].xz;
    float seed = jitter(base+.63);
    float shoot = step(-.1, UV.x);
    float leaf = max(shoot,1.-step(-1.5,UV.x));
    float tip = 1.-fract(UV.y*GRID.y);
    float tile_id = floor(UV.x*GRID.x)+4.*floor(UV.y*GRID.y);
    // Keep the outline unique at a fixed planting position, including across saves.
    if (low_shrub && shoot>.5) {
        vec2 slot = floor(UV*GRID);
        float tile = slot.x+4.*slot.y;
        vec2 local = fract(UV*GRID);
        if (!rose) {
            if (tile==9. && seed<.59) tile=seed<.25 ? 15. : 0.;
            if (tile==15. && seed>.24) tile=seed>.74 ? 9. : 1.;
            if (tile==8. && seed>.72) tile=1.;
        } else if (seed>.77 && tile==10.) {
            tile=15.;
        }
        tile_id = tile;
        UV = (vec2(mod(tile,4.),floor(tile*.25))+local)/GRID;
    }
    // Two travelling waves drive the branches and young tips independently.
    // The foot of the trunk and the buried ends of the leaf stems are pinned.
    float bend=smoothstep(.45,8.,VERTEX.y);
    float gust=sin(dot(pos.xz,vec2(.48,.32))+1.42*TIME);
    float sway=(gust+.39*sin(.93*TIME+pos.x*.23+pos.z*.85))*bend*.074;
    float rustle=sin(dot(pos.xz,vec2(1.71,.86))+TIME*2.68+pos.y*1.57);
    float spring=shoot*tip*tip*(.016*gust+.028*rustle)*smoothstep(.025,.48,VERTEX.y);
    // Shadow texels cannot resolve rapid sub-leaf flutter. The silhouette
    // follows the larger branch gust, while the visible tips keep both waves.
    if (IN_SHADOW_PASS && canopy) spring *= .2;
    if (groundcover || rose) {
        // Rotate the same passing gust back into each spray's local frame.
        // Cards on opposite sides of a path still bend in the same direction.
        float flower = max(step(17.,tile_id),rose && (tile_id==10. || tile_id==15.) ? 1. : 0.);
        float height = smoothstep(.018,rose ? 1.25 : .66,VERTEX.y);
        float tip_weight = tip*tip*shoot;
        float flex = height*(.32+.68*tip_weight)*mix(.063,.108,flower);
        float flutter = sin(TIME*4.2+dot(pos.xz,vec2(1.37,-.81))+tile_id+seed*2.1);
        vec3 drift = vec3(.95,0.,.39)*(gust+.39*rustle)*flex
                   + vec3(-.39,.32,.95)*(flutter*.22+rustle*.17)*flex*tip_weight;
        VERTEX += transpose(mat3(MODEL_MATRIX))*drift/max(.001,length(MODEL_MATRIX[1].xyz));
    } else {
        VERTEX.xz += vec2(.95,.39)*(sway+spring);
        VERTEX.y += .53*spring;
    }
    // Soft contact with bushes and herbs. Only young stems can move,
    // and the vertical falloff prevents a bridge crossing from bending plants below.
    if (!canopy && garden_player.w>.5) {
        vec3 delta = pos-garden_player.xyz;
        float r = dot(delta.xz,delta.xz);
        if (r<1.0 && abs(delta.y-.58)<1.27) {
            float bend_away = (1.-smoothstep(.012,1.,r)) * smoothstep(.015,.85,VERTEX.y);
            bend_away *= 1.-smoothstep(.74,1.27,abs(delta.y-.58));
            vec3 dir = vec3(delta.x,0.,delta.z)*inversesqrt(.045+r);
            VERTEX += (transpose(mat3(MODEL_MATRIX))*dir*.32-vec3(0.,.22,0.))*bend_away;
        }
    }
    if (IN_SHADOW_PASS && canopy) {
        // A common light-space coordinate through the layers of each crown.
        // Rays stay attached to the tree, including when a cascade moves.
        canopy_ray = (mat3(VIEW_MATRIX) * (mat3(MODEL_MATRIX) * VERTEX)).xy;
        canopy_ray += vec2(seed*13.,seed*7.);
    }
    paint = pow(max(COLOR.rgb,vec3(0.)),vec3(.47));
    float grade = smoothstep(-.78, .68, NORMAL.y);
    vec3 season=mix(vec3(.885,.985,1.076),vec3(1.093,1.014,.89),seed);
    vec3 sky=mix(vec3(.95,.982,1.032),vec3(1.028,1.026,.991),grade);
    paint *= mix(vec3(1.), season*sky, leaf);
    if (low_shrub) {
        paint *= mix(vec3(.51,.59,.68),vec3(1.),smoothstep(-.10,.58,VERTEX.y));
    }
}

void fragment() {
    vec3 base = paint;
    if (IN_SHADOW_PASS && canopy && abs(UV.x+1.)>.4) {
        // Let small shafts of sunlight through the solid core and overlapping
        // sprays. Branches (UV.x = -1) always block light.
        vec2 cell=canopy_ray*vec2(1.94,2.42);
        cell.x+=.44*floor(cell.y);
        float hole=jitter(floor(cell));
        vec2 d=fract(cell)-.5+.46*(fract(hole*vec2(7.54,19.28))-.5);
        float radius=.30*smoothstep(.31,.90,hole);
        if (dot(d,d)<radius*radius) discard;
    }
    if (UV.x>=-.1) {
        vec4 ink=texture(sprays,UV);
        if (ink.a<.425) discard;
        // The normals belong to the volume, not the two sides of a paper plane.
        if (!FRONT_FACING) NORMAL = -NORMAL;
        base *= ink.rgb*1.15;
    }
    ALBEDO = OUTPUT_IS_SRGB ? base : pow(max(base,vec3(.0)),vec3(2.2));
    EMISSION = lantern_light(ALBEDO,INV_VIEW_MATRIX,VERTEX,NORMAL);
    ROUGHNESS=1.;
}
