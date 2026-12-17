import { WarmCoolToneParams, warmCoolTone } from "./warm-cool-tone-shading.wgsl";

@group(0) @binding(0) var<uniform> params: WarmCoolToneParams;

@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let base = array(vec3f(1, 0, 0), vec3f(0), vec3f(1), vec3f(0.25, 0.75, 0.5));
  let nDotL = floor(p.x) / 32.0 - 1.0;
  return vec4f(warmCoolTone(nDotL, base[u32(p.y)], params), 1);
}
