// Entry shader of the weather-map pass (compute, writes the 1024^2 rgba8unorm storage texture).
// Dispatch (128, 128, 1) of 8 x 8 workgroups. Extracted from apps/docs/registry/examples/atmosphere/
// weather-map.wgsl; imports renamed only, arithmetic unchanged.
import { raymarchedCloudLayerPerlinFbm, raymarchedCloudLayerRemap } from "../raymarched-cloud-layer.wgsl";

@group(0) @binding(0) var weatherMap: texture_storage_2d<rgba8unorm, write>;

const SIZE: f32 = 1024.0;

// Tileable weather: R = coverage, G = cloud type (0 stratus, 1 cumulus), B = wispiness.
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = (vec2f(id.xy) + 0.5) / SIZE;
  // Large fronts (2 cells) modulated by mid-scale cells (6 cells) so fields and gaps both exist.
  let fronts = raymarchedCloudLayerPerlinFbm(vec3f(p, 0.37), 2.0, 3) * 0.5 + 0.5;
  let cells = raymarchedCloudLayerPerlinFbm(vec3f(p + vec2f(0.5, 0.25), 0.91), 6.0, 4) * 0.5 + 0.5;
  let coverage = saturate(raymarchedCloudLayerRemap(mix(fronts, cells, 0.65), 0.38, 0.74, 0.0, 1.0));
  let cloudType = saturate(raymarchedCloudLayerRemap(raymarchedCloudLayerPerlinFbm(vec3f(p, 0.71), 2.0, 3) * 0.5 + 0.5, 0.35, 0.7, 0.0, 1.0));
  let wisps = saturate(raymarchedCloudLayerPerlinFbm(vec3f(p, 0.13), 8.0, 3) * 0.5 + 0.5);
  textureStore(weatherMap, id.xy, vec4f(coverage, cloudType, wisps, 1.0));
}
