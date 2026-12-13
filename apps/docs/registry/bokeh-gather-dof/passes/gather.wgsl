import { bokehGatherDofDistance } from "../bokeh-gather-dof.wgsl";
struct Field { sign: f32, blades: f32, area: f32, reach: i32 }
@group(0) @binding(0) var<uniform> field: Field;
@group(0) @binding(1) var packedLens: texture_2d<f32>;

@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let last = vec2i(textureDimensions(packedLens)) - 1;
  var sum = vec4f(0.0);
  for (var y = -field.reach; y <= field.reach; y++) {
    for (var x = -field.reach; x <= field.reach; x++) {
      let delta = vec2i(x,y) * 2;
      let d = bokehGatherDofDistance(vec2f(delta), field.blades);
      let base = vec2i(p.xy) * 2 - delta;
      // Do not average signed CoCs: a silhouette can bisect this footprint.
      for (var k = 0; k < 4; k++) {
        let xy = clamp(base + vec2i(k & 1, k >> 1), vec2i(0), last);
        let tap = textureLoad(packedLens, xy, 0);
        let r = tap.a * field.sign;
        if (r > 0.5) {
          let overlap = saturate(0.5 * (r + 1.0 - d));
          sum += vec4f(tap.rgb, 1.0) * (overlap / max(4.0, field.area * r * r));
        }
      }
    }
  }
  return vec4f(sum.rgb / max(sum.w, 1.0), saturate(sum.w));
}
