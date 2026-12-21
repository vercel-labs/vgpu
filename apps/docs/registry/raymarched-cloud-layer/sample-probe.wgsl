// Entry shader of the GPU test of the exported functions of `raymarched-cloud-layer.wgsl` (gpu.test.ts).
// One invocation per probe: invocation i answers `inputs[i]` and writes `outputs[i]`. An item holds
// two float vectors and one integer vector (integers go through `u` so no bit pattern is ever read as
// a float). `probe.mode` picks the function:
//    0 pcg3d(u.xyz) -> u.xyz
//    1 hashCell(cell = bitcast<vec3i>(u.xyz), period = i32(u.w)) -> f.xyz
//    2 noise(texel = bitcast<vec2i>(u.xy)) -> f.x
//    3 perlin3(f.xyz, period = g.x) -> f.x
//    4 worley3(f.xyz, period = g.x) -> f.x
//    5 perlinFbm(f.xyz, frequency = g.x, octaves = i32(u.x)) -> f.x
//    6 remap(f.x, f.y, f.z, f.w, g.x) -> f.x
//    7 heightGradient(f.x, f.y) -> f.x, and heightFraction(layer, g.x) -> g.x
//    8 octavePhases(f.x) -> f = phases 0..3, g.xy = phases 4..5
//    9 multiScatter(opticalDepth = f.y, octavePhases(cosine = f.x)) -> f.x
//   10 henyeyGreenstein(f.x, f.y) -> f.x
//   11 range(layer, origin = f.xyz, dir = g.xyz) -> (start, end, valid ? 1 : 0, 0)
//   12 density(layer, position = f.xyz, altitude = g.x, viewDistance = g.y, cheap = u.x != 0) -> f.x
//   13 lightOpticalDepth(layer, position = f.xyz, sun = g.xyz, viewDistance = f.w, noise = g.w) -> f.x
//   14 march(layer, sky, origin = f.xyz, dir = g.xyz, noise = f.w) -> f
//   15 weather(layer, xz = f.xy) -> f
//   16 over(cloud = f, behind = g.xyz) -> f.xyz, discVisibility(cloud = f) -> g.x
import { SkyViewLut } from "../sky-view-lut/sky-view-lut.wgsl";
import {
  RaymarchedCloudLayerLayer,
  raymarchedCloudLayerDensity,
  raymarchedCloudLayerDiscVisibility,
  raymarchedCloudLayerHashCell,
  raymarchedCloudLayerHeightFraction,
  raymarchedCloudLayerHeightGradient,
  raymarchedCloudLayerHenyeyGreenstein,
  raymarchedCloudLayerLightOpticalDepth,
  raymarchedCloudLayerMarch,
  raymarchedCloudLayerMultiScatter,
  raymarchedCloudLayerNoise,
  raymarchedCloudLayerOctavePhases,
  raymarchedCloudLayerOver,
  raymarchedCloudLayerPcg3d,
  raymarchedCloudLayerPerlin3,
  raymarchedCloudLayerPerlinFbm,
  raymarchedCloudLayerRange,
  raymarchedCloudLayerRemap,
  raymarchedCloudLayerWeather,
  raymarchedCloudLayerWorley3,
} from "./raymarched-cloud-layer.wgsl";

struct ProbeItem { f: vec4f, g: vec4f, u: vec4u }
struct Probe { mode: u32, count: u32, _pad0: u32, _pad1: u32 }

@group(0) @binding(0) var<uniform> layer: RaymarchedCloudLayerLayer;
@group(0) @binding(1) var<uniform> sky: SkyViewLut;
@group(0) @binding(2) var shapeNoise: texture_3d<f32>;
@group(0) @binding(3) var detailNoise: texture_3d<f32>;
@group(0) @binding(4) var weatherMap: texture_2d<f32>;
@group(0) @binding(5) var curlNoise: texture_2d<f32>;
@group(0) @binding(6) var noiseSampler: sampler;
@group(0) @binding(7) var transmittance: texture_2d<f32>;
@group(0) @binding(8) var skyView: texture_2d<f32>;
@group(0) @binding(9) var skySampler: sampler;
@group(0) @binding(10) var<uniform> probe: Probe;
@group(0) @binding(11) var<storage, read> inputs: array<ProbeItem>;
@group(0) @binding(12) var<storage, read_write> outputs: array<ProbeItem>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let index = id.x;
  if (index >= probe.count) {
    return;
  }
  let item = inputs[index];
  var out = ProbeItem(vec4f(0.0), vec4f(0.0), vec4u(0u));
  switch probe.mode {
    case 0u: {
      out.u = vec4u(raymarchedCloudLayerPcg3d(item.u.xyz), 0u);
    }
    case 1u: {
      out.f = vec4f(raymarchedCloudLayerHashCell(bitcast<vec3i>(item.u.xyz), i32(item.u.w)), 0.0);
    }
    case 2u: {
      out.f.x = raymarchedCloudLayerNoise(bitcast<vec2i>(item.u.xy));
    }
    case 3u: {
      out.f.x = raymarchedCloudLayerPerlin3(item.f.xyz, item.g.x);
    }
    case 4u: {
      out.f.x = raymarchedCloudLayerWorley3(item.f.xyz, item.g.x);
    }
    case 5u: {
      out.f.x = raymarchedCloudLayerPerlinFbm(item.f.xyz, item.g.x, i32(item.u.x));
    }
    case 6u: {
      out.f.x = raymarchedCloudLayerRemap(item.f.x, item.f.y, item.f.z, item.f.w, item.g.x);
    }
    case 7u: {
      out.f.x = raymarchedCloudLayerHeightGradient(item.f.x, item.f.y);
      out.g.x = raymarchedCloudLayerHeightFraction(layer, item.g.x);
    }
    case 8u: {
      let phases = raymarchedCloudLayerOctavePhases(item.f.x);
      out.f = vec4f(phases[0], phases[1], phases[2], phases[3]);
      out.g = vec4f(phases[4], phases[5], 0.0, 0.0);
    }
    case 9u: {
      out.f.x = raymarchedCloudLayerMultiScatter(item.f.y, raymarchedCloudLayerOctavePhases(item.f.x));
    }
    case 10u: {
      out.f.x = raymarchedCloudLayerHenyeyGreenstein(item.f.x, item.f.y);
    }
    case 11u: {
      let r = raymarchedCloudLayerRange(layer, item.f.xyz, item.g.xyz);
      out.f = vec4f(r.start, r.end, select(0.0, 1.0, r.valid), 0.0);
    }
    case 12u: {
      out.f.x = raymarchedCloudLayerDensity(layer, shapeNoise, detailNoise, weatherMap, curlNoise, noiseSampler, item.f.xyz, item.g.x, item.g.y, item.u.x != 0u);
    }
    case 13u: {
      out.f.x = raymarchedCloudLayerLightOpticalDepth(layer, shapeNoise, detailNoise, weatherMap, curlNoise, noiseSampler, item.f.xyz, item.g.xyz, item.f.w, item.g.w);
    }
    case 14u: {
      out.f = raymarchedCloudLayerMarch(layer, sky, shapeNoise, detailNoise, weatherMap, curlNoise, noiseSampler, transmittance, skyView, skySampler, item.f.xyz, item.g.xyz, item.f.w);
    }
    case 15u: {
      out.f = raymarchedCloudLayerWeather(weatherMap, noiseSampler, layer, item.f.xy);
    }
    default: {
      out.f = vec4f(raymarchedCloudLayerOver(item.f, item.g.xyz), 0.0);
      out.g.x = raymarchedCloudLayerDiscVisibility(item.f);
    }
  }
  outputs[index] = out;
}
