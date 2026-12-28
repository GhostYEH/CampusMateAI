shader_type sky;
uniform vec3 solar_dir = vec3(0.,1.,0.);
uniform vec3 atmosphere = vec3(1.,0.,0.); // daylight, twilight, stars
float hash(vec2 p) { return fract(sin(dot(p,vec2(41.17,63.73)))*1773.152); }
float noise(vec2 p) {
    vec2 a=floor(p);
    vec2 b=smoothstep(vec2(0.),vec2(1.),fract(p));
    return mix(mix(hash(a),hash(a+vec2(1,0)),b.x),mix(hash(a+vec2(0,1)),hash(a+1.),b.x),b.y);
}
void sky(){
    float y=EYEDIR.y;
    float day=atmosphere.x;
    float dusk=atmosphere.y;
    float night=atmosphere.z;
    float alignment=dot(EYEDIR,solar_dir);
    float west=smoothstep(-.55,.96,alignment);
    vec3 rim=mix(vec3(.245,.315,.51),vec3(.89,.956,1.),day);
    rim=mix(rim,mix(vec3(.925,.529,.526),vec3(1.,.782,.415),west),dusk);
    vec3 top=mix(vec3(.038,.073,.208),vec3(.175,.553,.902),day);
    top=mix(top,vec3(.362,.303,.589),dusk*.82);
    vec3 blue=mix(rim,top,smoothstep(-.05,.46,y));
    blue=mix(blue,top*.57,smoothstep(.45,1.,y)*.66);
    vec3 cloud_lit=mix(vec3(.19,.275,.465),vec3(1.,.993,.941),day);
    cloud_lit=mix(cloud_lit,mix(vec3(.93,.54,.58),vec3(1.,.81,.55),west),dusk);
    // A soft bank of cloud below the islands gives the horizon a floor.
    if (y < .055) {
        vec2 q = EYEDIR.xz*2.55/max(.078,.10-y);
        q.x += TIME*.009;
        float billow=noise(q)*.59+noise(q*2.75)*.28+noise(q*6.)*.13;
        vec3 depth=mix(top*.67+rim*.26,rim*.95,smoothstep(.34,.65,billow));
        blue=mix(depth,blue,smoothstep(-.35,.054,y));
    }
    if (y > .0) {
        // Stereographic sky coordinates keep stars fixed as the player turns.
        if (night > .0) {
            vec2 grid=EYEDIR.xz/(1.+y)*204.;
            float seed=hash(floor(grid));
            vec2 offset=fract(grid)-.22-.56*fract(seed*vec2(61.8,27.2));
            float star=1.-smoothstep(.018,.143,length(offset));
            float shine=.77+.23*sin(TIME*1.4+seed*830.);
            blue+=vec3(.87,.922,1.)*star*step(.93,seed)*shine*night*smoothstep(.02,.2,y);
        }
        // The projected disc and the key light share the same direction.
        float r2=max(0.,2.-2.*abs(alignment));
        float sun=step(.0,alignment);
        float halo=.22/(1.+r2*52.)+.37/(1.+r2*520.);
        float disc=1.-smoothstep(.00048,.00064,r2);
        vec3 rays=mix(vec3(.455,.661,1.),vec3(1.,.91,.62),sun);
        blue+=halo*rays*(.50+.5*sun);
        blue=mix(blue,mix(vec3(.935,.971,1.),vec3(1.5,1.36,.94),sun),disc);
        vec2 p=EYEDIR.xz*2.7/(y+.13);
        p.x+=TIME*.024;
        float cloud=noise(p)*.57+noise(p*2.5)*.27+noise(p*6.)*.12+noise(p*15.)*.04;
        float shadow=smoothstep(.58,.81,cloud);
        vec3 cloud_tint=mix(cloud_lit,top*.48+rim*.39,shadow*(.55+.38*dusk));
        cloud_tint+=rays*halo*(1.-shadow);
        float cover=smoothstep(.49,.64,cloud)*smoothstep(.0,.19,y)*(.87-.42*night);
        blue=mix(blue,cloud_tint,cover*(1.-.6*disc));
    }
    COLOR=blue;
}
