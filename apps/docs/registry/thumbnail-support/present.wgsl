// Shows one or two pictures of a registry item in a thumbnail: pixels left of `split` come from
// `left`, the others from `right`, with an optional divider line on the seam (black unless `dividerGrey` says otherwise). Every colour is linear radiance:
// it is clamped to 0..1 and, when the output is a plain `rgba8unorm` target, encoded as sRGB here.
// Reading an `-srgb` or `rgba16float` picture with textureLoad gives its linear value.

struct Settings {
  // First column taken from `right`; the picture width for a single picture.
  split: f32,
  // 1: the output is `rgba8unorm`, write sRGB-encoded bytes; 0: the output encodes on write.
  encode: f32,
  // Width of the divider on the seam, in pixels; 0 for none.
  divider: f32,
  // Grey of the divider as a display value (what is seen on screen), 0 black to 1 white.
  dividerGrey: f32,
}

@group(0) @binding(0) var<uniform> settings: Settings;
@group(0) @binding(1) var left: texture_2d<f32>;
@group(0) @binding(2) var right: texture_2d<f32>;

fn srgbEncode(linear: vec3f) -> vec3f {
  let c = saturate(linear);
  return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}

fn srgbDecode(display: f32) -> f32 {
  return select(pow((display + 0.055) / 1.055, 2.4), display / 12.92, display <= 0.04045);
}

@fragment
fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let pixel = vec2i(position.xy);
  var color = textureLoad(left, pixel, 0).rgb;
  if (position.x >= settings.split) {
    color = textureLoad(right, pixel, 0).rgb;
  }
  if (settings.encode > 0.5) {
    color = srgbEncode(color);
  }
  if (abs(position.x - settings.split) < 0.5 * settings.divider) {
    // A display value: written as it is to an encoding-free output, decoded for one that encodes.
    color = vec3f(select(srgbDecode(settings.dividerGrey), settings.dividerGrey, settings.encode > 0.5));
  }
  return vec4f(saturate(color), 1.0);
}
