export struct View { size:vec2f, scale:f32, first:vec4f, second:vec4f, goal:vec2f }
export fn eye()->vec3f{return vec3f(0,0.5,0.8660254);}
export fn up()->vec3f{return vec3f(0,0.8660254,-0.5);}
