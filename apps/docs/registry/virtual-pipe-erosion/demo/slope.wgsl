struct View { size: vec2f }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage,read> state: array<vec4f>;
@group(0) @binding(2) var<storage,read> original: array<f32>;
fn cell(p: vec2i) -> vec2f {
  let ij = clamp(p,vec2i(0),vec2i(255));
  let i = ij.y*256+ij.x;
  return vec2f(state[i].x,original[i]-state[i].x);
}
fn sampleSlope(p: vec2f) -> vec2f {
  let i = vec2i(floor(p));
  let t = fract(p);
  return mix(mix(cell(i),cell(i+vec2i(1,0)),t.x),mix(cell(i+vec2i(0,1)),cell(i+1),t.x),t.y);
}
@fragment
fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2f(122,134) + mat2x2f(0.86,0.51,-0.51,0.86)*(pos.xy-0.5*view.size)*191.0/max(view.size.x,view.size.y);
  let c = sampleSlope(p);
  let e = vec2f(0.6,0);
  let dh = vec2f(sampleSlope(p+e).x-sampleSlope(p-e).x,sampleSlope(p+e.yx).x-sampleSlope(p-e.yx).x);
  let sun = saturate(dot(normalize(vec3f(2.0*dh,1)), normalize(vec3f(1,0.4,0.8))));
  let soil = mix(vec3f(0.57,0.31,0.18),vec3f(0.99,0.85,0.64),smoothstep(0.0,38.0,c.x));
  let cut = mix(vec3f(0.18,0.63,0.65),vec3f(0.01,0.10,0.2),smoothstep(0.55,1.6,c.y));
  return vec4f(mix(soil,mix(vec3f(0.29,0.19,0.14),soil,sun),0.8)*(1.0-smoothstep(0.24,0.58,c.y)) + cut*smoothstep(0.24,0.58,c.y),1.0);
}
