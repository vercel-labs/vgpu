// Entry shader of the GPU tests of `ray-primitive-intersections.wgsl` (gpu.test.ts, through probe.ts).
// Renders a 64 x 1 rgba32float target: texel i evaluates `batch.cases[i]`. `probe.mode` picks the test:
//   0: rayTriangle(ray, a, b, c) -> (t, u, v, hit)
//   1: rayAabb(ray, a, b)        -> (near, far, 0, near <= far)
//   2: raySphere(ray, a, radius) -> (t, u, v, hit)
//   3: rayPlane(ray, a, offset)  -> (t, u, v, hit)
//   4: rayAt(ray, radius)        -> (point, 0)
//   5: rayInverseDirection(ray.direction) -> (inverse, 0)
import { Ray, RayHit, rayAabb, rayAt, rayInverseDirection, rayPlane, raySphere, rayTriangle } from "./ray-primitive-intersections.wgsl";

struct Case {
  ray: Ray,
  a: vec3f, radius: f32,
  b: vec3f, offset: f32,
  c: vec3f, _pad: f32,
}
struct Batch { cases: array<Case, 64> }
struct Probe { mode: u32 }

@group(0) @binding(0) var<uniform> batch: Batch;
@group(0) @binding(1) var<uniform> probe: Probe;

fn packHit(h: RayHit) -> vec4f {
  return vec4f(h.t, h.u, h.v, select(0.0, 1.0, h.hit));
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let c = batch.cases[u32(floor(frag.x))];
  switch probe.mode {
    case 0u: { return packHit(rayTriangle(c.ray, c.a, c.b, c.c)); }
    case 1u: {
      let range = rayAabb(c.ray, c.a, c.b);
      return vec4f(range, 0.0, select(0.0, 1.0, range.x <= range.y));
    }
    case 2u: { return packHit(raySphere(c.ray, c.a, c.radius)); }
    case 3u: { return packHit(rayPlane(c.ray, c.a, c.offset)); }
    case 4u: { return vec4f(rayAt(c.ray, c.radius), 0.0); }
    default: { return vec4f(rayInverseDirection(c.ray.direction), 0.0); }
  }
}
