shader_type spatial;
render_mode cull_disabled, diffuse_lambert_wrap, specular_disabled;

uniform int district = 0;
varying vec3 world_pos;
varying float height;

float hash(vec2 p) {
    vec3 a = fract(p.xyx * vec3(.1031,.1030,.0973));
    a += dot(a, a.yzx + 33.33);
    return fract((a.x + a.y)*a.z);
}

#include "walk_inlays.gdshaderinc"
#include "meadow_ground.gdshaderinc"

float grain(vec2 p) {
    vec2 i=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
               mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
}

void vertex() {
    world_pos=(MODEL_MATRIX*vec4(VERTEX,1.)).xyz;
    height=VERTEX.y;
}

void fragment() {
    vec2 p=world_pos.xz;
    float large=grain(p*.31);
    float speck=grain(p*2.1);
    float pixel=length(fwidth(p));
    float dust=ground_grain(hash(floor(p*23.)),23.*pixel);
    float grain_diff=(speck-.5)*.34+(large-.5)*.48;
    float trail=UV.x+grain_diff*.135;
    float feature=UV.y+grain_diff;
    float water=1.-smoothstep(-.4,.58,feature);
    vec3 base;
    vec3 lane_info=road_data(p);
    float primary=lane_info.x;
    float detail=1.-smoothstep(.079,.36,pixel);
    float aa=clamp(pixel*.36,.008,.106);
    vec3 path;
    vec3 edge_light=vec3(0.);
    vec3 glow=vec3(0.);
    if (district==0) {
        float crag=smoothstep(3.,10.,height+large*3.)*(1.-smoothstep(11.,18.,height));
        base=mix(vec3(.55,.674,.79),vec3(.88,.91,.96),large);
        base=mix(base,vec3(.33,.43,.59),crag*.84);
        vec3 ice=mix(vec3(.46,.86,.93),vec3(.17,.6,.78),smoothstep(.0,4.,-feature));
        float glint=sin(p.x*5.+p.y*2.-TIME+grain_diff*5.);
        base=mix(base,ice+vec3(.12)*smoothstep(.8,1.,glint)*speck,water);
        // Weathered larch, staggered ends and small paired iron pegs.
        vec2 q=mat2(vec2(.9487,.3162),vec2(-.3162,.9487))*p;
        vec2 boards=q/vec2(2.73,.436);
        boards.x+=.47*mod(floor(boards.y),2.);
        vec2 edge=(.5-abs(fract(boards)-.5))*vec2(2.73,.436);
        float bolt=length(vec2(edge.x-.103,edge.y-.095));
        float wood=ground_grain(grain(vec2(q.x*.96,q.y*23.+.85*speck)),23.*pixel);
        vec3 larch=mix(vec3(.486,.315,.264),vec3(.866,.657,.459),.53*hash(floor(boards))+.20*large+.29*wood);
        larch*=mix(1.,joint_light(min(edge.x,edge.y),aa),detail);
        larch*=1.-.64*detail*(1.-smoothstep(.014,.033+aa,bolt));
        vec3 stones=cobbles(q,speck,pixel,vec3(.825,.823,.764),vec3(.38,.47,.549));
        path=edge_bands(mix(stones,larch,primary),trail,aa,vec3(.374,.252,.229),vec3(.73,.597,.40),primary);
        float drift=smoothstep(-.76,-.05,trail+grain_diff*.84-.16);
        path=mix(path,vec3(.822,.882,.949),drift);
        base=plant_edge(base,trail,speck,vec3(.389,.518,.681));
    } else if (district==1) {
        base=mix(vec3(.29,.27,.36),vec3(.55,.38,.37),large);
        base*=1.-.23*smoothstep(6.,13.,height);
        float current=grain(p*1.55+vec2(0.,TIME*.47+height*.4));
        float lava=1.-smoothstep(-.27,.41,feature+.26*current);
        float spill=1.-smoothstep(.1,1.45,feature);
        vec3 heat=mix(vec3(1.,.23,.018),vec3(1.,.8,.15),current*current);
        base=mix(base,vec3(.71,.16,.065),spill*.8);
        base=mix(base,heat,lava);
        glow=heat*lava*.68+vec3(.204,.035,.003)*spill;
        // Staggered hexagonal basalt blocks bordered by a copper lip.
        vec2 q=p*.95;
        vec2 h=vec2(1.,1.73205);
        vec2 col=mod(q,h)-h*.5;
        vec2 row=mod(q-h*.5,h)-h*.5;
        vec2 tile=dot(col,col)<dot(row,row) ? col : row;
        float gap=.5-max(abs(tile.x),dot(abs(tile),vec2(.5,.866025)));
        float tone=hash(floor((q-tile)*4.+.05));
        vec3 basalt=mix(vec3(.347,.286,.316),vec3(.728,.548,.451),.24*large+.7*tone);
        basalt*=mix(1.,joint_light(gap,aa),detail);
        vec3 cinder=cobbles(p,large,pixel,vec3(.839,.597,.416),vec3(.36,.28,.28));
        path=edge_bands(mix(cinder,basalt,primary),trail,aa,vec3(.279,.21,.239),vec3(.939,.553,.174),primary);
        edge_light=vec3(.636,.188,.017)*line_at(trail,-.35,.034,aa)*primary;
        edge_light+=vec3(.21,.045,.014)*(1.-smoothstep(.005,.019+aa,gap))*primary*detail;
        base=plant_edge(base,trail,speck,vec3(.207,.162,.195));
    } else {
        base=mix(vec3(.51,.63,.32),vec3(.76,.77,.38),large);
        base=turf_colour(base,p,speck,dust,pixel);
        base=mix(base,vec3(.28,.66,.7)+speck*.1,water);
        // Four stone fans per court, rotated to follow the monumental avenue.
        vec2 q=mat2(vec2(.7071,.7071),vec2(-.7071,.7071))*p*.327;
        vec2 v=fract(q)-.5;
        vec2 fan=abs(v);
        float r=length(fan);
        float band=floor(r*8.);
        float wedges=2.+band*2.;
        float phi=atan(fan.y,fan.x+.0001)*.63662*wedges;
        float ring=abs(fract(r*8.)-.5);
        float grout=max(ring,abs(fract(phi)-.5));
        // Let unresolved wedge boundaries merge into the average stone.
        float mosaic_detail=1.-smoothstep(.05,.225,pixel);
        float tone=mix(.5,hash(floor(q)+vec2(floor(phi),band)),mosaic_detail);
        vec3 mosaic=mix(vec3(.691,.455,.321),vec3(.985,.85,.616),.38+.47*tone+.14*speck);
        mosaic=mix(mosaic,vec3(.693,.36,.235),.46*line_at(r,.4375,.049,aa*.3));
        mosaic*=mix(1.,joint_light(.37*(.5-grout),aa),mosaic_detail);
        vec3 lane=cobbles(p,large,pixel,vec3(.992,.839,.613),vec3(.692,.531,.394));
        path=edge_bands(mix(lane,mosaic,primary),trail,aa,vec3(.517,.268,.199),vec3(.955,.759,.427),primary);
        base=plant_edge(base,trail,speck,vec3(.37,.379,.173));
    }
    float walk=1.-smoothstep(-.054,.109,trail);
    base=mix(base,path,walk);
    base*=(.87+speck*.116+dust*.064)*lane_info.y;
    ALBEDO=OUTPUT_IS_SRGB ? base : pow(max(base,vec3(0.)),vec3(2.2));
    EMISSION=mix(glow,edge_light,walk)+lamp_light(ALBEDO,lane_info.z)+lantern_light(ALBEDO,INV_VIEW_MATRIX,VERTEX,NORMAL);
    ROUGHNESS=1.;
}
