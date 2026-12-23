// A burner under a steel ball: the flame splits around it and the smoke closes again above.
import { FireSmokeGrid, fireSmokeUv, fireSmokeSmooth } from "../fire-smoke-solver.wgsl";
import { blackbodyColor } from "../../blackbody-color/blackbody-color.wgsl";
import { volumeSegmentStart, volumeSegmentStep } from "../../volume-segment/segment.wgsl";
import { Ray, rayAt, rayAabb, raySphere } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { orbitEye, orbitRay } from "../../page-support/orbit.wgsl";
struct View { size: vec2f, pad: vec2f, ball: vec3f, radius: f32, orbit: vec3f, pad1: f32 }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<uniform> grid: FireSmokeGrid;
@group(0) @binding(2) var gas: texture_3d<f32>;
@group(0) @binding(3) var samp: sampler;
fn glow(g: vec4f) -> vec3f { return blackbodyColor(g.x + 293.0, 1500.0) * g.w * 62.0; }
fn encode(c: vec3f) -> vec3f { return select(1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055, 12.92 * c, c <= vec3f(0.0031308)); }
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = (pos.xy - 0.5 * view.size) * vec2f(1, -1) / min(view.size.y, view.size.x * 0.8);
  let front = vec3f(0.0, 0.72, 3.0);
  let pivot = vec3f(0.0, 0.72, 0.0);
  let toward = normalize(vec3f(uv * 0.44, -1.0) + vec3f(0, -0.012, 0));
  let ray = Ray(orbitEye(front, pivot, view.orbit), 0.0, orbitRay(toward, front, pivot, view.orbit), 100.0);
  var back = vec3f(0.010, 0.012, 0.017) * (1.0 - 0.5 * length(uv));
  var end = 100.0;
  let hit = raySphere(ray, view.ball, view.radius);
  if (hit.hit) {
    end = hit.t;
    let p = rayAt(ray, hit.t);
    let n = (p - view.ball) / view.radius;
    let r = reflect(ray.direction, n);
    // Brushed steel: add up the glow the mirror direction and the normal pass through.
    var seen = vec3f(0.0);
    for (var i = 1; i <= 14; i++) {
      let s = 0.045 * f32(i);
      seen += 0.75 * glow(textureSampleLevel(gas, samp, fireSmokeUv(grid, p + r * s), 0.0)) * 0.045;
      seen += 0.35 * glow(textureSampleLevel(gas, samp, fireSmokeUv(grid, p + n * s), 0.0)) * 0.045;
    }
    let rim = pow(1.0 - max(dot(n, -ray.direction), 0.0), 4.0);
    back = vec3f(0.012, 0.014, 0.019) * (1.0 + 2.0 * max(n.y, 0.0)) + seen * mix(vec3f(0.50, 0.47, 0.44), vec3f(1.0), rim) + vec3f(0.05, 0.06, 0.08) * rim;
  }
  let span = rayAabb(ray, grid.origin, grid.origin + grid.size * grid.cell);
  var acc = volumeSegmentStart();
  let last = min(span.y, end);
  let ds = grid.cell * 0.6;
  // Interleaved gradient noise (Jimenez 2014): neighbouring rays start at different depths.
  let jitter = fract(52.9829189 * fract(dot(pos.xy, vec2f(0.06711056, 0.00583715))));
  for (var t = span.x; t < last; t += ds) {
    let step = min(ds, last - t);
    let p = rayAt(ray, t + jitter * step);
    let g = fireSmokeSmooth(gas, samp, grid, p);
    let top = 1.0 - smoothstep(0.80, 1.0, fireSmokeUv(grid, p).y);
    let smoke = 5.0 * g.y * top;
    acc = volumeSegmentStep(acc, glow(g) * top + smoke * vec3f(0.055, 0.060, 0.072), smoke + 22.0 * g.w, step);
  }
  var c = acc.rgb + acc.w * back;
  // Very bright light stops being pure in colour: each channel spills a little into the others.
  c = vec3f(dot(c, vec3f(0.945, 0.045, 0.010)), dot(c, vec3f(0.028, 0.950, 0.022)), dot(c, vec3f(0.012, 0.045, 0.943)));
  return vec4f(encode(1.0 - exp(-1.25 * c)), 1.0);
}
