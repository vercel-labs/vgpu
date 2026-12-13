// Inject (compute): for each cell, the fog at the midpoint of its segment of ray, as
// (source rgb, extinction a) into an rgba16float volume. Dispatch (ceil(W / 4), ceil(H / 4), ceil(D / 4)).
import {
  FroxelVolumetricFogGrid,
  FroxelVolumetricFogMedium,
  FroxelVolumetricFogShadow,
  froxelVolumetricFogDensity,
  froxelVolumetricFogDistance,
  froxelVolumetricFogRay,
  froxelVolumetricFogShadowAt,
  froxelVolumetricFogSource,
} from "../froxel-volumetric-fog.wgsl";
import { SkyViewLut, skyViewLutAmbient, skyViewLutSunLight } from "../../sky-view-lut/sky-view-lut.wgsl";

@group(0) @binding(0) var<uniform> grid: FroxelVolumetricFogGrid;
@group(0) @binding(1) var<uniform> medium: FroxelVolumetricFogMedium;
@group(0) @binding(2) var<uniform> shadow: FroxelVolumetricFogShadow;
@group(0) @binding(3) var<uniform> sky: SkyViewLut;
@group(0) @binding(4) var transmittance: texture_2d<f32>;
@group(0) @binding(5) var skyView: texture_2d<f32>;
@group(0) @binding(6) var samp: sampler;
@group(0) @binding(7) var shadowMap: texture_depth_2d;
@group(0) @binding(8) var injected: texture_storage_3d<rgba16float, write>;
@group(0) @binding(9) var shadowCompare: sampler_comparison;

// The sun's light and the sky's are the same in every cell: one thread of each workgroup reads them
// (6 table lookups) and shares them, instead of each of the 64.
var<workgroup> skyLight: array<vec3f, 2>;

@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) local: u32) {
  if (local == 0u) {
    skyLight[0] = skyViewLutSunLight(sky, transmittance, samp);
    skyLight[1] = skyViewLutAmbient(sky, skyView, samp);
  }
  workgroupBarrier();
  let size = vec3u(grid.size);
  if (any(id >= size)) {
    return;
  }
  let uv = (vec2f(id.xy) + 0.5) / grid.size.xy;
  let direction = froxelVolumetricFogRay(grid, uv);
  let near = select(0.0, froxelVolumetricFogDistance(grid, (f32(id.z) - 0.5) / grid.size.z), id.z > 0u);
  let far = froxelVolumetricFogDistance(grid, (f32(id.z) + 0.5) / grid.size.z);
  let p = grid.position + direction * (0.5 * (near + far));
  let extinction = froxelVolumetricFogDensity(medium, p.y);
  let lit = froxelVolumetricFogShadowAt(shadow, shadowMap, shadowCompare, p);
  let source = froxelVolumetricFogSource(
    medium, extinction, direction, sky.sunDirection,
    skyLight[0], skyLight[1], lit,
  );
  textureStore(injected, id, vec4f(source, extinction));
}
