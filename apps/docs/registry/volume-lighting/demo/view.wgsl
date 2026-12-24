import { VolumeLightingBox, volumeLightingUv, volumeLightingSun } from "../volume-lighting.wgsl";
import { volumeSegmentStart, volumeSegmentStep } from "../../volume-segment/segment.wgsl";
import { Ray, rayAt, rayAabb } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { orbitEye, orbitRay } from "../../page-support/orbit.wgsl";
struct View { size: vec2f, pad: vec2f, orbit: vec3f, pad1: f32 }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<uniform> box: VolumeLightingBox;
@group(0) @binding(2) var medium: texture_3d<f32>;
@group(0) @binding(3) var light: texture_3d<f32>;
@group(0) @binding(4) var samp: sampler;
fn encode(c: vec3f) -> vec3f { return select(1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055, 12.92 * c, c <= vec3f(0.0031308)); }
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = (pos.xy - 0.5 * view.size) * vec2f(1, -1) / min(view.size.y, view.size.x * 0.8);
  let front = vec3f(0.0, 0.05, 4.2);
  let pivot = vec3f(0.0, 0.05, 0.0);
  let ray = Ray(orbitEye(front, pivot, view.orbit), 0.0, orbitRay(normalize(vec3f(uv * 0.62, -1.0)), front, pivot, view.orbit), 100.0);
  let span = rayAabb(ray, box.origin, box.origin + box.extent);
  let sky = mix(vec3f(0.030, 0.045, 0.085), vec3f(0.095, 0.120, 0.170), clamp(0.5 - uv.y, 0.0, 1.0));
  var acc = volumeSegmentStart();
  let ds = 0.016;
  // Interleaved gradient noise (Jimenez 2014): neighbouring rays start at different depths.
  let jitter = fract(52.9829189 * fract(dot(pos.xy, vec2f(0.06711056, 0.00583715))));
  let cosine = dot(ray.direction, box.sunDirection);
  for (var t = span.x + jitter * ds; t < span.y; t += ds) {
    let at = volumeLightingUv(box, rayAt(ray, t));
    let m = textureSampleLevel(medium, samp, at, 0.0);
    if (m.a + m.r < 1e-3) { continue; }
    let l = textureSampleLevel(light, samp, at, 0.0);
    // The one line that matters: what the grid says arrives, times what this bit of gas scatters.
    let source = m.rgb + 0.92 * m.a * (l.rgb + vec3f(5.6, 5.0, 4.1) * volumeLightingSun(l.a, cosine));
    acc = volumeSegmentStep(acc, source, m.a, ds);
    if (acc.w < 0.005) { break; }
  }
  return vec4f(encode(1.0 - exp(-1.3 * (acc.rgb + acc.w * sky))), 1.0);
}
