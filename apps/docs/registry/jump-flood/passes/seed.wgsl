import { jumpFloodSeed } from "../jump-flood.wgsl";

@group(0) @binding(0) var mask: texture_2d<f32>;

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = floor(pos.xy);
  return jumpFloodSeed(p, textureLoad(mask,vec2i(p),0).r >= 0.5);
}
