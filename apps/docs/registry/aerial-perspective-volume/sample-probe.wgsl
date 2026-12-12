// Entry shader of the GPU tests of `aerial-perspective-volume` (gpu.test.ts).
//   mode 0, 1: texel (x, y, probe.slice) of the inscatter (0) or transmittance (1) volume, into a W x H target
//   mode 2, 3: aerialPerspectiveVolumeSample(cases[i].uv, cases[i].distance), inscatter (2) or transmittance (3)
//   mode 4: aerialPerspectiveVolumeScreen(aerialPerspectiveVolumeRay(cases[i].uv)) in xy
//   mode 5: aerialPerspectiveVolumeApply(cases[i].surface, the sample of mode 2)
import {
  AerialPerspectiveVolume,
  aerialPerspectiveVolumeApply,
  aerialPerspectiveVolumeRay,
  aerialPerspectiveVolumeSample,
  aerialPerspectiveVolumeScreen,
} from "./aerial-perspective-volume.wgsl";

struct Case { uv: vec2f, distance: f32, _pad0: f32, surface: vec3f, _pad1: f32 }
struct Batch { cases: array<Case, 64> }
struct Probe { mode: u32, slice: u32 }

@group(0) @binding(0) var<uniform> batch: Batch;
@group(0) @binding(1) var<uniform> probe: Probe;
@group(0) @binding(2) var<uniform> volume: AerialPerspectiveVolume;
@group(0) @binding(3) var inscatter: texture_3d<f32>;
@group(0) @binding(4) var transmittance: texture_3d<f32>;
@group(0) @binding(5) var samp: sampler;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let pixel = vec2u(floor(frag.xy));
  if (probe.mode == 0u) { return textureLoad(inscatter, vec3u(pixel, probe.slice), 0); }
  if (probe.mode == 1u) { return textureLoad(transmittance, vec3u(pixel, probe.slice), 0); }
  let c = batch.cases[pixel.x];
  let air = aerialPerspectiveVolumeSample(volume, inscatter, transmittance, samp, c.uv, c.distance);
  if (probe.mode == 2u) { return vec4f(air.inscatter, 1.0); }
  if (probe.mode == 3u) { return vec4f(air.transmittance, 1.0); }
  if (probe.mode == 4u) { return vec4f(aerialPerspectiveVolumeScreen(volume, aerialPerspectiveVolumeRay(volume, c.uv)), 0.0, 1.0); }
  return vec4f(aerialPerspectiveVolumeApply(c.surface, air), 1.0);
}
