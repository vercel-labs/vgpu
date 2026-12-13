// Image-based specular lighting by the split sum (Karis, "Real Shading in Unreal Engine 4", SIGGRAPH 2013
// course notes): the reflected light of an environment on a GGX surface, approximated as
//
//   integral L(l) f(v, l) nl dl  ~=  prefiltered(R, roughness) * (f0 A(nv, roughness) + B(nv, roughness))
//
// where `prefiltered` is the environment averaged over the GGX lobe around the reflection R (assuming
// N = V = R) and (A, B) is the "DFG" pair: the directional albedo of the specular with Schlick's Fresnel
// split as f0 (1 - Fc) + Fc, Fc = (1 - V.H)^5. Pure primitive module: functions only, no uniforms, no
// bindings, no entry points. The passes in `passes/` bake both tables.
//
// Conventions: `roughness` is perceptual (0..1), alpha = roughness^2 as in ggx-microfacet-brdf. The GGX
// terms (visibility, G1, D) and the visible-normal sampling come from ggx-microfacet-brdf and
// ggx-vndf-sampling. The local frame is (tangent, bitangent, normal); the DFG view is
// V = (sqrt(1 - nv^2), 0, nv). Environments are equirectangular as in sh-irradiance (y up).
//
//   A = (1 / N) sum (1 - Fc) G2(V, L) / G1(V),  B = (1 / N) sum Fc G2(V, L) / G1(V)
//       over H_i = ggxSampleVisibleNormal(V, alpha, u_i), L_i = reflect(-V, H_i), L_i.z > 0,
//       u_i = splitSumHammersley(i, N)
//   prefiltered(R) = sum L(l_i) nl_i / sum nl_i, N = V = R, l_i from the same sampling with V = N
//   specular = prefiltered * (f0 A + B)
import { ggxSmithG1, ggxVisibility } from "../ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl";
import { ggxSampleVisibleNormal } from "../ggx-vndf-sampling/ggx-vndf-sampling.wgsl";

// The i-th of n points of the Hammersley set: (i / n, the bits of i reversed as a fraction).
export fn splitSumHammersley(i: u32, n: u32) -> vec2f {
  return vec2f(f32(i) / f32(n), f32(reverseBits(i)) * 2.3283064365386963e-10);
}

// The DFG pair (A, B) at `nv` (cosine of the view, above 0) and perceptual `roughness`, estimated with
// `sampleCount` visible-normal samples. f0 A + B is the directional albedo of the GGX specular with
// Schlick's Fresnel. Hundreds of samples per call: bake it into a table (passes/dfg-table.wgsl).
// nv is clamped to 1e-4..1 and roughness to 0..1.
export fn splitSumDfg(nvIn: f32, roughnessIn: f32, sampleCount: u32) -> vec2f {
  let nv = clamp(nvIn, 1e-4, 1.0);
  let roughness = saturate(roughnessIn);
  let alpha = roughness * roughness;
  let v = vec3f(sqrt(max(0.0, 1.0 - nv * nv)), 0.0, nv);
  let g1 = ggxSmithG1(nv, alpha);
  var sum = vec2f(0.0);
  for (var i = 0u; i < sampleCount; i++) {
    let h = ggxSampleVisibleNormal(v, vec2f(alpha), splitSumHammersley(i, sampleCount));
    let vh = dot(v, h);
    let l = 2.0 * vh * h - v;
    if (l.z > 0.0) {
      let g2 = ggxVisibility(nv, l.z, alpha) * 4.0 * l.z * nv;
      let w = g2 / g1;
      let x = 1.0 - saturate(vh);
      let fc = x * x * x * x * x;
      sum += vec2f((1.0 - fc) * w, fc * w);
    }
  }
  return sum / f32(sampleCount);
}

// Where the DFG table is sampled for `nv` and `roughness`: (nv, roughness), clamped to 0..1. The table's
// texel centres sit at (i + 0.5) / size, so sample it with a linear, clamp-to-edge sampler (not a
// repeating one: at nv = 1 it would blend in the grazing column).
export fn splitSumDfgUv(nv: f32, roughness: f32) -> vec2f {
  return saturate(vec2f(nv, roughness));
}

// The specular light: the prefiltered radiance times f0 A + B.
export fn splitSumSpecular(prefiltered: vec3f, dfg: vec2f, f0: vec3f) -> vec3f {
  return prefiltered * (f0 * dfg.x + dfg.y);
}

// The mip level of the prefiltered environment for a perceptual roughness: level k holds roughness
// k / (levels - 1), so the level is roughness (levels - 1). Sample between levels with a linear filter.
export fn splitSumLevel(roughness: f32, levels: u32) -> f32 {
  return saturate(roughness) * f32(levels - 1u);
}

// A world-space frame whose third axis is `n` (unit), as columns (tangent, bitangent, n).
export fn splitSumFrame(n: vec3f) -> mat3x3f {
  let up = select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(n.y) > 0.999);
  let t = normalize(cross(up, n));
  return mat3x3f(t, cross(n, t), n);
}

// The solid angle of one texel of level 0 of an equirectangular map `size` texels wide and high, around
// `direction` (unit, y up): (2 pi / W) (pi / H) sin(theta), with sin(theta) kept above pi / (2 H), the
// mean of the rows at the poles. Equator texels cover pi / 2 times the average 4 pi / (W H); pole texels
// much less.
export fn splitSumTexelSolidAngle(direction: vec3f, size: vec2f) -> f32 {
  let sinTheta = max(sqrt(max(1.0 - direction.y * direction.y, 0.0)), 1.5707963267948966 / size.y);
  return 19.739208802178716 / (size.x * size.y) * sinTheta;
}

// The mip of the source environment to read for one prefilter sample (filtered importance sampling,
// Colbert and Krivanek, GPU Gems 3, chapter 20): half the log2 of the sample's solid angle over the
// solid angle of a level-0 texel where the sample lands (splitSumTexelSolidAngle), plus 1. `pdf` is the
// density of the light direction per steradian (D / 4 when N = V).
export fn splitSumSampleLevel(pdf: f32, sampleCount: u32, texelSolidAngle: f32) -> f32 {
  let sampleSolidAngle = 1.0 / (f32(sampleCount) * max(pdf, 1e-8));
  return max(0.5 * log2(sampleSolidAngle / max(texelSolidAngle, 1e-12)) + 1.0, 0.0);
}
