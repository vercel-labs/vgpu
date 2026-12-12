// The picture of `oklab-color`'s page and card, in linear sRGB (the present pass encodes it).
//   Top: the sRGB gamut seen in Oklch. Hue runs across (h = -pi..pi, moving with time), lightness down
//   (L = 0.96 to 0.14); each pixel is the most saturated colour of that hue and lightness that sRGB can
//   show (bisection on the chroma). Every row has one lightness, whatever its hue.
//   Bottom: four gradients, each drawn twice: the top half mixed in linear sRGB (`mix`), the bottom half
//   in Oklab (`oklabMix`). In the left margin an outlined square marks the linear half, a filled square
//   the Oklab half.
import { linearSrgbFromOklab, oklabFromOklch, oklabMix } from "../oklab-color.wgsl";

struct Palette {
  size: vec2f,
  time: f32,
  _pad: f32,
}

@group(0) @binding(0) var<uniform> palette: Palette;

const PI: f32 = 3.141592653589793;
const BACKGROUND: vec3f = vec3f(0.006, 0.006, 0.007);

fn inGamut(rgb: vec3f) -> bool {
  return all(rgb >= vec3f(-1e-4)) && all(rgb <= vec3f(1.0 + 1e-4));
}

// The largest chroma at lightness `l` and hue `h` that stays inside the sRGB gamut.
fn maxChroma(l: f32, h: f32) -> f32 {
  var low = 0.0;
  var high = 0.4;
  for (var i = 0; i < 18; i++) {
    let c = 0.5 * (low + high);
    if (inGamut(linearSrgbFromOklab(oklabFromOklch(vec3f(l, c, h))))) {
      low = c;
    } else {
      high = c;
    }
  }
  return low;
}

// Linear sRGB of the gradient pairs (display colours decoded).
fn gradientEnds(index: u32) -> array<vec3f, 2> {
  switch index {
    case 0u: { return array<vec3f, 2>(vec3f(0.0, 0.0, 1.0), vec3f(1.0, 1.0, 1.0)); }
    case 1u: { return array<vec3f, 2>(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0)); }
    case 2u: { return array<vec3f, 2>(vec3f(0.006, 0.033, 0.25), vec3f(1.0, 0.85, 0.0)); }
    default: { return array<vec3f, 2>(vec3f(0.0, 0.0, 0.0), vec3f(1.0, 1.0, 1.0)); }
  }
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let margin = 0.035 * palette.size.y;
  let inner = palette.size - 2.0 * margin;
  let p = (frag.xy - margin) / inner;
  let split = 0.6;
  let gap = 0.03;
  // Strips: four pairs below the gamut, a fifth of a strip between pairs; each pair is the linear-sRGB
  // mix (top half) over the Oklab mix (bottom half), with a hairline between them.
  let q = (p.y - split - gap) / (1.0 - split - gap);
  let slot = q * 4.0;
  let index = u32(floor(slot));
  let local = fract(slot);
  let inStrips = p.y >= split + gap && p.y < 1.0 && local <= 0.82;
  let oklabHalf = local >= 0.42;
  // Marker in the left margin: an outlined square beside the linear mix, a filled one beside the Oklab mix.
  let markerSize = 0.3 * margin;
  let centre = vec2f(0.5 * margin, margin + inner.y * (split + gap + (f32(index) + select(0.2, 0.62, oklabHalf)) / 4.0 * (1.0 - split - gap)));
  let d = abs(frag.xy - centre);
  if (inStrips && local < 0.82 && max(d.x, d.y) < markerSize && abs(local - 0.41) > 0.03) {
    let ring = max(d.x, d.y) > markerSize - 1.5;
    return vec4f(select(BACKGROUND, vec3f(0.8), oklabHalf || ring), 1.0);
  }
  if (any(p < vec2f(0.0)) || any(p >= vec2f(1.0))) {
    return vec4f(BACKGROUND, 1.0);
  }
  if (p.y < split) {
    let hue = fract(p.x + palette.time * 0.02) * 2.0 * PI - PI;
    let l = mix(0.96, 0.14, p.y / split);
    let lch = vec3f(l, maxChroma(l, hue), hue);
    return vec4f(saturate(linearSrgbFromOklab(oklabFromOklch(lch))), 1.0);
  }
  if (!inStrips || abs(local - 0.41) < 0.012) {
    return vec4f(BACKGROUND, 1.0);
  }
  let ends = gradientEnds(index);
  let t = p.x;
  if (!oklabHalf) {
    return vec4f(saturate(mix(ends[0], ends[1], t)), 1.0);
  }
  return vec4f(saturate(oklabMix(ends[0], ends[1], t)), 1.0);
}
