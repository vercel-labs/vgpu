// A torch, once simulated. The bar below is the loop: the bright part of it is where the end is laid over the start.
import { VolumeLoop, volumeLoopSample } from "../volume-loop.wgsl";
import { blackbodyColor } from "../../blackbody-color/blackbody-color.wgsl";
import { volumeSegmentStart, volumeSegmentStep } from "../../volume-segment/segment.wgsl";
import { Ray, rayAt, rayAabb } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { orbitEye, orbitRay } from "../../page-support/orbit.wgsl";
struct View { size: vec2f, time: f32, done: f32, orbit: vec3f, overlap: f32 }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<uniform> loop_: VolumeLoop;
@group(0) @binding(2) var recording: texture_3d<f32>;
@group(0) @binding(3) var samp: sampler;
fn encode(c: vec3f) -> vec3f { return select(1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055, 12.92 * c, c <= vec3f(0.0031308)); }
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = (pos.xy - 0.5 * view.size) * vec2f(1, -1) / min(view.size.y, view.size.x * 0.8);
  let front = vec3f(0.0, 0.56, 3.0);
  let pivot = vec3f(0.0, 0.56, 0.0);
  let ray = Ray(orbitEye(front, pivot, view.orbit), 0.0, orbitRay(normalize(vec3f(uv * 0.46, -1.0)), front, pivot, view.orbit), 100.0);
  let low = vec3f(-0.4, 0.0, -0.4);
  let extent = vec3f(0.8, 1.2, 0.8);
  let span = rayAabb(ray, low, low + extent);
  var acc = volumeSegmentStart();
  let ds = 0.009;
  // Interleaved gradient noise (Jimenez 2014): neighbouring rays start at different depths.
  let jitter = fract(52.9829189 * fract(dot(pos.xy, vec2f(0.06711056, 0.00583715))));
  for (var t = span.x + jitter * ds; t < span.y; t += ds) {
    let q = (rayAt(ray, t) - low) / extent;
    // Flames rise at a metre and a half a second or so.
    let v = volumeLoopSample(loop_, recording, samp, q, view.time, vec3f(0.0, 1.5 / extent.y, 0.0));
    if (v.r + v.b < 0.01) { continue; }
    let flame = v.r * v.r * 0.4;
    let top = 1.0 - smoothstep(0.80, 1.0, q.y);
    let smoke = 6.0 * v.b * top;
    acc = volumeSegmentStep(acc, blackbodyColor(v.g * 1500.0 + 293.0, 1500.0) * flame * 95.0 * top + smoke * vec3f(0.05, 0.055, 0.066), smoke + 20.0 * flame, ds);
  }
  var c = acc.rgb + acc.w * vec3f(0.010, 0.012, 0.017) * (1.0 - 0.5 * length(uv));
  let wide = 0.46;
  let bar = vec2f(uv.x / wide * 0.5 + 0.5, (uv.y + 0.455) / 0.0045);
  if (bar.x > 0.0 && bar.x < 1.0 && abs(bar.y) < 1.0) {
    c = vec3f(0.035) + vec3f(0.05, 0.075, 0.12) * f32(bar.x < view.overlap && view.done >= 1.0);
    let at = select(view.done, fract(view.time / loop_.seconds), view.done >= 1.0);
    if (view.done < 1.0 && bar.x < at) { c = vec3f(0.30, 0.13, 0.03); }
    if (view.done >= 1.0 && abs(bar.x - at) < 0.004) { c = vec3f(1.0, 0.62, 0.25); }
  }
  c = vec3f(dot(c, vec3f(0.945, 0.045, 0.010)), dot(c, vec3f(0.028, 0.950, 0.022)), dot(c, vec3f(0.012, 0.045, 0.943)));
  return vec4f(encode(1.0 - exp(-1.25 * c)), 1.0);
}
