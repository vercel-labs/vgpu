struct Screen { size: vec2f, pad: vec2f }
@group(0) @binding(0) var<uniform> screen: Screen;
@group(0) @binding(1) var<storage,read> field: array<vec4f>;
fn dye(p: vec2u) -> f32 { return field[(p.y%256u)*256u+p.x%256u].z; }
@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = frag.xy/screen.size;
  let q = vec2f(uv.x,1.-uv.y)*vec2f(256,144)+vec2f(0,56);
  let p = vec2u(q);
  let t = fract(q);
  let a = mix(dye(p),dye(p+vec2u(1,0)),t.x);
  let b = mix(dye(p+vec2u(0,1)),dye(p+1u),t.x);
  let d = mix(a,b,t.y);
  let pigment = vec3f(0.003,0.004,0.02) + vec3f(0.82,0.035,0.32)*smoothstep(0.,0.24,d);
  return vec4f(mix(pigment,vec3f(1,0.93,0.59),smoothstep(0.2,0.62,d)),1);
}
