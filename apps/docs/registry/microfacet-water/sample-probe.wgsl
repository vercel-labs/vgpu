// Entry shader of the GPU tests of `microfacet-water.wgsl` (gpu.test.ts, microfacet-water.test.ts).
// Renders a 64 x 1 rgba32float target: texel i evaluates case `batch.cases[i]`. `probe.mode` picks
// the function whose result the texel holds:
//   0: microfacetWaterFresnel(dot(normal, view), shading.f0) in x
//   1: microfacetWaterReflect(normal, view)
//   2: microfacetWaterSunSpecular(shading, normal, view, sunDirection, sunLight)
//   3: microfacetWaterWater(shading, light, normal, view, height)
//   4: microfacetWaterColor(shading, light, normal, view, height, foam)
//   5: the members of `members` (an MicrofacetWater uniform), one texel each, in struct order:
//        texel 0: scatterColor, roughness   texel 1: foamColor, f0
//        texel 2: crestStrength, crestHeight, _pad0, _pad1
import {
  MicrofacetWater,
  MicrofacetWaterLight,
  microfacetWaterColor,
  microfacetWaterFresnel,
  microfacetWaterReflect,
  microfacetWaterSunSpecular,
  microfacetWaterWater,
} from "./microfacet-water.wgsl";

struct Case {
  normal: vec3f, height: f32,
  view: vec3f, foam: f32,
  sunDirection: vec3f, _pad0: f32,
  sunLight: vec3f, _pad1: f32,
  skyReflection: vec3f, _pad2: f32,
  skyAmbient: vec3f, _pad3: f32,
  shading: MicrofacetWater,
}
struct Batch { cases: array<Case, 64> }
struct Probe { mode: u32 }

@group(0) @binding(0) var<uniform> batch: Batch;
@group(0) @binding(1) var<uniform> probe: Probe;
@group(0) @binding(2) var<uniform> members: MicrofacetWater;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let index = u32(floor(frag.x));
  if (probe.mode == 5u) {
    if (index == 0u) {
      return vec4f(members.scatterColor, members.roughness);
    }
    if (index == 1u) {
      return vec4f(members.foamColor, members.f0);
    }
    return vec4f(members.crestStrength, members.crestHeight, members._pad0, members._pad1);
  }
  let c = batch.cases[index];
  let light = MicrofacetWaterLight(c.sunDirection, c.sunLight, c.skyReflection, c.skyAmbient);
  if (probe.mode == 0u) {
    return vec4f(microfacetWaterFresnel(dot(c.normal, c.view), c.shading.f0), 0.0, 0.0, 1.0);
  }
  if (probe.mode == 1u) {
    return vec4f(microfacetWaterReflect(c.normal, c.view), 1.0);
  }
  if (probe.mode == 2u) {
    return vec4f(microfacetWaterSunSpecular(c.shading, c.normal, c.view, c.sunDirection, c.sunLight), 1.0);
  }
  if (probe.mode == 3u) {
    return vec4f(microfacetWaterWater(c.shading, light, c.normal, c.view, c.height), 1.0);
  }
  return vec4f(microfacetWaterColor(c.shading, light, c.normal, c.view, c.height, c.foam), 1.0);
}
