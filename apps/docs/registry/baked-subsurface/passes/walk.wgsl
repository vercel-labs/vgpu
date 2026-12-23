// Bake, step 1: follow random walks from every vertex of a block of rows and add up where they come out.
import { SahBvhNode, SahBvhTriangle, SahBvhHit } from "../../sah-bvh/types.wgsl";
import { sahBvhStart, sahBvhStep, sahBvhTriangleStep } from "../../sah-bvh/sah-bvh.wgsl";
import { Ray, rayAt } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { pcgHash, pcgHashToUnit } from "../../pcg-hash/pcg-hash.wgsl";
import { SubsurfaceMedium, randomWalkSubsurfaceStart, randomWalkSubsurfaceStep } from "../../random-walk-subsurface/random-walk-subsurface.wgsl";
import { bakedSubsurfaceLaunch, bakedSubsurfaceRay } from "../launch.wgsl";
import { BakedSubsurfaceFace, BakedSubsurfaceSettings, bakedSubsurfaceRow, bakedSubsurfaceLevel, bakedSubsurfaceGroup, bakedSubsurfaceBeside } from "../types.wgsl";

@group(0) @binding(0) var<storage, read> nodes: array<SahBvhNode>;
@group(0) @binding(1) var<storage, read> order: array<u32>;
@group(0) @binding(2) var<storage, read> triangles: array<SahBvhTriangle>;
@group(0) @binding(3) var<storage, read> faces: array<BakedSubsurfaceFace>;
// Per vertex, a range of `fans`; each entry is a triangle that touches the vertex, times 4, plus the corner.
@group(0) @binding(4) var<storage, read> fanStart: array<u32>;
@group(0) @binding(5) var<storage, read> fans: array<u32>;
@group(0) @binding(6) var<storage, read_write> sums: array<atomic<u32>>;
@group(0) @binding(7) var<uniform> bake: BakedSubsurfaceSettings;

fn trace(ray: Ray) -> SahBvhHit {
  var s = sahBvhStart(ray, arrayLength(&nodes), false);
  while (!s.done) {
    if (s.first < s.end) {
      let id = order[s.first];
      s = sahBvhTriangleStep(s, id, triangles[id]);
    } else {
      s = sahBvhStep(s, nodes[s.node]);
    }
  }
  return s.best;
}

fn add(row: u32, column: u32, weight: vec3f) {
  let base = bakedSubsurfaceRow(row, bake.columns);
  let at = base + 3u * column;
  let w = vec3u(weight * (2147483648.0 / f32(bake.walks)) + 0.5);
  if (all(w == vec3u(0u))) { return; }
  atomicAdd(&sums[at], w.r);
  atomicAdd(&sums[at + 1u], w.g);
  atomicAdd(&sums[at + 2u], w.b);
  if (column < bake.columns) { atomicOr(&sums[base + 3u * (bake.columns + 1u) + column / 32u], 1u << (column % 32u)); }
}

@compute @workgroup_size(64) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let row = id.y;
  if (row >= bake.rows) { return; }
  let vertex = bake.firstRow + row;
  let fan = vec2u(fanStart[vertex], fanStart[vertex + 1u]);
  if (fan.x == fan.y) { return; }
  let medium = SubsurfaceMedium(bake.extinction, bake.anisotropy, bake.albedo);
  for (var i = 0u; i < bake.walksPerThread; i++) {
    let index = bake.firstWalk + id.x * bake.walksPerThread + i;
    if (index >= bake.walks) { break; }
    let entry = fans[fan.x + index % (fan.y - fan.x)];
    let start = bakedSubsurfaceLaunch(triangles[entry >> 2u], entry & 3u, index, bake.spacing * 1e-3, 0u);
    var walk = randomWalkSubsurfaceStart(vec3f(0.0), vec3f(0.0, 0.0, 1.0), medium, start.entry, start.seed);
    var hit: SahBvhHit;
    while (!walk.done) {
      hit = trace(bakedSubsurfaceRay(start, walk.ray));
      let found = hit.id != 0xffffffffu;
      var leaving = false;
      if (found) {
        let t = triangles[hit.id];
        leaving = dot(cross(t.b - t.a, t.c - t.a), start.frame * walk.ray.direction) > 0.0;
      }
      walk = randomWalkSubsurfaceStep(walk, medium, found, hit.t, leaving);
    }
    if (!walk.escaped) { continue; }
    let distance = length(rayAt(walk.ray, hit.t));
    let face = faces[hit.id];
    // Counted on its own as well, in one extra column.
    let beside = bakedSubsurfaceBeside(distance, bake.spacing);
    if (beside > 0.0) { add(row, bake.columns, walk.throughput * beside); }
    let level = bakedSubsurfaceLevel(distance, bake.spacing, pcgHashToUnit(pcgHash(index * 2u + 1u)));
    if (level > 0u) {
      add(row, bakedSubsurfaceGroup(face, level), walk.throughput);
    } else {
      add(row, face.corners.x, walk.throughput * (1.0 - hit.u - hit.v));
      add(row, face.corners.y, walk.throughput * hit.u);
      add(row, face.corners.z, walk.throughput * hit.v);
    }
  }
}
