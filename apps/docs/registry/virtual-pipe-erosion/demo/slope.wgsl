struct View { size: vec2f }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage,read> state: array<vec4f>;
fn cell(p: vec2i) -> vec4f {
  let ij = clamp(p,vec2i(0),vec2i(63));
  return state[ij.y*64+ij.x];
}
fn sampleSlope(p: vec2f) -> vec4f {
  let i = vec2i(floor(p));
  let t = fract(p);
  return mix(mix(cell(i),cell(i+vec2i(1,0)),t.x),mix(cell(i+vec2i(0,1)),cell(i+1),t.x),t.y);
}
@fragment
fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = (pos.xy-0.5*view.size)/view.size.x;
  let p = vec2f(32,12) + mat2x2f(10,21,-21,10)*uv;
  let c = sampleSlope(p);
  let gradient = vec2f(sampleSlope(p+vec2f(0.5,0)).x-sampleSlope(p-vec2f(0.5,0)).x,
    sampleSlope(p+vec2f(0,0.5)).x-sampleSlope(p-vec2f(0,0.5)).x);
  let sun = saturate(dot(normalize(vec3f(gradient*6,1)), normalize(vec3f(-1,0.4,0.8))));
  let contour = smoothstep(0.0,0.09,abs(fract(c.x*5.0)-0.5));
  let bed = mix(vec3f(0.43,0.18,0.12),vec3f(1,0.8,0.56),sun)*(0.52+0.48*contour);
  let cut = max(0.0,7.0-0.1*p.y-c.x);
  let river = mix(vec3f(0.19,0.82,0.82),vec3f(0.01,0.09,0.19),smoothstep(0.0,0.9,cut));
  return vec4f(mix(bed,river,smoothstep(0.0,0.18,cut)),1.0);
}
