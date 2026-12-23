// A rough bake in one step, to show a new material soon: as many walks per vertex as it has links, and every
// walk is a link. One workgroup per vertex. Vertices use independent numbers; `smooth` averages the grain away.
import { SahBvhNode, SahBvhTriangle, SahBvhHit } from "../../sah-bvh/types.wgsl";
import { sahBvhStart, sahBvhStep, sahBvhTriangleStep } from "../../sah-bvh/sah-bvh.wgsl";
import { Ray } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { pcgHash, pcgHashToUnit } from "../../pcg-hash/pcg-hash.wgsl";
import { SubsurfaceMedium, randomWalkSubsurfaceStart, randomWalkSubsurfaceStep } from "../../random-walk-subsurface/random-walk-subsurface.wgsl";
import { bakedSubsurfaceLaunch, bakedSubsurfaceRay } from "../launch.wgsl";
import { BakedSubsurfaceFace, bakedSubsurfaceLevel, bakedSubsurfaceGroup, bakedSubsurfaceBeside, bakedSubsurfacePack } from "../types.wgsl";
struct Sketch { extinction: vec3f, anisotropy: f32, albedo: vec3f, spacing: f32, firstRow: u32, vertices: u32, links: u32 }
@group(0) @binding(0) var<storage, read> nodes: array<SahBvhNode>;
@group(0) @binding(1) var<storage, read> order: array<u32>;
@group(0) @binding(2) var<storage, read> triangles: array<SahBvhTriangle>;
@group(0) @binding(3) var<storage, read> faces: array<BakedSubsurfaceFace>;
@group(0) @binding(4) var<storage, read> fanStart: array<u32>;
@group(0) @binding(5) var<storage, read> fans: array<u32>;
@group(0) @binding(6) var<storage, read_write> links: array<vec2u>;
@group(0) @binding(7) var<storage, read_write> shares: array<vec4f>;
@group(0) @binding(8) var<uniform> bake: Sketch;
var<workgroup> used: atomic<u32>;
var<workgroup> besides: array<vec3f, 64>;
var<workgroup> wholes: array<vec3f, 64>;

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

@compute @workgroup_size(64) fn cs_main(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let vertex = bake.firstRow + group.x;
  if (vertex >= bake.vertices) { return; }
  let out = vertex * bake.links;
  let fan = vec2u(fanStart[vertex], fanStart[vertex + 1u]);
  let medium = SubsurfaceMedium(bake.extinction, bake.anisotropy, bake.albedo);
  var beside = vec3f(0.0);
  var whole = vec3f(0.0);
  for (var index = lane; index < bake.links && fan.x < fan.y; index += 64u) {
    let entry = fans[fan.x + index % (fan.y - fan.x)];
    let start = bakedSubsurfaceLaunch(triangles[entry >> 2u], entry & 3u, index, bake.spacing * 1e-3, vertex + 1u);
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
    let distance = length(walk.ray.origin + hit.t * walk.ray.direction);
    let weight = walk.throughput / f32(bake.links);
    whole += weight;
    beside += weight * bakedSubsurfaceBeside(distance, bake.spacing);
    let bits = bakedSubsurfacePack(weight);
    if (bits == 0u) { continue; }
    // One column per walk: a group of triangles, or one corner of the triangle picked by its share.
    let h = pcgHash(start.seed);
    let face = faces[hit.id];
    let level = bakedSubsurfaceLevel(distance, bake.spacing, pcgHashToUnit(h));
    let pick = pcgHashToUnit(pcgHash(h));
    var column = select(select(face.corners.x, face.corners.y, pick < hit.u + hit.v), face.corners.z, pick < hit.v);
    if (level > 0u) { column = bakedSubsurfaceGroup(face, level); }
    links[out + atomicAdd(&used, 1u)] = vec2u(column, bits);
  }
  besides[lane] = beside;
  wholes[lane] = whole;
  workgroupBarrier();
  // The gather stops at the first empty link.
  for (var i = atomicLoad(&used) + lane; i < bake.links; i += 64u) { links[out + i] = vec2u(0u); }
  if (lane == 0u) {
    var sums = array<vec3f, 2>(vec3f(0.0), vec3f(0.0));
    for (var i = 0u; i < 64u; i++) {
      sums[0] += besides[i];
      sums[1] += wholes[i];
    }
    shares[2u * vertex] = vec4f(sums[0], 0.0);
    shares[2u * vertex + 1u] = vec4f(sums[1], 0.0);
  }
}
