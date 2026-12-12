// The energy that single-scattering GGX loses at high roughness, put back as a second lobe (Kulla, Conty,
// "Revisiting Physically Based Shading at Imageworks", SIGGRAPH 2017 course). Pure primitive module:
// functions only, no uniforms, no bindings, no entry points.
//
// Conventions as in split-sum-ibl: perceptual roughness, alpha = roughness^2; E(mu) is the directional
// albedo of the single-scattering GGX specular with F = 1, which is A + B of split-sum-ibl's DFG pair;
// E_avg = 2 integral_0^1 E(mu) mu dmu.
//
//   f_ms(mu_o, mu_i) = (1 - E(mu_o)) (1 - E(mu_i)) / (pi (1 - E_avg))          (white, energy-preserving lobe)
//   F_avg            = 2 integral_0^1 F(mu) mu dmu = f0 + (1 - f0) / 21           (Schlick)
//   F_ms             = F_avg^2 E_avg / (1 - F_avg (1 - E_avg))                    (coloured multiple bounces)
//   integral f_ms cos dw_i = 1 - E(mu_o), so for image-based light:
//   specular = prefiltered (f0 A + B + F_ms (1 - E(mu_o)))
import { splitSumDfg } from "../split-sum-ibl/split-sum-ibl.wgsl";

// E(mu) from a DFG pair (A, B): the single-scattering albedo with F = 1.
export fn multiscatterSingleAlbedo(dfg: vec2f) -> f32 {
  return dfg.x + dfg.y;
}

// The cosine-weighted hemispherical average of Schlick's Fresnel: f0 + (1 - f0) / 21.
export fn multiscatterFresnelAverage(f0: vec3f) -> vec3f {
  return f0 + (1.0 - f0) / 21.0;
}

// The multiple-scattering lobe f_ms for the albedos seen from the view and the light, and E_avg. A BRDF
// value: multiply by multiscatterFresnel, nl and the light. 0 when E_avg is 1 (nothing is lost).
export fn multiscatterLobe(eOut: f32, eIn: f32, eAvg: f32) -> f32 {
  let lost = 1.0 - eAvg;
  return select(0.0, (1.0 - eOut) * (1.0 - eIn) / (3.141592653589793 * lost), lost > 1e-6);
}

// The colour of the multiple bounces, F_avg^2 E_avg / (1 - F_avg (1 - E_avg)).
export fn multiscatterFresnel(fAvg: vec3f, eAvg: f32) -> vec3f {
  return fAvg * fAvg * eAvg / (1.0 - fAvg * (1.0 - eAvg));
}

// The term to add to f0 A + B for image-based light: F_ms (1 - E(mu_o)). Multiply by the prefiltered
// radiance, as the single-scattering part is (the bounced light is assumed to come from the same lobe).
export fn multiscatterCompensation(dfg: vec2f, eAvg: f32, f0: vec3f) -> vec3f {
  return multiscatterFresnel(multiscatterFresnelAverage(f0), eAvg) * (1.0 - multiscatterSingleAlbedo(dfg));
}

// E_avg at a perceptual roughness by the midpoint rule over mu with `steps` points, each E(mu) from
// splitSumDfg with `sampleCount` samples. steps x sampleCount samples: bake it into a table.
export fn multiscatterAverageAlbedo(roughness: f32, steps: u32, sampleCount: u32) -> f32 {
  var sum = 0.0;
  for (var k = 0u; k < steps; k++) {
    let mu = (f32(k) + 0.5) / f32(steps);
    sum += multiscatterSingleAlbedo(splitSumDfg(mu, roughness, sampleCount)) * mu;
  }
  return 2.0 * sum / f32(steps);
}

// Entries of the E_avg table: values at roughness (i + 0.5) / 32.
export const MULTISCATTER_TABLE_SIZE: u32 = 32u;

// E_avg at 32 roughnesses, four per vec4 (entry i in values[i / 4][i % 4]): the layout of
// `multiscatterAverageAlbedoUniform` in TypeScript, the same in a uniform and a storage buffer.
export struct MultiscatterAverageAlbedo {
  values: array<vec4f, 8>,
}

// E_avg at a perceptual roughness from the table: linear between the entries at (i + 0.5) / 32, held at
// the first and last below and above them.
export fn multiscatterAverageAlbedoAt(table: MultiscatterAverageAlbedo, roughness: f32) -> f32 {
  let x = clamp(saturate(roughness) * 32.0 - 0.5, 0.0, 31.0);
  let i = u32(floor(x));
  let j = min(i + 1u, 31u);
  let a = table.values[i / 4u][i % 4u];
  let b = table.values[j / 4u][j % 4u];
  return mix(a, b, x - f32(i));
}

