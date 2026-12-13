import { perlinWorleyErode } from "../cloud.wgsl";
struct View { size: vec2f, time: f32 }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var base: texture_3d<f32>;
@group(0) @binding(2) var detail: texture_3d<f32>;
@group(0) @binding(3) var repeat: sampler;

@fragment
fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let p = vec3f(frag.xy * 0.78 / view.size.y, view.time * 0.037);
  let b = textureSampleLevel(base, repeat, p, 0.0);
  let w = textureSampleLevel(detail, repeat, p * 4.0, 0.0).rgb;
  let d = perlinWorleyErode(smoothstep(0.52,0.91,b.r), w);
  let low = mix(vec3f(0.009,0.018,0.093), vec3f(0.15,0.34,0.64), smoothstep(0.0,0.42,d));
  let high = mix(vec3f(0.83,0.55,0.51), vec3f(1.0,0.97,0.84), smoothstep(0.65,0.98,d));
  return vec4f(mix(low,high,smoothstep(0.34,0.8,d)),1.0);
}
