// Entry shader of the density comparison of `extraction.test.ts`: the item's `raymarchedCloudLayerDensity` against the
// example's `cloudDensity` on the same noise textures, at 4096 points chosen by an integer hash.
// Target 64 x 64 rgba32float; texel i: r = item, g = example, b = altitude, a = viewDistance.
// `probeMode.mode == 1` compares the item's offset (1, 0) km with its own density at position + (1, 0, 0) km.
import { RaymarchedCloudLayerLayer, raymarchedCloudLayerDensity } from "./raymarched-cloud-layer.wgsl";
import { Clouds, cloudDensity } from "../../examples/atmosphere/clouds-common.wgsl";

struct ProbeMode { mode: u32, _p0: u32, _p1: u32, _p2: u32 }

@group(0) @binding(0) var<uniform> layer: RaymarchedCloudLayerLayer;
@group(0) @binding(1) var<uniform> clouds: Clouds;
@group(0) @binding(2) var shapeNoise: texture_3d<f32>;
@group(0) @binding(3) var detailNoise: texture_3d<f32>;
@group(0) @binding(4) var weatherMap: texture_2d<f32>;
@group(0) @binding(5) var curlNoise: texture_2d<f32>;
@group(0) @binding(6) var noiseSampler: sampler;
@group(0) @binding(7) var<uniform> probeMode: ProbeMode;

fn hash(v: u32) -> u32 {
  var s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn unit(v: u32) -> f32 { return f32(hash(v) >> 8u) / 16777216.0; }

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let i = u32(frag.y) * 64u + u32(frag.x);
  let x = mix(-60.0, 60.0, unit(i * 4u + 1u));
  let z = mix(-60.0, 60.0, unit(i * 4u + 2u));
  let altitude = mix(1.6, 4.2, unit(i * 4u + 3u));
  var distances = array<f32, 4>(1.0, 40.0, 70.0, 200.0);
  let viewDistance = distances[i % 4u];
  let position = vec3f(x, layer.groundRadius + altitude, z);
  let mine = raymarchedCloudLayerDensity(layer, shapeNoise, detailNoise, weatherMap, curlNoise, noiseSampler, position, altitude, viewDistance, false);
  let theirs = cloudDensity(clouds, shapeNoise, detailNoise, weatherMap, curlNoise, noiseSampler, position, altitude, viewDistance, false);
  if (probeMode.mode == 1u) {
    // Offset check: offset (1, 0) on the item vs position + 1 km x on the example.
    var shifted = layer;
    shifted.offsetX = 0.0;
    shifted.offsetZ = 0.0;
    let moved = raymarchedCloudLayerDensity(shifted, shapeNoise, detailNoise, weatherMap, curlNoise, noiseSampler, position + vec3f(layer.offsetX, 0.0, layer.offsetZ), altitude, viewDistance, false);
    return vec4f(mine, moved, altitude, viewDistance);
  }
  return vec4f(mine, theirs, altitude, viewDistance);
}
