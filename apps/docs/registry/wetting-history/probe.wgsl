import { wettingHistoryCoverage, wettingHistoryUnpack, wettingHistoryPack } from "./wetting-history.wgsl";
@group(0) @binding(0) var marks: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let sample = textureLoad(marks, vec2i(frag.xy), 0);
  if (frag.x < 1.0) { return wettingHistoryPack(vec2f(1.00123, -1.00123)); }
  let h = wettingHistoryUnpack(sample);
  return vec4f(h, wettingHistoryCoverage(h, frag.x / 8.0 - 2.0, 0.16));
}
