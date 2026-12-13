// A sheen lobe for cloth and velvet: the "Charlie" distribution of Estevez and Kulla ("Production Friendly
// Microfacet Sheen BRDF", the sheen supplemental of Kulla, Conty, SIGGRAPH 2017 course) with Smith
// masking. Pure primitive module: functions only, no uniforms, no bindings, no entry points.
//
// Conventions: unit vectors, view and light away from the surface; nh, nv, nl are cosines. `alpha` is the
// sheen roughness in (0, 1] (alpha = roughness^2 is the usual mapping), kept above 0.01.
//
//   D(h)     = (2 + 1 / alpha) sin(theta_h)^(1 / alpha) / (2 pi)
//   Lambda   = (1 / mu) integral max(0, w.m) D(m) dm - 1      (Smith, by projected area; computed by the
//                                                             item's table, not fitted)
//   Vis      = G2 / (4 nv nl), G2 = 1 / (1 + Lambda(nv) + Lambda(nl))
//   sheen    = D Vis, times the sheen colour, nl and the light
//   E(mu)    = integral sheen nl dw_l (the table's second channel); the base under the sheen keeps
//              1 - max(sheenColor) E(nv)
//
// The table (`createCharlieSheenTable` in charlie-sheen.ts) holds (Lambda, E) at uv = (mu, alpha); sample
// it with charlieSheenTableUv and a linear, clamped sampler.

const CHARLIE_SHEEN_PI: f32 = 3.141592653589793;

// The Charlie distribution D at the cosine `nh` between the normal and the half vector.
export fn charlieSheenDistribution(nh: f32, alpha: f32) -> f32 {
  let a = max(alpha, 0.01);
  let sin2 = max(1.0 - nh * nh, 0.0);
  return (2.0 + 1.0 / a) * pow(sin2, 0.5 / a) / (2.0 * CHARLIE_SHEEN_PI);
}

// The height-correlated Smith visibility G2 / (4 nv nl) from the two Lambda values (table channel r).
// Pass nv and nl clamped above 0.
export fn charlieSheenVisibility(nv: f32, nl: f32, lambdaView: f32, lambdaLight: f32) -> f32 {
  return 1.0 / ((1.0 + lambdaView + lambdaLight) * 4.0 * nv * nl);
}

// The sheen BRDF D Vis: multiply by the sheen colour, nl and the light.
export fn charlieSheen(nh: f32, nv: f32, nl: f32, alpha: f32, lambdaView: f32, lambdaLight: f32) -> f32 {
  return charlieSheenDistribution(nh, alpha) * charlieSheenVisibility(nv, nl, lambdaView, lambdaLight);
}

// Where the table is sampled for a cosine and alpha: (cosTheta, alpha), clamped to 0..1.
export fn charlieSheenTableUv(cosTheta: f32, alpha: f32) -> vec2f {
  return saturate(vec2f(cosTheta, alpha));
}

// How much of the base layer shows through the sheen: 1 - max(sheenColor) E(nv), E from the table's g.
export fn charlieSheenBaseScale(albedo: f32, sheenColor: vec3f) -> f32 {
  return 1.0 - max(sheenColor.r, max(sheenColor.g, sheenColor.b)) * albedo;
}
