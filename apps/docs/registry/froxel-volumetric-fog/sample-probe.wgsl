// Entry shader of the GPU tests of `froxel-volumetric-fog` (gpu.test.ts).
//   mode 0: texel (x, y, probe.slice) of the integrated volume, into a W x H target
//   mode 1, 2: froxelVolumetricFogSample(cases[i].uv, cases[i].distance): inscatter (1), transmittance (2)
//   mode 3: froxelVolumetricFogShadowAt(shadow, map, cases[i].point) in x
//   mode 4: froxelVolumetricFogApply(cases[i].surface, the sample of mode 1)
import {
  FroxelVolumetricFogGrid,
  FroxelVolumetricFogShadow,
  froxelVolumetricFogApply,
  froxelVolumetricFogSample,
  froxelVolumetricFogShadowAt,
} from "./froxel-volumetric-fog.wgsl";

struct Case { uv: vec2f, distance: f32, _pad0: f32, point: vec3f, _pad1: f32, surface: vec3f, _pad2: f32 }
struct Batch { cases: array<Case, 64> }
struct Probe { mode: u32, slice: u32 }

@group(0) @binding(0) var<uniform> batch: Batch;
@group(0) @binding(1) var<uniform> probe: Probe;
@group(0) @binding(2) var<uniform> grid: FroxelVolumetricFogGrid;
@group(0) @binding(3) var<uniform> shadow: FroxelVolumetricFogShadow;
@group(0) @binding(4) var integrated: texture_3d<f32>;
@group(0) @binding(5) var samp: sampler;
@group(0) @binding(6) var map: texture_depth_2d;
@group(0) @binding(7) var compare: sampler_comparison;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let pixel = vec2u(floor(frag.xy));
  if (probe.mode == 0u) { return textureLoad(integrated, vec3u(pixel, probe.slice), 0); }
  let c = batch.cases[pixel.x];
  if (probe.mode == 3u) { return vec4f(froxelVolumetricFogShadowAt(shadow, map, compare, c.point), 0.0, 0.0, 1.0); }
  let fog = froxelVolumetricFogSample(grid, integrated, samp, c.uv, c.distance);
  if (probe.mode == 1u) { return vec4f(fog.inscatter, 1.0); }
  if (probe.mode == 2u) { return vec4f(fog.transmittance, 1.0); }
  return vec4f(froxelVolumetricFogApply(c.surface, fog), 1.0);
}
