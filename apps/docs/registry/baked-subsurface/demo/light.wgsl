// The light that falls on each vertex: the demo's own, from one square lamp with soft shadows.
import { Ray } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { SahBvhNode, SahBvhTriangle, SahBvhHit } from "../../sah-bvh/types.wgsl";
import { sahBvhStart, sahBvhStep, sahBvhTriangleStep } from "../../sah-bvh/sah-bvh.wgsl";
import { Lamp, lampAt, lampShare } from "./lamp.wgsl";
struct Vertex { position: vec3f, normal: vec3f }
@group(0) @binding(0) var<storage, read> nodes: array<SahBvhNode>;
@group(0) @binding(1) var<storage, read> order: array<u32>;
@group(0) @binding(2) var<storage, read> triangles: array<SahBvhTriangle>;
@group(0) @binding(3) var<storage, read> mesh: array<Vertex>;
@group(0) @binding(4) var<storage, read_write> irradiance: array<vec4f>;
@group(0) @binding(5) var<uniform> lamp: Lamp;
fn blocked(ray: Ray) -> bool {
  var s = sahBvhStart(ray, arrayLength(&nodes), true);
  while (!s.done) {
    if (s.first < s.end) {
      let id = order[s.first];
      s = sahBvhTriangleStep(s, id, triangles[id]);
    } else {
      s = sahBvhStep(s, nodes[s.node]);
    }
  }
  return s.best.id != 0xffffffffu;
}
@compute @workgroup_size(64) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&mesh)) { return; }
  let n = mesh[id.x].normal;
  let p = mesh[id.x].position + n * 2e-3;
  var sum = 0.0;
  for (var i = 0u; i < 16u; i++) {
    let to = lampAt(lamp, i, vec2f(0.5)) - p;
    let share = lampShare(lamp, to, n);
    let d = length(to);
    if (share > 0.0 && !blocked(Ray(p, 0.0, to / d, d))) { sum += share / 16.0; }
  }
  // A little even light keeps the far side from going black.
  irradiance[id.x] = vec4f(lamp.colour * sum + vec3f(0.035, 0.045, 0.06), 1.0);
}
