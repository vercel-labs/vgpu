import { jumpFloodNearest } from "../jump-flood.wgsl";

struct JumpFloodStride { k: i32 }
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<uniform> stride: JumpFloodStride;

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = floor(pos.xy);
  let size = vec2i(textureDimensions(src));
  var best = vec4f(-1.0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let q = vec2i(p) + stride.k * vec2i(x,y);
      if (all(q >= vec2i(0)) && all(q < size)) {
        let seed = textureLoad(src,q,0);
        best = vec4f(jumpFloodNearest(p,best.xy,seed.xy), jumpFloodNearest(p,best.zw,seed.zw));
      }
    }
  }
  return best;
}
