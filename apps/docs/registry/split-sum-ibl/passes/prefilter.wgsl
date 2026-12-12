// One level of `split-sum-ibl`'s prefiltered environment: texel t of `destination` (an equirectangular
// mip level) holds sum L(l_i) nl_i / sum nl_i over `sampleCount` visible-normal samples around the
// texel's direction R, with N = V = R and alpha = roughness^2. Each sample reads the source mip chain at
// splitSumSampleLevel(D / 4, ...) with the solid angle of a level-0 texel where the sample lands
// (filtered importance sampling). Roughness 0 copies the source.
import { ggxDistribution } from "../../ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl";
import { ggxSampleVisibleNormal } from "../../ggx-vndf-sampling/ggx-vndf-sampling.wgsl";
import { shEquirectDirection, shEquirectUv } from "../../sh-irradiance/sh-irradiance.wgsl";
import { splitSumFrame, splitSumHammersley, splitSumSampleLevel, splitSumTexelSolidAngle } from "../split-sum-ibl.wgsl";

struct Prefilter {
  roughness: f32,
  sampleCount: u32,
  sourceWidth: f32,
  sourceHeight: f32,
}

@group(0) @binding(0) var<uniform> prefilter: Prefilter;
@group(0) @binding(1) var source: texture_2d<f32>;
@group(0) @binding(2) var linearSampler: sampler;
@group(0) @binding(3) var destination: texture_storage_2d<rgba16float, write>;

@compute @workgroup_size(8, 8)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(destination);
  if (any(id.xy >= size)) {
    return;
  }
  let r = shEquirectDirection((vec2f(id.xy) + 0.5) / vec2f(size));
  let alpha = prefilter.roughness * prefilter.roughness;
  if (alpha < 1e-4) {
    textureStore(destination, id.xy, vec4f(textureSampleLevel(source, linearSampler, shEquirectUv(r), 0.0).rgb, 1.0));
    return;
  }
  let frame = splitSumFrame(r);
  let up = vec3f(0.0, 0.0, 1.0);
  var sum = vec3f(0.0);
  var weight = 0.0;
  for (var i = 0u; i < prefilter.sampleCount; i++) {
    let h = ggxSampleVisibleNormal(up, vec2f(alpha), splitSumHammersley(i, prefilter.sampleCount));
    let l = 2.0 * h.z * h - up;
    if (l.z > 0.0) {
      let world = frame * l;
      let texel = splitSumTexelSolidAngle(world, vec2f(prefilter.sourceWidth, prefilter.sourceHeight));
      let level = splitSumSampleLevel(ggxDistribution(up, h, alpha) * 0.25, prefilter.sampleCount, texel);
      sum += textureSampleLevel(source, linearSampler, shEquirectUv(world), level).rgb * l.z;
      weight += l.z;
    }
  }
  textureStore(destination, id.xy, vec4f(sum / max(weight, 1e-8), 1.0));
}
