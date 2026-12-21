// The Hosek-Wilkie clear sky: L. Hosek, A. Wilkie, "An Analytic Model for Full Spectral Sky-Dome
// Radiance", SIGGRAPH 2012, eq. 9, RGB version (linear sRGB primaries). The fitted coefficients are
// blended on the CPU (`hosekWilkieSkyState` in hosek-wilkie-sky.ts, from the authors' tables in
// hosek-wilkie-sky-data.ts); this file holds only the formula. No bindings.
//
//   F(theta, gamma) = (1 + A exp(B / (cos theta + 0.01)))
//                   * (C + D exp(E gamma) + F cos^2 gamma + G chi(H, gamma) + I sqrt(cos theta))
//   chi(H, gamma)   = (1 + cos^2 gamma) / (1 + H^2 - 2 H cos gamma)^(3/2)
//   L               = max(F(theta, gamma) * radiance, 0)   (the fit dips below 0 near the horizon at a low sun)
//
// theta: angle from the zenith (y up); gamma: angle to the sun. Directions are unit vectors from the viewer.

/** The model for one sun, turbidity and albedo: nine parameters and the radiance, per channel (176 bytes). */
export struct HosekWilkieSkyState {
  a: vec3f, _pad0: f32,
  b: vec3f, _pad1: f32,
  c: vec3f, _pad2: f32,
  d: vec3f, _pad3: f32,
  e: vec3f, _pad4: f32,
  f: vec3f, _pad5: f32,
  g: vec3f, _pad6: f32,
  h: vec3f, _pad7: f32,
  i: vec3f, _pad8: f32,
  radiance: vec3f, _pad9: f32,
  sunDirection: vec3f, _pad10: f32,
}

/** The anisotropic term chi(H, gamma) per channel: the glow around the sun. */
export fn hosekWilkieSkyChi(h: vec3f, cosGamma: f32) -> vec3f {
  return (1.0 + cosGamma * cosGamma) / pow(1.0 + h * h - 2.0 * h * cosGamma, vec3f(1.5));
}

/** F(theta, gamma) per channel; `cosTheta` is clamped to 0..1 (below the horizon counts as on it). */
export fn hosekWilkieSkyDistribution(state: HosekWilkieSkyState, cosTheta: f32, gamma: f32) -> vec3f {
  let c = saturate(cosTheta);
  let cosGamma = cos(gamma);
  let first = 1.0 + state.a * exp(state.b / (c + 0.01));
  let second = state.c + state.d * exp(state.e * gamma) + state.f * (cosGamma * cosGamma)
    + state.g * hosekWilkieSkyChi(state.h, cosGamma) + state.i * sqrt(c);
  return first * second;
}

/**
 * The radiance for angles in radians: `theta` from the zenith, `gamma` from the sun. Clamped at 0: the
 * fit dips below it near the horizon, away from a sun under 10 degrees.
 */
export fn hosekWilkieSkyRadianceAngles(state: HosekWilkieSkyState, theta: f32, gamma: f32) -> vec3f {
  return max(hosekWilkieSkyDistribution(state, cos(theta), gamma) * state.radiance, vec3f(0.0));
}

/** The angle between two unit vectors, accurate near 0 (where acos of the dot product is not). */
export fn hosekWilkieSkyAngle(a: vec3f, b: vec3f) -> f32 {
  return atan2(length(cross(a, b)), dot(a, b));
}

/** The sky's radiance from the unit `direction`, without a sun disc, clamped at 0. */
export fn hosekWilkieSkyRadiance(state: HosekWilkieSkyState, direction: vec3f) -> vec3f {
  let gamma = hosekWilkieSkyAngle(direction, state.sunDirection);
  return max(hosekWilkieSkyDistribution(state, direction.y, gamma) * state.radiance, vec3f(0.0));
}
