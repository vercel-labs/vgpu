// The picture of `filmic-tone-curves`: five horizontal bands, top to bottom: no curve (clipped),
// Reinhard, extended Reinhard (white 16), Hable, PBR Neutral. Across a band the exposure rises from
// -6 to +6 stops around mid grey (0.18); down a band the hue turns, at equal luminance. Over each band
// a white line traces the curve itself: mid grey's display value at that exposure, 0 at the band's
// bottom, 1 at its top. Writes linear display values; the caller encodes them.
import {
  FILMIC_TONE_CURVES_HABLE_DEFAULT,
  filmicToneCurvesHable,
  filmicToneCurvesLuminance,
  filmicToneCurvesPbrNeutral,
  filmicToneCurvesReinhard,
  filmicToneCurvesReinhardExtended,
} from "../filmic-tone-curves.wgsl";

struct CurvesView { size: vec2f, time: f32, _pad0: f32 }

@group(0) @binding(0) var<uniform> view: CurvesView;

const BANDS: f32 = 5.0;
const STOPS: f32 = 6.0;

fn applyCurve(band: u32, color: vec3f) -> vec3f {
  switch (band) {
    case 0u: { return saturate(color); }
    case 1u: { return filmicToneCurvesReinhard(color); }
    case 2u: { return filmicToneCurvesReinhardExtended(color, 16.0); }
    case 3u: { return filmicToneCurvesHable(color, FILMIC_TONE_CURVES_HABLE_DEFAULT); }
    default: { return filmicToneCurvesPbrNeutral(color); }
  }
}

// A saturated hue at luminance 1.
fn hue(h: f32) -> vec3f {
  let c = 0.5 + 0.5 * cos(6.2831853 * (h + vec3f(0.0, 0.6667, 0.3333)));
  let saturated = c * c * c + 0.02;
  return saturated / filmicToneCurvesLuminance(saturated);
}

@fragment fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let uv = position.xy / view.size;
  let bandHeight = view.size.y / BANDS;
  let band = min(u32(floor(uv.y * BANDS)), 4u);
  // 0 at the top of the band, 1 at its bottom.
  let inBand = fract(uv.y * BANDS);
  let gap = 3.0 / bandHeight;
  let stops = mix(-STOPS, STOPS, uv.x);
  let exposure = 0.18 * exp2(stops);
  // Derivatives before any early return (uniform control flow).
  let mapped = applyCurve(band, vec3f(exposure)).x;
  let usable = 1.0 - 2.0 * gap;
  let slope = abs(dpdx(mapped)) * usable * bandHeight;
  if (inBand < gap) {
    return vec4f(0.0, 0.0, 0.0, 1.0);
  }
  let h = (inBand - gap) / (1.0 - gap) * 0.9 + view.time * 0.02;
  var color = applyCurve(band, hue(h) * exposure);

  // The curve: mid grey's display value at this exposure, drawn from the band's bottom (0) to top (1).
  let lineY = 1.0 - gap - mapped * usable;
  let distance = abs(inBand - lineY) * bandHeight;
  let line = 1.0 - smoothstep(1.0, 2.2, distance / sqrt(1.0 + slope * slope));
  // A soft dark halo under the line keeps it readable over bright colours.
  let halo = 1.0 - smoothstep(2.0, 6.0, distance);
  color = mix(color, color * 0.35, halo * 0.6);
  color = mix(color, vec3f(1.0), line);
  // The exposure of mid grey itself (0 stops) is marked by a thin tick at the band's bottom.
  if (abs(stops) * view.size.x / (2.0 * STOPS) < 1.0 && inBand > 1.0 - 4.0 * gap) {
    color = vec3f(1.0);
  }
  return vec4f(color, 1.0);
}
