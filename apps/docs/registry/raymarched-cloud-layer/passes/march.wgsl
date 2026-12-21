// Entry shader of the march pass (fullscreen effect into the view target, rgba16float, cleared to
// (0, 0, 0, 1)). Every texel is marched every frame: premultiplied in-scattered radiance in rgb,
// transmittance of the cloud layer in a. Extracted from apps/docs/registry/examples/atmosphere/clouds-march.wgsl
// with the example's temporal lattice, jitter, scene clip and aerial table left out (contract
// section 1). No depth texture is read.
import { SkyViewLut } from "../../sky-view-lut/sky-view-lut.wgsl";
import { RaymarchedCloudLayerLayer, RaymarchedCloudLayerRay, raymarchedCloudLayerMarch, raymarchedCloudLayerNoise } from "../raymarched-cloud-layer.wgsl";

@group(0) @binding(0) var<uniform> layer: RaymarchedCloudLayerLayer;
@group(0) @binding(1) var<uniform> ray: RaymarchedCloudLayerRay;
@group(0) @binding(2) var<uniform> sky: SkyViewLut;
@group(0) @binding(3) var shapeNoise: texture_3d<f32>;
@group(0) @binding(4) var detailNoise: texture_3d<f32>;
@group(0) @binding(5) var weatherMap: texture_2d<f32>;
@group(0) @binding(6) var curlNoise: texture_2d<f32>;
@group(0) @binding(7) var noiseSampler: sampler;
@group(0) @binding(8) var transmittance: texture_2d<f32>;
@group(0) @binding(9) var skyView: texture_2d<f32>;
@group(0) @binding(10) var skySampler: sampler;

@fragment
fn fs_main(@builtin(position) fragCoord: vec4f) -> @location(0) vec4f {
  let texel = vec2i(fragCoord.xy);
  // The texel's centre: row 0 at the top, NDC y up.
  let uv = (vec2f(texel) + 0.5) / ray.size;
  let dir = normalize(ray.rayForward + (uv.x * 2.0 - 1.0) * ray.rayRight + (1.0 - uv.y * 2.0) * ray.rayUp);
  return raymarchedCloudLayerMarch(
    layer, sky, shapeNoise, detailNoise, weatherMap, curlNoise, noiseSampler,
    transmittance, skyView, skySampler, ray.origin, dir, raymarchedCloudLayerNoise(texel),
  );
}
