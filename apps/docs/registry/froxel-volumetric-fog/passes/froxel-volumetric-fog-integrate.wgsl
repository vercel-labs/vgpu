// Integrate (compute): one thread per screen cell walks its D cells front to back and writes, at each,
// the light gathered and the fraction let through from the camera to that slice:
//   L += T (S - S e^(-sigma dt)) / sigma,  T *= e^(-sigma dt)   (per cell, dt its segment length)
// into an rgba16float volume (rgb L, a T). Dispatch (ceil(W / 8), ceil(H / 8), 1).
import { FroxelVolumetricFogGrid, froxelVolumetricFogDistance } from "../froxel-volumetric-fog.wgsl";

@group(0) @binding(0) var<uniform> grid: FroxelVolumetricFogGrid;
@group(0) @binding(1) var injected: texture_3d<f32>;
@group(0) @binding(2) var integrated: texture_storage_3d<rgba16float, write>;

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec3u(grid.size);
  if (id.x >= size.x || id.y >= size.y) {
    return;
  }
  var light = vec3f(0.0);
  var through = 1.0;
  var previous = 0.0;
  for (var k = 0u; k < size.z; k++) {
    let cell = textureLoad(injected, vec3u(id.xy, k), 0);
    let end = froxelVolumetricFogDistance(grid, (f32(k) + 0.5) / grid.size.z);
    let dt = end - previous;
    previous = end;
    let sigma = max(cell.a, 1e-7);
    let stepT = exp(-sigma * dt);
    light += through * (cell.rgb - cell.rgb * stepT) / sigma;
    through *= stepT;
    textureStore(integrated, vec3u(id.xy, k), vec4f(light, through));
  }
}
