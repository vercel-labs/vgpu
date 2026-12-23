// Walks inside a box: where they come out and what they carry, for gpu.test.ts.
import { Ray, rayInverseDirection, rayAabbSlabs } from "../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { pcgHash } from "../pcg-hash/pcg-hash.wgsl";
import { SubsurfaceMedium, randomWalkSubsurfaceStart, randomWalkSubsurfaceStep } from "./random-walk-subsurface.wgsl";
struct Probe { extinction: vec3f, walks: u32, albedo: vec3f, salt: u32, half: vec3f, anisotropy: f32 }
struct Tally { near: vec4f, far: vec4f, side: vec4f }
@group(0) @binding(0) var<storage, read_write> tallies: array<Tally>;
@group(0) @binding(1) var<uniform> probe: Probe;
@compute @workgroup_size(64) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let medium = SubsurfaceMedium(probe.extinction, probe.anisotropy, probe.albedo);
  var tally: Tally;
  for (var i = 0u; i < probe.walks; i++) {
    let index = id.x * probe.walks + i;
    let u = fract(vec3f(0.5) + f32(index % 65536u) * vec3f(0.8191725134, 0.6710436067, 0.5497004779) + f32(index / 65536u) * vec3f(0.618034, 0.324718, 0.754878));
    // The walk starts at the middle of the top face, whose normal is +z.
    var walk = randomWalkSubsurfaceStart(vec3f(0.0, 0.0, probe.half.z * (1.0 - 1e-6)), vec3f(0.0, 0.0, 1.0), medium, u, pcgHash(index ^ probe.salt));
    while (!walk.done) {
      let far = rayAabbSlabs(walk.ray.origin, rayInverseDirection(walk.ray.direction), vec2f(0.0, 1e30), -probe.half, probe.half).y;
      let found = far <= walk.ray.tMax;
      if (found) {
        let at = (walk.ray.origin + far * walk.ray.direction) / probe.half;
        walk = randomWalkSubsurfaceStep(walk, medium, true, far, true);
        let a = abs(at);
        if (a.z >= max(a.x, a.y)) {
          if (at.z > 0.0) { tally.near += vec4f(walk.throughput, 1.0); } else { tally.far += vec4f(walk.throughput, 1.0); }
        } else { tally.side += vec4f(walk.throughput, 1.0); }
      } else {
        walk = randomWalkSubsurfaceStep(walk, medium, false, 0.0, false);
      }
    }
  }
  tallies[id.x] = tally;
}
