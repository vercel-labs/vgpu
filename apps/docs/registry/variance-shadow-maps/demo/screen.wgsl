import { varianceShadow } from "../variance-shadow-maps.wgsl";
@group(0) @binding(0) var image: texture_2d<f32>;
@group(0) @binding(1) var<uniform> view: vec4f;
fn sampleAt(p: vec2i) -> vec2f {
  return textureLoad(image,clamp(p,vec2i(0),vec2i(127)),0).xy;
}
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = (p.xy - 0.5 * view.xy) / view.y;
  let uv = vec2f(0.5) + vec2f(q.x + 0.26*q.y + 0.05*sin(view.z),q.y) * 0.79;
  let pos = 128.0*uv - 0.5;
  let i = vec2i(floor(pos));
  let f = fract(pos);
  let m = mix(mix(sampleAt(i), sampleAt(i+vec2i(1,0)), f.x),
              mix(sampleAt(i+vec2i(0,1)),sampleAt(i+1),f.x),f.y);
  let light = varianceShadow(m,0.975,0.00001,0.2);
  let palette = mix(vec3f(0.085,0.105,0.24),vec3f(1.0,0.79,0.44),light);
  return vec4f(palette,1.0);
}
