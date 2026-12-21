// The raw output of `fft-ocean`: the height (the y channel of the field) of one 256 x 256 field as
// grey. 0 (rest level) is mid grey, +range white (crests), -range black (troughs), with no
// normalisation per frame so the picture does not pump. The patch covers the shorter side of the
// output and repeats along the longer one (the field and its sampler repeat).

struct Settings {
  // Patches across the output: (width, height) / min(width, height).
  tiles: vec2f,
  // Unscaled height drawn as white; its negative is black.
  range: f32,
  // 1: the output is an `-srgb` format, which encodes on write, so the grey is decoded first.
  decode: f32,
}

@group(0) @binding(0) var<uniform> settings: Settings;
@group(0) @binding(1) var field: texture_2d<f32>;
@group(0) @binding(2) var fieldSampler: sampler;

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let height = textureSample(field, fieldSampler, uv * settings.tiles).y;
  // A display value: the same bytes in an `rgba8unorm` thumbnail and on a canvas.
  var grey = saturate(0.5 + 0.5 * height / settings.range);
  if (settings.decode > 0.5) {
    grey = select(pow((grey + 0.055) / 1.055, 2.4), grey / 12.92, grey <= 0.04045);
  }
  return vec4f(vec3f(grey), 1.0);
}
