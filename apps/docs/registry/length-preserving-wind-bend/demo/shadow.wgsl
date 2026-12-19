import { Plant, swaying, lightClip } from "./wind.wgsl";
@group(0) @binding(0) var<uniform> weather: vec4f;
@vertex fn vs_main(v: Plant) -> @builtin(position) vec4f {
  return lightClip(swaying(v, weather));
}
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) f32 {
  return p.z;
}
