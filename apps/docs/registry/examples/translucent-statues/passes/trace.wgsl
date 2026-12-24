// The reference: a path tracer in which light may enter the solid, scatter inside it and leave elsewhere.
import { Ray, rayAt, rayTriangle } from "../../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { SahBvhNode, SahBvhTriangle, SahBvhHit } from "../../../sah-bvh/types.wgsl";
import { sahBvhStart, sahBvhStep, sahBvhTriangleStep } from "../../../sah-bvh/sah-bvh.wgsl";
import { sobolOwen2d, sobolOwenHashCombine } from "../../../owen-scrambled-sobol/owen-scrambled-sobol.wgsl";
import { pcgHash, pcgHashToUnit } from "../../../pcg-hash/pcg-hash.wgsl";
import { ggxSchlickFresnel } from "../../../ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl";
import { MisMaterial, MisPathTracerOptions, misPathTracerStart, misPathTracerStep, misPathTracerShade, misLightPdf, misAreaVector, misPowerHeuristic } from "../../../mis-path-tracer/mis-path-tracer.wgsl";
import { SubsurfaceMedium, randomWalkSubsurfaceStart, randomWalkSubsurfaceStep } from "../../../random-walk-subsurface/random-walk-subsurface.wgsl";
struct Vertex { position: vec3f, normal: vec3f }
struct Lamp { corner: vec3f, u: vec3f, v: vec3f, emission: vec3f }
struct View {
  lamps: array<Lamp, 3>,
  eye: vec3f, scale: f32,
  aim: vec3f, index: u32,
  extinction: vec3f, anisotropy: f32,
  albedo: vec3f, bounces: u32,
  ambient: vec3f, roughness: f32,
  base: vec3f, weight: f32,
  floor: vec3f, shine: f32,
  size: vec2u,
}
@group(0) @binding(0) var<storage, read> nodes: array<SahBvhNode>;
@group(0) @binding(1) var<storage, read> order: array<u32>;
@group(0) @binding(2) var<storage, read> triangles: array<SahBvhTriangle>;
@group(0) @binding(3) var<storage, read> mesh: array<Vertex>;
@group(0) @binding(4) var<storage, read> corners: array<u32>;
@group(0) @binding(5) var<storage, read_write> mean: array<vec4f>;
@group(0) @binding(6) var<uniform> view: View;

// Triangle numbers: two per lamp, one for the endless floor, then the solid's own.
const LIGHTS = 6u;
const FLOOR = 6u;
const SOLID = 7u;
const NONE = 0xffffffffu;

// Only the solid: what walks inside it and shadow rays need. Numbers start at 0.
fn traceSolid(ray: Ray, stopEarly: bool) -> SahBvhHit {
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
fn triangle(id: u32) -> SahBvhTriangle {
  if (id >= SOLID) { return triangles[id - SOLID]; }
  if (id == FLOOR) { return SahBvhTriangle(vec3f(0.0), vec3f(0.0, 0.0, 1.0), vec3f(1.0, 0.0, 0.0)); }
  let l = view.lamps[id / 2u];
  if ((id & 1u) == 0u) { return SahBvhTriangle(l.corner, l.corner + l.u, l.corner + l.u + l.v); }
  return SahBvhTriangle(l.corner, l.corner + l.u + l.v, l.corner + l.v);
}
fn trace(ray: Ray) -> SahBvhHit {
  var best = traceSolid(ray, false);
  if (best.id != NONE) { best.id += SOLID; }
  let t = -ray.origin.y / min(ray.direction.y, -1e-9);
  if (ray.direction.y < 0.0 && t > ray.tMin && t < best.t) { best = SahBvhHit(t, 0.0, 0.0, FLOOR, 0u); }
  return best;
}
fn face(id: u32) -> vec3f {
  let t = triangle(id);
  return normalize(cross(t.b - t.a, t.c - t.a));
}
// Lamps are softboxes: they shine from one side, the one that faces the scene.
fn glow(lamp: u32, seenFrom: vec3f) -> vec3f {
  let l = view.lamps[lamp];
  return select(vec3f(0.0), l.emission, dot(seenFrom - l.corner, cross(l.v, l.u)) > 0.0);
}
// The lamps a ray passes on its way: they add their light and block nothing, as if they hung outside the
// picture. Weighted against the light samples that could have found the same lamp.
fn lampsAlong(ray: Ray, until: f32, pdf: f32) -> vec3f {
  var sum = vec3f(0.0);
  for (var id = 0u; id < LIGHTS; id++) {
    let l = triangle(id);
    let h = rayTriangle(ray, l.a, l.b, l.c);
    if (!h.hit || h.t >= until) { continue; }
    let light = misLightPdf(ray.direction * h.t, misAreaVector(l), LIGHTS);
    sum += glow(id / 2u, ray.origin) * misPowerHeuristic(pdf, light);
  }
  return sum;
}
// The surface as `mis-path-tracer` wants it: white and matte on the solid.
fn material(id: u32) -> MisMaterial {
  let up = vec3f(0.0, 1.0, 0.0);
  if (id == FLOOR) { return MisMaterial(view.floor, 0.0, vec3f(0.0), 0.0, up, up, up); }
  let k = 3u * (id - SOLID);
  return MisMaterial(vec3f(1.0), 0.0, vec3f(0.0), 0.0, mesh[corners[k]].normal, mesh[corners[k + 1u]].normal, mesh[corners[k + 2u]].normal);
}

fn radiance(primary: Ray, seed: u32) -> vec3f {
  var s = misPathTracerStart(primary, seed, view.index, MisPathTracerOptions(view.bounces, LIGHTS, 0u, true));
  let medium = SubsurfaceMedium(view.extinction, view.anisotropy, view.albedo);
  while (!s.done) {
    var hit = trace(s.ray);
    // The lamps light the scene but stay out of the picture.
    if (s.depth > 0u) { s.radiance += s.beta * lampsAlong(s.ray, hit.t, s.lastPdf); }
    if (hit.id == NONE) { s.radiance += s.beta * view.ambient; }
    s = misPathTracerStep(s, hit);
    if (s.done) { break; }
    var surface = material(hit.id);
    if (hit.id >= SOLID) {
      let normal = face(hit.id);
      let key = pcgHash(seed ^ pcgHash(view.index * 16u + s.depth));
      // A clear coat over the solid: some light bounces off it, the rest goes in.
      let shading = normalize((1.0 - hit.u - hit.v) * surface.a + hit.u * surface.b + hit.v * surface.c);
      let mirror = select(0.0, ggxSchlickFresnel(abs(dot(shading, s.ray.direction)), view.shine), view.shine > 0.0);
      let chance = select(0.0, 0.2 + 0.7 * mirror, view.shine > 0.0);
      if (pcgHashToUnit(pcgHash(key + 4u)) < chance) {
        s.beta /= chance;
        surface.colour = vec3f(view.shine);
        surface.roughness = view.roughness;
      } else {
        s.beta *= (1.0 - mirror) / (1.0 - chance);
        if (pcgHashToUnit(pcgHash(key + 5u)) >= view.weight) {
          // The rest of the weight is a plain matte surface.
          surface.colour = view.base;
        } else {
          let u = vec3f(pcgHashToUnit(pcgHash(key)), pcgHashToUnit(pcgHash(key + 1u)), pcgHashToUnit(pcgHash(key + 2u)));
          var walk = randomWalkSubsurfaceStart(rayAt(s.ray, hit.t) - normal * 2e-5, normal, medium, u, key + 3u);
          while (!walk.done) {
            hit = traceSolid(walk.ray, false);
            let found = hit.id != NONE;
            var leaving = false;
            if (found) {
              let t = triangles[hit.id];
              leaving = dot(cross(t.b - t.a, t.c - t.a), walk.ray.direction) > 0.0;
            }
            walk = randomWalkSubsurfaceStep(walk, medium, found, hit.t, leaving);
          }
          if (!walk.escaped) { break; }
          hit.id += SOLID;
          s.beta *= walk.throughput;
          // Carry on as if the eye had looked straight at the point where the light came in.
          let out = face(hit.id);
          s.ray = Ray(rayAt(walk.ray, hit.t) + out, 0.0, -out, 2.0);
          s.hit = SahBvhHit(1.0, hit.u, hit.v, hit.id, 0u);
          surface = material(hit.id);
        }
      }
    }
    var light: SahBvhTriangle;
    var emission: vec3f;
    if (s.lightId != NONE) {
      light = triangle(s.lightId);
      emission = glow(s.lightId / 2u, rayAt(s.ray, s.hit.t));
    }
    s = misPathTracerShade(s, triangle(hit.id), surface, light, emission);
    if (s.shadow) { s = misPathTracerStep(s, traceSolid(s.ray, true)); }
  }
  return s.radiance;
}

@compute @workgroup_size(8, 8) fn cs_main(@builtin(global_invocation_id) tid: vec3u) {
  if (any(tid.xy >= view.size)) { return; }
  let i = tid.x + tid.y * view.size.x;
  let seed = sobolOwenHashCombine(7u, i);
  let xy = (vec2f(tid.xy) + sobolOwen2d(view.index, seed) - 0.5 * vec2f(view.size)) * (2.0 * view.scale / f32(view.size.y));
  let f = normalize(view.aim - view.eye);
  let r = normalize(cross(f, vec3f(0.0, 1.0, 0.0)));
  let c = radiance(Ray(view.eye, 1e-4, normalize(f + xy.x * r - xy.y * cross(r, f)), 1e20), seed);
  let last = select(mean[i], vec4f(0.0), view.index == 0u);
  mean[i] = last + (vec4f(c, 1.0) - last) / f32(view.index + 1u);
}
