struct Screen { size: vec2f, cells: u32, pad: u32 }
@group(0) @binding(0) var<uniform> screen: Screen;
@group(0) @binding(1) var<storage,read> field: array<vec4f>;
fn dye(p: vec2u) -> f32 { return field[(p.y%screen.cells)*screen.cells+p.x%screen.cells].z; }
@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = frag.xy/screen.size;
  let q = vec2f(uv.x,0.5+(0.5-uv.y)*0.5625)*f32(screen.cells);
  let p = vec2u(q);
  let t = fract(q);
  let a = mix(dye(p),dye(p+vec2u(1,0)),t.x);
  let b = mix(dye(p+vec2u(0,1)),dye(p+1u),t.x);
  let d = mix(a,b,t.y);
  let pigment = vec3f(0.003,0.004,0.02) + vec3f(0.82,0.035,0.32)*smoothstep(0.,0.24,d);
  return vec4f(mix(pigment,vec3f(1,0.93,0.59),smoothstep(0.2,0.62,d)),1);
}
