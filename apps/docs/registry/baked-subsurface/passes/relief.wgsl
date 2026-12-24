// Bake, with a detailed mesh: how much light each detailed vertex shows when everything is lit evenly.
// Adds a few walks per dispatch; alpha counts them.
import { SahBvhNode, SahBvhTriangle, SahBvhHit } from "../../sah-bvh/types.wgsl";
import { sahBvhStart, sahBvhStep, sahBvhTriangleStep } from "../../sah-bvh/sah-bvh.wgsl";
import { Ray } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { SubsurfaceMedium, randomWalkSubsurfaceStart, randomWalkSubsurfaceStep } from "../../random-walk-subsurface/random-walk-subsurface.wgsl";
import { bakedSubsurfaceLaunch, bakedSubsurfaceRay } from "../launch.wgsl";
import { BakedSubsurfaceExact } from "../types.wgsl";
struct Relief { extinction: vec3f, anisotropy: f32, albedo: vec3f, inset: f32, first: u32, count: u32, firstWalk: u32, walks: u32 }
@group(0) @binding(0) var<storage, read> nodes: array<SahBvhNode>;
@group(0) @binding(1) var<storage, read> order: array<u32>;
@group(0) @binding(2) var<storage, read> triangles: array<SahBvhTriangle>;
@group(0) @binding(3) var<storage, read> fanStart: array<u32>;
@group(0) @binding(4) var<storage, read> fans: array<u32>;
@group(0) @binding(5) var<storage, read_write> relief: array<vec4f>;
@group(0) @binding(6) var<uniform> bake: Relief;
@group(0) @binding(7) var<storage, read> tone: array<u32, 6>;
@group(0) @binding(8) var<uniform> exact: BakedSubsurfaceExact;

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

@compute @workgroup_size(64) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= bake.count) { return; }
  let vertex = bake.first + id.x;
  let fan = vec2u(fanStart[vertex], fanStart[vertex + 1u]);
  if (fan.x == fan.y) { return; }
  let medium = SubsurfaceMedium(bake.extinction, bake.anisotropy, bake.albedo);
  var sum = vec3f(0.0);
  for (var i = 0u; i < bake.walks; i++) {
    let index = bake.firstWalk + i;
    let entry = fans[fan.x + index % (fan.y - fan.x)];
    let start = bakedSubsurfaceLaunch(triangles[entry >> 2u], entry & 3u, index, bake.inset, 0u);
    var walk = randomWalkSubsurfaceStart(vec3f(0.0), vec3f(0.0, 0.0, 1.0), medium, start.entry, start.seed);
    while (!walk.done) {
      let hit = trace(bakedSubsurfaceRay(start, walk.ray));
      let found = hit.id != 0xffffffffu;
      var leaving = false;
      if (found) {
        let t = triangles[hit.id];
        leaving = dot(cross(t.b - t.a, t.c - t.a), start.frame * walk.ray.direction) > 0.0;
      }
      walk = randomWalkSubsurfaceStep(walk, medium, found, hit.t, leaving);
    }
    if (walk.escaped) { sum += walk.throughput; }
  }
  let found = vec3f(vec3u(tone[3], tone[4], tone[5])) / 1073741824.0;
  sum *= clamp(exact.reflectance / max(found, vec3f(1e-6)), vec3f(0.5), vec3f(2.0));
  let old = select(relief[vertex], vec4f(0.0), bake.firstWalk == 0u);
  relief[vertex] = old + vec4f(sum, f32(bake.walks));
}
