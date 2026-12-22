import { SahBvhNode, SahBvhTriangle, SahBvhHit } from "../types.wgsl";
import { Ray } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { orbitEye } from "../../page-support/orbit.wgsl";
import { sahBvhStart, sahBvhStep, sahBvhTriangleStep } from "../sah-bvh.wgsl";
@group(0) @binding(0) var<storage, read> nodes: array<SahBvhNode>;
@group(0) @binding(1) var<storage, read> order: array<u32>;
@group(0) @binding(2) var<storage, read> triangles: array<SahBvhTriangle>;
struct Camera { size: vec2f, time: f32, orbit: vec3f }
@group(0) @binding(3) var<uniform> camera: Camera;


fn trace(ray: Ray, stopEarly: bool) -> SahBvhHit {
  var s = sahBvhStart(ray, arrayLength(&nodes), stopEarly);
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

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = (frag.xy - 0.5 * camera.size) / camera.size.y;
  let angle = 0.55 + 0.35 * sin(0.4 * camera.time);
  let pivot = vec3f(0., 0.22, 0.);
  let origin = orbitEye(pivot - vec3f(sin(angle), 0., -cos(angle)) * 6., pivot, camera.orbit);
  let forward = normalize(pivot - origin);
  let right = normalize(cross(forward, vec3f(0., 1., 0.)));
  let up = cross(right, forward);
  let h = trace(Ray(origin, 0., normalize(forward * 1.49 + uv.x * right - uv.y * up), 20.), false);
  // Misses can visit many nodes too. Keep those stripes off the background.
  let background = vec3f(.0024,.005,.017);
  let scale = max(1.,floor(min(camera.size.x / 300., camera.size.y / 210.)));
  let key = (frag.xy-vec2f(8.*scale,camera.size.y-22.*scale))/scale;
  if (all(key >= vec2f(0.)) && key.x < 79. && key.y < 12.) {
    if (key.y >= 9.) { return vec4f(palette(mix(18.,140.,key.x/79.)),1.); }
    // 3 x 5 bitmap text: 18 BOXES VISITED ... 140; three bits per row, top first.
    let glyphs = array<u32,20>(0x74b2u, 0x7befu, 0x0u, 0x6baeu, 0x7b6fu, 0x5aadu, 0x79a7u, 0x72e7u, 0x0u, 0x2b6du, 0x7497u, 0x72e7u, 0x7497u, 0x2497u, 0x79a7u, 0x6b6eu, 0x0u, 0x74b2u, 0x13edu, 0x7b6fu);
    let cell = vec2u(key);
    let bit = 3u*cell.y+2u-min(2u,cell.x%4u);
    if (cell.y < 5u && cell.x%4u < 3u && ((glyphs[cell.x/4u] >> bit) & 1u) == 1u) { return vec4f(.85,.9,1.,1.); }
  }
  return vec4f(select(palette(f32(h.steps)), background, h.id == 0xffffffffu), 1.);
}

fn palette(steps: f32) -> vec3f {
  let x = smoothstep(18., 140., steps);
  let cold = mix(vec3f(.012,.025,.15), vec3f(.015,.56,.85), smoothstep(0.,.32,x));
  let warm = mix(vec3f(.94,.055,.015), vec3f(1.,.88,.28), smoothstep(.6,1.,x));
  let heat = mix(cold,warm,smoothstep(.29,.59,x));
  return heat;
}
