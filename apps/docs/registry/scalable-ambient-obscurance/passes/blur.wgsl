import { scalableAmbientWeight } from "../obscurance.wgsl";
struct Filter { axis: vec2i, edge: f32 }
@group(0) @binding(0) var image: texture_2d<f32>;
@group(0) @binding(1) var<uniform> settings: Filter;
@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let p = vec2i(pixel.xy);
  let last = vec2i(textureDimensions(image)) - 1;
  let center = textureLoad(image, p, 0).rg;
  if (center.y == 0.0) { return vec4f(1, 0, 0, 1); }
  var total = vec2f(0.0);
  for (var i = -3; i <= 3; i++) {
    let xy = clamp(p + i * settings.axis, vec2i(0), last);
    let sample = textureLoad(image, xy, 0).rg;
    total += vec2f(sample.x, 1.0) * scalableAmbientWeight(f32(i), sample.y - center.y, settings.edge);
  }
  return vec4f(total.x / total.y, center.y, 0, 1);
}
