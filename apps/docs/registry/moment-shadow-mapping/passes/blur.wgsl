import { momentShadowEncode } from "../moments.wgsl";
struct Axis { horizontal: u32 }
@group(0) @binding(0) var image: texture_2d<f32>;
@group(0) @binding(1) var blurred: texture_storage_2d<rgba32float, write>;
@group(0) @binding(2) var<uniform> axis: Axis;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(blurred);
  if (any(id.xy >= size)) { return; }
  let weights = array<f32, 5>(1.0, 4.0, 6.0, 4.0, 1.0);
  let step = select(vec2i(0, 1), vec2i(1, 0), axis.horizontal != 0u);
  var sum = vec4f(0.0);
  for (var i = 0; i < 5; i++) {
    let p = clamp(vec2i(id.xy) + step * (i - 2), vec2i(0), vec2i(size) - 1);
    var value = textureLoad(image, p, 0);
    if (axis.horizontal != 0u) { value = momentShadowEncode(value.r); }
    sum += value * weights[i];
  }
  textureStore(blurred, id.xy, sum / 16.0);
}
