// A plain floor with the shapes' soft shadows, traced per pixel.
import { Ray } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { SahBvhNode, SahBvhTriangle, SahBvhHit } from "../../sah-bvh/types.wgsl";
import { sahBvhStart, sahBvhStep, sahBvhTriangleStep } from "../../sah-bvh/sah-bvh.wgsl";
import { Lamp, lampAt, lampShare } from "./lamp.wgsl";
import { pcgHash2d, pcgHashToUnit } from "../../pcg-hash/pcg-hash.wgsl";
import { shown } from "./shown.wgsl";
struct Camera { clip: mat4x4f, encode: u32 }
@group(0) @binding(0) var<storage, read> nodes: array<SahBvhNode>;
@group(0) @binding(1) var<storage, read> order: array<u32>;
@group(0) @binding(2) var<storage, read> triangles: array<SahBvhTriangle>;
@group(0) @binding(3) var<uniform> camera: Camera;
@group(0) @binding(4) var<uniform> lamp: Lamp;
struct Out { @builtin(position) clip: vec4f, @location(0) at: vec2f }
@vertex fn vs_main(@builtin(vertex_index) i: u32) -> Out {
  let p = array<vec2f, 6>(vec2f(-1, -1), vec2f(-1, 1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(1, -1))[i] * 60.0;
  return Out(camera.clip * vec4f(p.x, 0.0, p.y, 1.0), p);
}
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
@fragment fn fs_main(in: Out) -> @location(0) vec4f {
  let p = vec3f(in.at.x, 1e-4, in.at.y);
  let h = pcgHash2d(vec2u(in.clip.xy));
  let shift = vec2f(pcgHashToUnit(h.x), pcgHashToUnit(h.y));
  var sum = 0.0;
  for (var i = 0u; i < 16u; i++) {
    let to = lampAt(lamp, i, shift) - p;
    let share = lampShare(lamp, to, vec3f(0.0, 1.0, 0.0));
    let d = length(to);
    if (share > 0.0 && !blocked(Ray(p, 0.0, to / d, d))) { sum += share / 16.0; }
  }
  return shown(vec3f(0.3, 0.3, 0.31) * (lamp.colour * sum + vec3f(0.02, 0.024, 0.032)), camera.encode);
}
