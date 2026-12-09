// Entry shader of the GPU test of the exported functions of `sky-view-lut.wgsl` (gpu.test.ts).
// Renders up to 64 probes into a 64 x 1 rgba32float target: pixel i answers `probes.items[i]`.
// `probeMode.mode` picks the function:
//   0: skyViewLutLuminance(direction = items[i].xyz)
//   1: skyViewLutSunDisc(direction = items[i].xyz)
//   2: skyViewLutSunLight, for the sun direction items[i].xyz (the rest of `sky` is unchanged)
//   3: skyViewLutAmbient (the same for every probe)
//   4: skyViewLutTransmittance(r = items[i].x, mu = items[i].y)
//   5: texel (items[i].x, items[i].y) of the multi-scatter table, by textureLoad (the table has no copy_src usage)
//   6: skyViewLutHorizonBlend(surface = surfaces.items[i].xyz, direction = items[i].xyz,
//      distance = items[i].w, halfDistance = surfaces.items[i].w)
import {
  SkyViewLut,
  skyViewLutAmbient,
  skyViewLutHorizonBlend,
  skyViewLutLuminance,
  skyViewLutSunDisc,
  skyViewLutSunLight,
  skyViewLutTransmittance,
} from "./sky-view-lut.wgsl";

struct Probes { items: array<vec4f, 64> }
struct ProbeMode { mode: u32, _pad0: u32, _pad1: u32, _pad2: u32 }

@group(0) @binding(0) var<uniform> sky: SkyViewLut;
@group(0) @binding(1) var transmittance: texture_2d<f32>;
@group(0) @binding(2) var skyView: texture_2d<f32>;
@group(0) @binding(3) var samp: sampler;
@group(0) @binding(4) var<uniform> probes: Probes;
@group(0) @binding(5) var<uniform> probeMode: ProbeMode;
@group(0) @binding(6) var multiScatter: texture_2d<f32>;
@group(0) @binding(7) var<uniform> surfaces: Probes;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let item = probes.items[u32(frag.x)].xyz;
  switch probeMode.mode {
    case 0u: {
      return vec4f(skyViewLutLuminance(sky, skyView, samp, item), 1.0);
    }
    case 1u: {
      return vec4f(skyViewLutSunDisc(sky, transmittance, samp, item), 1.0);
    }
    case 2u: {
      var moved = sky;
      moved.sunDirection = item;
      return vec4f(skyViewLutSunLight(moved, transmittance, samp), 1.0);
    }
    case 3u: {
      return vec4f(skyViewLutAmbient(sky, skyView, samp), 1.0);
    }
    case 5u: {
      return textureLoad(multiScatter, vec2u(u32(item.x), u32(item.y)), 0);
    }
    case 6u: {
      let direction = probes.items[u32(frag.x)];
      let surface = surfaces.items[u32(frag.x)];
      return vec4f(skyViewLutHorizonBlend(sky, skyView, samp, surface.xyz, direction.xyz, direction.w, surface.w), 1.0);
    }
    default: {
      return vec4f(skyViewLutTransmittance(sky, transmittance, samp, item.x, item.y), 1.0);
    }
  }
}
