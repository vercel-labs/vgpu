// Bloom, step 2: one direction of a separable Gaussian blur. Run horizontally,
// then vertically, twice, with a wider step the second time for a soft halo.

struct Blur {
  // Step between taps, in UV, along the blur direction.
  direction: vec2f,
}

@group(0) @binding(0) var<uniform> blur: Blur;
@group(0) @binding(1) var source: texture_2d<f32>;
@group(0) @binding(2) var sourceSampler: sampler;

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  // Nine-texel Gaussian as five bilinear taps.
  var color = textureSampleLevel(source, sourceSampler, uv, 0.0).rgb * 0.227027;
  let near = blur.direction * 1.384615;
  let far = blur.direction * 3.230769;
  color += textureSampleLevel(source, sourceSampler, uv + near, 0.0).rgb * 0.316216;
  color += textureSampleLevel(source, sourceSampler, uv - near, 0.0).rgb * 0.316216;
  color += textureSampleLevel(source, sourceSampler, uv + far, 0.0).rgb * 0.070270;
  color += textureSampleLevel(source, sourceSampler, uv - far, 0.0).rgb * 0.070270;
  return vec4f(color, 1.0);
}
