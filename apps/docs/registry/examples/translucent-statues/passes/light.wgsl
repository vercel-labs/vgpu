// The lighting the real-time view needs, kept on the surfaces themselves: at the vertices of the solids
// and on a grid over the floor. Each frame adds a few rays to a running mean until something changes.
import { Ray, rayAt } from "../../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { SahBvhNode, SahBvhTriangle, SahBvhHit } from "../../../sah-bvh/types.wgsl";
import { sahBvhStart, sahBvhStep, sahBvhTriangleStep } from "../../../sah-bvh/sah-bvh.wgsl";
import { pcgHash, pcgHash2d, pcgHashToUnit } from "../../../pcg-hash/pcg-hash.wgsl";
import { randomWalkSubsurfaceCosine } from "../../../random-walk-subsurface/random-walk-subsurface.wgsl";
import { floorPoint, floorCell } from "../floor.wgsl";
struct Lamp { corner: vec3f, u: vec3f, v: vec3f, emission: vec3f }
struct Studio {
  lamps: array<Lamp, 3>,
  floor: vec3f, count: u32,
  grid: u32, coarse: u32, vertices: u32, frame: u32,
  ambient: vec3f, rays: u32,
  base: vec3f, bounces: u32,
  weight: f32,
}
struct Vertex { position: vec3f, normal: vec3f }
@group(0) @binding(0) var<storage, read> nodes: array<SahBvhNode>;
@group(0) @binding(1) var<storage, read> order: array<u32>;
@group(0) @binding(2) var<storage, read> triangles: array<SahBvhTriangle>;
@group(0) @binding(3) var<storage, read> mesh: array<Vertex>;
@group(0) @binding(4) var<storage, read> corners: array<u32>;
@group(0) @binding(5) var<storage, read> scattered: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> irradiance: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> ground: array<vec4f>;
@group(0) @binding(8) var<uniform> studio: Studio;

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
struct Direct { light: vec3f, seen: vec3f }
// The light of every lamp at a point, and the share of each lamp the point can see.
fn direct(p: vec3f, n: vec3f, shift: vec2f) -> Direct {
  var result = Direct(vec3f(0.0), vec3f(1.0));
  for (var j = 0u; j < studio.count; j++) {
    let lamp = studio.lamps[j];
    if (all(lamp.emission == vec3f(0.0))) { continue; }
    // Lamps are softboxes: they shine from one side, the one that faces the scene.
    let area = cross(lamp.v, lamp.u);
    if (dot(p - lamp.corner, area) <= 0.0) { continue; }
    var sum = 0.0;
    var open = 0.0;
    var tried = 0.0;
    for (var i = 0u; i < studio.rays; i++) {
      let k = f32((studio.frame * studio.rays + i) % 8192u);
      let u = fract(shift + f32(j) * 0.31 + k * vec2f(0.7548776662, 0.5698402910));
      let to = lamp.corner + u.x * lamp.u + u.y * lamp.v - p;
      let d2 = dot(to, to);
      let d = sqrt(d2);
      let l = to / d;
      let c = dot(n, l);
      if (c <= 0.0) { continue; }
      tried += 1.0;
      if (trace(Ray(p, 0.0, l, d - 1e-3), true).id != 0xffffffffu) { continue; }
      open += 1.0;
      sum += c * max(0.0, -dot(area, l)) / d2;
    }
    result.light += lamp.emission * sum / f32(studio.rays);
    if (tried > 0.0) { result.seen[j] = open / tried; }
  }
  return result;
}
// Bounced light changes slowly over the floor: it lives on a coarser grid behind the direct light.
fn floorLight(xz: vec2f) -> vec3f {
  let fine = vec2u(clamp(floorCell(xz, studio.grid) + 0.5, vec2f(0.0), vec2f(f32(studio.grid - 1u))));
  let wide = vec2u(clamp(floorCell(xz, studio.coarse) + 0.5, vec2f(0.0), vec2f(f32(studio.coarse - 1u))));
  return ground[fine.x + fine.y * studio.grid].rgb + ground[studio.grid * studio.grid + wide.x + wide.y * studio.coarse].rgb;
}
fn bounced(p: vec3f, n: vec3f, shift: vec2f) -> vec3f {
  var sum = vec3f(0.0);
  let RAYS = studio.bounces;
  for (var i = 0u; i < RAYS; i++) {
    let k = f32((studio.frame * RAYS + i) % 8192u);
    let ray = Ray(p, 0.0, randomWalkSubsurfaceCosine(n, fract(shift + 0.37 + k * vec2f(0.7548776662, 0.5698402910))), 1e9);
    if (dot(ray.direction, n) <= 1e-4) { continue; }
    let hit = trace(ray, false);
    let t = -p.y / min(ray.direction.y, -1e-9);
    if (hit.id == 0xffffffffu && ray.direction.y >= 0.0) { sum += 3.14159265 * studio.ambient; continue; }
    if (ray.direction.y < 0.0 && t < hit.t) {
      sum += studio.floor * floorLight(rayAt(ray, t).xz);
    } else {
      let at = 3u * hit.id;
let c = vec3u(corners[at], corners[at + 1u], corners[at + 2u]);
      let w = vec3f(1.0 - hit.u - hit.v, hit.u, hit.v);
      sum += studio.weight * (w.x * scattered[c.x].rgb + w.y * scattered[c.y].rgb + w.z * scattered[c.z].rgb);
      if (studio.weight < 1.0) {
        sum += (1.0 - studio.weight) * studio.base * (w.x * irradiance[c.x].rgb + w.y * irradiance[c.y].rgb + w.z * irradiance[c.z].rgb);
      }
    }
  }
  return sum / f32(max(RAYS, 1u));
}
fn blend(old: vec4f, now: vec3f) -> vec4f {
  // Later frames weigh more: the first ones have not seen the bounced light yet.
  return select(mix(old, vec4f(now, 1.0), max(0.02, 2.0 / f32(studio.frame + 2u))), vec4f(now, 1.0), studio.frame == 0u);
}
@compute @workgroup_size(64) fn vertices(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= studio.vertices) { return; }
  let v = mesh[id.x];
  let p = v.position + v.normal * 2e-3;
  // No per-vertex shift: neighbours make the same error, so it cannot show as blotches.
  let d = direct(p, v.normal, vec2f(0.5));
  irradiance[id.x] = blend(irradiance[id.x], d.light + bounced(p, v.normal, vec2f(0.5)));
  // What the highlights need, stored behind the two floor grids.
  let at = studio.grid * studio.grid + studio.coarse * studio.coarse + id.x;
  ground[at] = blend(ground[at], d.seen);
}
@compute @workgroup_size(8, 8) fn floors(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= vec2u(studio.grid))) { return; }
  let i = id.x + id.y * studio.grid;
  let xz = floorPoint(vec2f(id.xy), studio.grid);
  let p = vec3f(xz.x, 1e-4, xz.y);
  let h = pcgHash2d(id.xy);
  let shift = vec2f(pcgHashToUnit(h.x), pcgHashToUnit(h.y));
  let up = vec3f(0.0, 1.0, 0.0);
  // Cells under a flat base see nothing. Mark them, so the view does not blend their black into the floor beside them.
  let covered = trace(Ray(p, 0.0, up, 0.012), true).id != 0xffffffffu;
  ground[i] = vec4f(blend(ground[i], direct(p, up, shift).light).rgb, select(1.0, 0.0, covered));
}
@compute @workgroup_size(8, 8) fn bounces(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= vec2u(studio.coarse))) { return; }
  let i = studio.grid * studio.grid + id.x + id.y * studio.coarse;
  let xz = floorPoint(vec2f(id.xy), studio.coarse);
  let p = vec3f(xz.x, 1e-4, xz.y);
  let h = pcgHash2d(id.xy + 977u);
  let up = vec3f(0.0, 1.0, 0.0);
  let covered = trace(Ray(p, 0.0, up, 0.012), true).id != 0xffffffffu;
  ground[i] = vec4f(blend(ground[i], bounced(p, up, vec2f(pcgHashToUnit(h.x), pcgHashToUnit(h.y)))).rgb, select(1.0, 0.0, covered));
}
