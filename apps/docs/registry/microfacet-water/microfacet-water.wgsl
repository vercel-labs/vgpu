// Colour of deep open water at one point of its surface. Pure primitive module: structs and functions
// only; the entry shader declares the uniform, typed with `MicrofacetWater`, and builds an
// `MicrofacetWaterLight` per pixel.
//
// Conventions: y up, world space, unit vectors. `normal` points out of the water, `view` from the
// surface point towards the eye, `sunDirection` from the surface towards the sun. Radiance in,
// radiance out, linear, same scale as the inputs; no tone mapping, no exposure.
//
// Terms, with N = normal, V = view, L = sunDirection, H = normalize(V + L), a = roughness^2
// (Burley 2012 remapping), nv = max(dot(N, V), 1e-4), nl, nh, vh saturated dot products:
//   Fresnel     F(c) = f0 + (1 - f0)(1 - c)^5                                  (Schlick 1994)
//   GGX         D = a^2 / (pi (nh^2 (a^2 - 1) + 1)^2)                         (Walter et al. 2007)
//   Visibility  Vis = 0.5 / (nl sqrt(nv^2 (1 - a^2) + a^2) + nv sqrt(nl^2 (1 - a^2) + a^2))
//               (Heitz 2014 height-correlated G2 / (4 nl nv))
//   specular    = sunLight * D * Vis * F(vh) * nl
//   reflected   = F(nv) * skyReflection + specular
//   body        = scatterColor * (skyAmbient + sunLight * nl / pi)
//   crest       = scatterColor * sunLight * crestStrength * saturate(height / crestHeight)
//                 * saturate(dot(V, -L))^4 * (0.5 - 0.5 dot(N, L))^2
//   water       = reflected + (1 - F(nv)) * (body + crest)
//   colour      = mix(water, foamColor * (skyAmbient + sunLight * nl / pi), saturate(foam))
// The body and crest terms are this item's own approximation, not a paper's.

const MICROFACET_WATER_PI: f32 = 3.141592653589793;

export struct MicrofacetWater {
  // Colour of the light scattered back out of the water body, linear. Default (0.004, 0.016, 0.047).
  scatterColor: vec3f,
  // Perceptual roughness of the glitter, 0.08..1. Squared before use. Default 0.2.
  roughness: f32,
  // Colour of lit foam, linear. Default (0.85, 0.85, 0.85).
  foamColor: vec3f,
  // Reflectance at normal incidence. Default 0.02 (air-water).
  f0: f32,
  // Strength of the glow of wave tops lit from behind. Default 2.0.
  crestStrength: f32,
  // Height above rest, in metres, at which the crest glow is complete. Default 2.0.
  crestHeight: f32,
  _pad0: f32,
  _pad1: f32,
}

export struct MicrofacetWaterLight {
  // Unit direction from the surface towards the sun; may point below the horizon.
  sunDirection: vec3f,
  // Sun illuminance on a surface facing it.
  sunLight: vec3f,
  // Sky radiance, without the sun disc, from the direction `microfacetWaterReflect` returns.
  skyReflection: vec3f,
  // Sky irradiance on a horizontal surface divided by pi, without the sun.
  skyAmbient: vec3f,
}

export fn microfacetWaterFresnel(cosTheta: f32, f0: f32) -> f32 {
  let x = 1.0 - saturate(cosTheta);
  let x2 = x * x;
  return f0 + (1.0 - f0) * (x2 * x2 * x);
}

export fn microfacetWaterReflect(normal: vec3f, view: vec3f) -> vec3f {
  let r = reflect(-view, normal);
  // Never look below the horizon: a wave facing away would otherwise reflect the sea's underside.
  return select(r, normalize(vec3f(r.x, 0.02, r.z)), r.y < 0.02);
}

export fn microfacetWaterSunSpecular(
  shading: MicrofacetWater,
  normal: vec3f,
  view: vec3f,
  sunDirection: vec3f,
  sunLight: vec3f,
) -> vec3f {
  let a = shading.roughness * shading.roughness;
  let a2 = a * a;
  let sum = view + sunDirection;
  let sum2 = dot(sum, sum);
  let h = sum * inverseSqrt(max(sum2, 1e-8));
  let ndl = dot(normal, sunDirection);
  let ndh = dot(normal, h);
  let nv = max(dot(normal, view), 1e-4);
  let nl = saturate(ndl);
  let nh = saturate(ndh);
  let vh = saturate(dot(view, h));

  // nh^2 (a^2 - 1) + 1 = (1 - nh^2) + nh^2 a^2. For unit N and H, 1 - nh^2 = |N x H|^2, which
  // keeps its precision in f32 at the peak where 1 - nh^2 would cancel; nh = 0 when dot(N, H) <= 0.
  let c = cross(normal, h);
  let oneMinusNh2 = select(1.0, dot(c, c), ndh > 0.0);
  let d0 = oneMinusNh2 + nh * nh * a2;
  let distribution = a2 / (MICROFACET_WATER_PI * d0 * d0);

  let visibility = 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2));
  let fresnel = microfacetWaterFresnel(vh, shading.f0);
  let specular = sunLight * (distribution * visibility * fresnel * nl);
  return select(specular, vec3f(0.0), ndl <= 0.0 || sum2 < 1e-8);
}

// Roughness that includes waves too small to draw.
// `lostVariance` is a mean per-axis slope variance.
// GGX's alpha = roughness^2, and alpha^2 grows by the total (two-axis) slope variance of the waves
// no longer drawn (Tokuyoshi and Kaplanyan, "Improved Geometric Specular Antialiasing", 2019,
// without their cap):
//   result = min((roughness^4 + 2 * max(lostVariance, 0))^(1/4), max(roughness, 1))
// Never below `roughness`; at most 1, unless `roughness` is already above 1, which is returned
// unchanged. Two square roots instead of pow (pow is undefined for a negative base). With nothing
// lost (lostVariance <= 0) `roughness` itself is returned: sqrt(sqrt(r^4)) can be one f32 step away
// from r, which would make a shader that passes 0 differ, after rounding, from one that does not
// call this. Pass the result as `roughness` of a copy of the uniform:
// `var s = shading; s.roughness = filtered;`.
export fn microfacetWaterFilteredRoughness(roughness: f32, lostVariance: f32) -> f32 {
  let r2 = roughness * roughness;
  let a2 = r2 * r2 + 2.0 * max(lostVariance, 0.0);
  let filtered = min(sqrt(sqrt(a2)), max(roughness, 1.0));
  return select(filtered, roughness, lostVariance <= 0.0);
}

export fn microfacetWaterWater(
  shading: MicrofacetWater,
  light: MicrofacetWaterLight,
  normal: vec3f,
  view: vec3f,
  height: f32,
) -> vec3f {
  let l = light.sunDirection;
  let ndl = dot(normal, l);
  let nl = saturate(ndl);
  let fresnel = microfacetWaterFresnel(max(dot(normal, view), 1e-4), shading.f0);

  let specular = microfacetWaterSunSpecular(shading, normal, view, l, light.sunLight);
  let reflected = fresnel * light.skyReflection + specular;

  let body = shading.scatterColor * (light.skyAmbient + light.sunLight * (nl / MICROFACET_WATER_PI));
  // Glow of wave tops seen against the sun: 0 at and below rest level, 0 looking away from the
  // sun, largest on slopes facing away from it.
  let back = saturate(dot(view, -l));
  let back2 = back * back;
  let away = 0.5 - 0.5 * ndl;
  let crest = shading.scatterColor * light.sunLight
    * (shading.crestStrength * saturate(height / shading.crestHeight) * (back2 * back2) * (away * away));
  return reflected + (1.0 - fresnel) * (body + crest);
}

export fn microfacetWaterColor(
  shading: MicrofacetWater,
  light: MicrofacetWaterLight,
  normal: vec3f,
  view: vec3f,
  height: f32,
  foam: f32,
) -> vec3f {
  let water = microfacetWaterWater(shading, light, normal, view, height);
  let nl = saturate(dot(normal, light.sunDirection));
  let foamLit = shading.foamColor * (light.skyAmbient + light.sunLight * (nl / MICROFACET_WATER_PI));
  return mix(water, foamLit, saturate(foam));
}
