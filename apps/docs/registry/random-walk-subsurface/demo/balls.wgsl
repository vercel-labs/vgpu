// Five balls of one colour, light going further in each: one more path per pixel, added to a running mean.
import { Ray, rayAt, raySphere, rayPlane } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { pcgHash, pcgHash3d, pcgHashToUnit } from "../../pcg-hash/pcg-hash.wgsl";
import { SubsurfaceMedium, randomWalkSubsurfaceCosine, randomWalkSubsurfaceStart, randomWalkSubsurfaceStep } from "../random-walk-subsurface.wgsl";
struct View { eye: vec3f, index: u32, right: vec3f, up: vec3f, forward: vec3f, size: vec2u, media: array<SubsurfaceMedium, 5> }
@group(0) @binding(0) var<storage, read_write> mean: array<vec4f>;
@group(0) @binding(1) var<uniform> view: View;
const R = 0.44;
const LAMP = vec3f(0.0, 2.5, -2.5);
const SIDE = vec3f(2.6, 0.0, 0.0);
const TALL = vec3f(0.0, 0.32, 0.62);
struct Hit { t: f32, ball: i32, normal: vec3f }

fn centre(i: i32) -> vec3f { return vec3f(f32(i) - 2.0, R + 0.002, 0.0); }
fn trace(ray: Ray) -> Hit {
  var hit = Hit(ray.tMax, -2, vec3f(0.0));
  let ground = rayPlane(ray, vec3f(0.0, 1.0, 0.0), 0.0);
  if (ground.hit) { hit = Hit(ground.t, -1, vec3f(0.0, 1.0, 0.0)); }
  for (var i = 0; i < 5; i++) {
    let h = raySphere(ray, centre(i), R);
    if (h.hit && h.t < hit.t) { hit = Hit(h.t, i, (rayAt(ray, h.t) - centre(i)) / R); }
  }
  return hit;
}
fn lampLight(p: vec3f, n: vec3f, u: vec2f) -> vec3f {
  let to = LAMP + (2.0 * u.x - 1.0) * SIDE + (2.0 * u.y - 1.0) * TALL - p;
  let d = length(to);
  let l = to / d;
  let area = 4.0 * cross(SIDE, TALL);
  let share = max(dot(n, l), 0.0) * abs(dot(area, l)) / (d * d);
  if (share <= 0.0 || trace(Ray(p, 1e-3, l, d - 1e-3)).ball != -2) { return vec3f(0.0); }
  return vec3f(21.0, 19.7, 17.6) * share / 3.14159265;
}
fn sky(d: vec3f) -> vec3f { return vec3f(0.05, 0.065, 0.09) * smoothstep(-0.2, 0.9, d.y); }

@compute @workgroup_size(8, 8) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= view.size)) { return; }
  var h = pcgHash3d(vec3u(id.xy, view.index));
  let uv = (vec2f(id.xy) + vec2f(pcgHashToUnit(h.x), pcgHashToUnit(h.y)) - 0.5 * vec2f(view.size)) / f32(view.size.x);
  var ray = Ray(view.eye, 0.0, normalize(view.forward + uv.x * view.right - uv.y * view.up), 100.0);
  var light = vec3f(0.0);
  var carried = vec3f(1.0);
  for (var depth = 0u; depth < 4u; depth++) {
    let hit = trace(ray);
    if (hit.ball == -2) { light += carried * sky(ray.direction); break; }
    var p = rayAt(ray, hit.t);
    var n = hit.normal;
    h = pcgHash3d(h + depth);
    if (hit.ball >= 0) {
      // In through one point of the ball, out through another. Only this ball can stop the walk.
      let medium = view.media[hit.ball];
      let entry = vec3f(pcgHashToUnit(h.x), pcgHashToUnit(h.y), pcgHashToUnit(h.z));
      var walk = randomWalkSubsurfaceStart(p - n * 1e-4, n, medium, entry, pcgHash(h.x ^ 0x9e3779b9u));
      var t = 0.0;
      while (!walk.done) {
        let wall = raySphere(walk.ray, centre(hit.ball), R);
        t = wall.t;
        walk = randomWalkSubsurfaceStep(walk, medium, wall.hit, wall.t, true);
      }
      if (!walk.escaped) { break; }
      carried *= walk.throughput;
      p = rayAt(walk.ray, t);
      n = normalize(p - centre(hit.ball));
    } else {
      carried *= vec3f(0.2, 0.205, 0.22);
    }
    p += n * 1e-3;
    h = pcgHash3d(h);
    light += carried * lampLight(p, n, vec2f(pcgHashToUnit(h.x), pcgHashToUnit(h.y)));
    h = pcgHash3d(h);
    ray = Ray(p, 0.0, randomWalkSubsurfaceCosine(n, vec2f(pcgHashToUnit(h.x), pcgHashToUnit(h.y))), 100.0);
  }
  let i = id.x + id.y * view.size.x;
  let last = select(mean[i], vec4f(0.0), view.index == 0u);
  mean[i] = last + (vec4f(light, 1.0) - last) / f32(view.index + 1u);
}
