// Entry shader of the final mix (fullscreen effect): output = mix(scene, bloom * scale, intensity).
// `bloom` is level 0 (up[0], half the size of `scene`), sampled bilinearly; `scale` is 1 / levels,
// which turns up[0] into the normalized bloom image. Alpha is taken from `scene`.

struct CompositeParams {
  // Mix factor in [0, 1]; 0 returns `scene` unchanged.
  intensity: f32,
  // 1 / levels.
  scale: f32,
}

@group(0) @binding(0) var scene: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> params: CompositeParams;
@group(0) @binding(3) var bloom: texture_2d<f32>;

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let base = textureSampleLevel(scene, samp, uv, 0.0);
  let glow = textureSampleLevel(bloom, samp, uv, 0.0).rgb * params.scale;
  return vec4f(mix(base.rgb, glow, params.intensity), base.a);
}
