// Bloom, step 1: keep only what is brighter than the threshold, at a quarter of
// the scene's resolution. The scene target holds linear, premultiplied color.

struct Bloom {
  // One source texel, in UV.
  texel: vec2f,
  threshold: f32,
}

@group(0) @binding(0) var<uniform> bloom: Bloom;
@group(0) @binding(1) var source: texture_2d<f32>;
@group(0) @binding(2) var sourceSampler: sampler;

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  // Four bilinear taps cover the 4x4 block of source texels behind this pixel.
  var sum = vec3f(0.0);
  for (var i = 0; i < 4; i++) {
    let corner = vec2f(f32(i & 1) * 2.0 - 1.0, f32(i >> 1) * 2.0 - 1.0);
    sum += textureSampleLevel(source, sourceSampler, uv + corner * bloom.texel, 0.0).rgb;
  }
  let color = sum * 0.25;
  let peak = max(color.r, max(color.g, color.b));
  let excess = max(peak - bloom.threshold, 0.0);
  return vec4f(color * (excess / max(peak, 0.0001)), 1.0);
}
