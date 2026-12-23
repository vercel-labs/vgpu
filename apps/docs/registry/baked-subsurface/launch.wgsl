// Where the walks of one vertex start. Shared by the bake of the coarse mesh and the relief of the detailed one.
import { SahBvhTriangle } from "../sah-bvh/types.wgsl";
import { pcgHash, pcgHash3d, pcgHashToUnit } from "../pcg-hash/pcg-hash.wgsl";
import { Ray } from "../ray-primitive-intersections/ray-primitive-intersections.wgsl";
export struct BakedSubsurfaceLaunch { point: vec3f, frame: mat3x3f, entry: vec3f, seed: u32 }

// The rotation that turns +z to `normal` by way of +y, the shortest way: neighbours get nearly the same one.
fn bakedSubsurfaceFrame(normal: vec3f) -> mat3x3f {
  let c = normal.y;
  if (c < -0.99999) { return mat3x3f(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), vec3f(0.0, -1.0, 0.0)); }
  let k = 1.0 / (1.0 + c);
  let x = vec3f(1.0 - normal.x * normal.x * k, -normal.x, -normal.x * normal.z * k);
  let z = vec3f(-normal.x * normal.z * k, -normal.z, 1.0 - normal.z * normal.z * k);
  return mat3x3f(x, -z, normal);
}

// Walks are followed in the surface's own frame: the solid lies below z = 0. That makes the same walk of every
// vertex the same path, up to where it meets the surface. This is the ray to trace for it.
export fn bakedSubsurfaceRay(launch: BakedSubsurfaceLaunch, local: Ray) -> Ray {
  return Ray(launch.point + launch.frame * local.origin, local.tMin, launch.frame * local.direction, local.tMax);
}

// A point just inside `tri`, anywhere on it but more often close to corner `k`: exactly the share of the
// surface that vertex stands for once its result is interpolated. With `salt` 0 every vertex gets the same numbers
// for the same `index`, so what error is left varies smoothly over the surface instead of showing as grain. A
// different salt per vertex gives independent numbers, for results that are averaged with their neighbours.
export fn bakedSubsurfaceLaunch(tri: SahBvhTriangle, k: u32, index: u32, inset: f32, salt: u32) -> BakedSubsurfaceLaunch {
  let ends = array<vec3f, 5>(tri.a, tri.b, tri.c, tri.a, tri.b);
  let normal = normalize(cross(tri.b - tri.a, tri.c - tri.a));
  let h = pcgHash3d(vec3u(index, 0x51ed270bu ^ salt, 0x2545f491u));
  let r = vec3f(pcgHashToUnit(h.x), pcgHashToUnit(h.y), pcgHashToUnit(h.z));
  // The middle one of three uniform numbers follows the hat function's own distribution over a triangle.
  let near = max(min(r.x, r.y), min(max(r.x, r.y), r.z));
  let side = pcgHashToUnit(pcgHash(h.x));
  let point = near * ends[k] + (1.0 - near) * mix(ends[k + 1u], ends[k + 2u], side) - normal * inset;
  // Low-discrepancy numbers for the first direction and distance.
  let s = pcgHash3d(vec3u(salt, salt ^ 0x9e3779b9u, 7u));
  let shift = select(vec3f(0.5), vec3f(pcgHashToUnit(s.x), pcgHashToUnit(s.y), pcgHashToUnit(s.z)), salt != 0u);
  let entry = fract(shift + f32(index) * vec3f(0.8191725134, 0.6710436067, 0.5497004779));
  return BakedSubsurfaceLaunch(point, bakedSubsurfaceFrame(normal), entry, pcgHash(index ^ select(0u, s.z, salt != 0u)));
}
