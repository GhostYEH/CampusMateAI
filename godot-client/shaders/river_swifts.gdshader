shader_type spatial;
render_mode cull_disabled, unshaded;
void vertex(){
    float t=TIME*10.4+MODEL_MATRIX[3].z*.18;
    float y=sin(t)*(.28+.46*smoothstep(.18,.48,sin(TIME*1.4)));
    VERTEX.y+=y*abs(VERTEX.x);
}
void fragment(){ALBEDO=vec3(.144,.237,.271);}
