// Bake, step 0: follow the same walks below an endless flat surface, where the exact answer is known.
// All vertices follow the same paths, so on a flat stretch they make the same error; `keep` and `relief` cancel it.
import { pcgHash } from "../../pcg-hash/pcg-hash.wgsl";
import { SubsurfaceMedium, randomWalkSubsurfaceStart, randomWalkSubsurfaceStep } from "../../random-walk-subsurface/random-walk-subsurface.wgsl";
import { SahBvhTriangle } from "../../sah-bvh/types.wgsl";
import { bakedSubsurfaceLaunch } from "../launch.wgsl";
struct Calibrate { extinction: vec3f, anisotropy: f32, albedo: vec3f, walks: u32, relief: u32, inset: f32 }
@group(0) @binding(0) var<storage, read_write> tone: array<atomic<u32>, 6>;
@group(0) @binding(1) var<uniform> bake: Calibrate;
@compute @workgroup_size(64) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let index = id.x;
  if (index >= bake.walks) { return; }
  let medium = SubsurfaceMedium(bake.extinction, bake.anisotropy, bake.albedo);
  // Only the direction, distance and seed of the launch matter here. Walks start at z = 0, as far below the
  // surface as they do in the mesh.
  let plane = SahBvhTriangle(vec3f(0.0), vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0));
  let start = bakedSubsurfaceLaunch(plane, 0u, index, 0.0, 0u);
  var walk = randomWalkSubsurfaceStart(vec3f(0.0), vec3f(0.0, 0.0, 1.0), medium, start.entry, start.seed);
  while (!walk.done) {
    let up = walk.ray.direction.z;
    let t = (bake.inset - walk.ray.origin.z) / max(up, 1e-12);
    let found = up > 0.0 && t <= walk.ray.tMax;
    walk = randomWalkSubsurfaceStep(walk, medium, found, t, true);
  }
  if (!walk.escaped) { return; }
  for (var c = 0u; c < 3u; c++) {
    atomicAdd(&tone[c], u32(walk.throughput[c] * (1073741824.0 / f32(bake.walks)) + 0.5));
    if (index < bake.relief) { atomicAdd(&tone[3u + c], u32(walk.throughput[c] * (1073741824.0 / f32(bake.relief)) + 0.5)); }
  }
}
