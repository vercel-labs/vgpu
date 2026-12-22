// The colour and brightness of something that glows because it is hot: flames, embers, molten metal, stars.
// Planck's law, weighed by the eye's response (CIE 1931 in the multi-lobe form of Wyman, Sloan and Shirley
// 2013), in linear Rec. 709. Pure module: functions only. Fitted over 700 to 20000 kelvin.

// log2 of luminance, up to a constant. A Planck curve at 0.56 micrometres carries the steep part, so the
// fitted remainder is a cubic: within 0.005 stops of the integral.
fn blackbodyStops(kelvin: f32) -> f32 {
  let u = 1000.0 / clamp(kelvin, 250.0, 20000.0);
  let planck = 25.6924464 * u;
  return 37.3067 + u * (-1.16775 + u * (2.73713 - 0.371935 * u)) - planck * 1.44269504 - log2(1.0 - exp(-planck));
}

// How much brighter than at `reference` kelvin. It climbs steeply: 2000 K is 60 times 1500 K.
export fn blackbodyLuminance(kelvin: f32, reference: f32) -> f32 {
  return exp2(blackbodyStops(kelvin) - blackbodyStops(reference));
}

// Colour at luminance 1. The reddest glows lie outside Rec. 709: their blue is clipped at zero.
export fn blackbodyChroma(kelvin: f32) -> vec3f {
  let u = 1000.0 / clamp(kelvin, 700.0, 20000.0);
  let r = 0.655894 + u * (1.34422 + u * (9.5436 + u * (-14.415 + u * (11.3349 + u * (-5.14356 + 0.992025 * u)))));
  let g = 0.964125 + u * (0.72932 + u * (-4.62897 + u * (5.01236 + u * (-2.4297 + 0.479234 * u))));
  let b = 2.43773 + u * (-12.4403 + u * (24.9247 + u * (-25.2037 + u * (12.7431 - 2.55854 * u))));
  return max(vec3f(r, g, b), vec3f(0.0));
}

// Radiance relative to `reference` kelvin, which has luminance 1. Multiply by your exposure.
export fn blackbodyColor(kelvin: f32, reference: f32) -> vec3f {
  return blackbodyChroma(kelvin) * blackbodyLuminance(kelvin, reference);
}
