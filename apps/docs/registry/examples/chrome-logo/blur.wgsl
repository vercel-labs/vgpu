// Separable gaussian over the red channel. Loads instead of filtered samples so
// it also runs on unfilterable r32float targets.
struct Params { dir: vec2f, sigma: f32 }
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var src: texture_2d<f32>;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let dims = vec2i(textureDimensions(src));
  let p = vec2i(uv * vec2f(dims));
  let dir = vec2i(params.dir);
  let radius = i32(ceil(params.sigma * 3.0));
  var sum = 0.0;
  var weight = 0.0;
  for (var i = -radius; i <= radius; i++) {
    let x = f32(i);
    let w = exp(-(x * x) / (2.0 * params.sigma * params.sigma));
    sum += textureLoad(src, clamp(p + dir * i, vec2i(0), dims - 1), 0).r * w;
    weight += w;
  }
  return vec4f(sum / weight, 0.0, 0.0, 1.0);
}
