import { parallelSplitShadowSelect, parallelSplitShadowBlend } from "./parallel-split-shadow-maps.wgsl";
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let s = parallelSplitShadowSelect(floor(p.x)/64.0,1.0,vec4f(4,8,16,30),u32(p.y)+1u);
  return vec4f(f32(s.index),f32(s.next),s.weight,parallelSplitShadowBlend(s,0.25,0.75));
}
