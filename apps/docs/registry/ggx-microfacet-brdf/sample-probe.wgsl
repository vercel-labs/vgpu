// Entry shader of the GPU tests of `ggx-microfacet-brdf.wgsl` (gpu.test.ts, through probe.ts). Renders
// a 64 x 1 rgba32float target: texel i evaluates `batch.cases[i]`. `probe.mode` picks the function:
//   0: ggxDistribution(normal, light, alpha)            (light used as the half vector)
//   1: ggxVisibility(nv, nl, alpha)       2: ggxSmithG1(nv, alpha)
//   3: ggxSchlickFresnel(cosTheta, f0.x)  4: ggxSchlickFresnelRgb(cosTheta, f0)
//   5: ggxBurleyDiffuse(nv, nl, lh, roughness)
//   6: ggxSpecular(normal, view, light, alpha, f0)
//   7: ggxAnisotropicDistribution(light, alpha2)       (light used as the local half vector)
//   8: ggxAnisotropicVisibility(view, light, alpha2)   (local vectors)
//   9: ggxAlphaFromRoughness(roughness)
//  10: ggxAnisotropicSpecular(view, light, alpha2, f0)  (local vectors)
import {
  ggxAlphaFromRoughness,
  ggxAnisotropicDistribution,
  ggxAnisotropicSpecular,
  ggxAnisotropicVisibility,
  ggxBurleyDiffuse,
  ggxDistribution,
  ggxSchlickFresnel,
  ggxSchlickFresnelRgb,
  ggxSmithG1,
  ggxSpecular,
  ggxVisibility,
} from "./ggx-microfacet-brdf.wgsl";

struct Case {
  normal: vec3f, alpha: f32,
  view: vec3f, roughness: f32,
  light: vec3f, nv: f32,
  f0: vec3f, nl: f32,
  alpha2: vec2f, lh: f32, cosTheta: f32,
}
struct Batch { cases: array<Case, 64> }
struct Probe { mode: u32 }

@group(0) @binding(0) var<uniform> batch: Batch;
@group(0) @binding(1) var<uniform> probe: Probe;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let c = batch.cases[u32(floor(frag.x))];
  switch probe.mode {
    case 0u: { return vec4f(ggxDistribution(c.normal, c.light, c.alpha), 0.0, 0.0, 1.0); }
    case 1u: { return vec4f(ggxVisibility(c.nv, c.nl, c.alpha), 0.0, 0.0, 1.0); }
    case 2u: { return vec4f(ggxSmithG1(c.nv, c.alpha), 0.0, 0.0, 1.0); }
    case 3u: { return vec4f(ggxSchlickFresnel(c.cosTheta, c.f0.x), 0.0, 0.0, 1.0); }
    case 4u: { return vec4f(ggxSchlickFresnelRgb(c.cosTheta, c.f0), 1.0); }
    case 5u: { return vec4f(ggxBurleyDiffuse(c.nv, c.nl, c.lh, c.roughness), 0.0, 0.0, 1.0); }
    case 6u: { return vec4f(ggxSpecular(c.normal, c.view, c.light, c.alpha, c.f0), 1.0); }
    case 7u: { return vec4f(ggxAnisotropicDistribution(c.light, c.alpha2), 0.0, 0.0, 1.0); }
    case 8u: { return vec4f(ggxAnisotropicVisibility(c.view, c.light, c.alpha2), 0.0, 0.0, 1.0); }
    case 9u: { return vec4f(ggxAlphaFromRoughness(c.roughness), 0.0, 0.0, 1.0); }
    default: { return vec4f(ggxAnisotropicSpecular(c.view, c.light, c.alpha2, c.f0), 1.0); }
  }
}
