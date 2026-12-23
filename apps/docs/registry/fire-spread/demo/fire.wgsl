// The flames over the timber, on a dark floor they light.
import { FireSmokeGrid, fireSmokeUv, fireSmokeSmooth } from "../../fire-smoke-solver/fire-smoke-solver.wgsl";
import { VolumeLightingBox, VolumeLamp, volumeLampIrradiance, volumeLightingUv } from "../../volume-lighting/volume-lighting.wgsl";
import { blackbodyColor } from "../../blackbody-color/blackbody-color.wgsl";
import { volumeSegmentStart, volumeSegmentStep } from "../../volume-segment/segment.wgsl";
import { Ray, rayAt, rayAabb } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { View } from "./view-shared.wgsl";
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<uniform> grid: FireSmokeGrid;
@group(0) @binding(2) var<uniform> box: VolumeLightingBox;
@group(0) @binding(3) var gas: texture_3d<f32>;
@group(0) @binding(4) var light: texture_3d<f32>;
@group(0) @binding(5) var samp: sampler;
@group(0) @binding(6) var scene: texture_2d<f32>;
@group(0) @binding(7) var<storage, read> lamp: VolumeLamp;
fn encode(c: vec3f) -> vec3f { return select(1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055, 12.92 * c, c <= vec3f(0.0031308)); }
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(scene));
  let uv = (pos.xy / size * 2.0 - 1.0) * vec2f(view.aspect, -1.0) / view.focal;
  let toward = view.forward + view.right * uv.x + view.up * uv.y;
  let stretch = length(toward);
  let ray = Ray(view.eye, 0.0, toward / stretch, 100.0);
  let seen = textureLoad(scene, vec2i(pos.xy), 0);
  var back = seen.rgb;
  var end = seen.a * stretch;
  if (seen.a > 50.0) {
    back = vec3f(0.012, 0.014, 0.019);
    if (ray.direction.y < 0.0) {
      let t = -view.eye.y / ray.direction.y;
      let p = rayAt(ray, t);
      back = mix(vec3f(0.10, 0.098, 0.095) / 3.14159265 * volumeLampIrradiance(lamp, p, vec3f(0, 1, 0)) + vec3f(0.012, 0.014, 0.018), back, smoothstep(1.0, 5.0, length(p.xz)));
      end = t;
    }
  }
  let span = rayAabb(ray, grid.origin, grid.origin + grid.size * grid.cell);
  let last = min(span.y, end);
  var acc = volumeSegmentStart();
  let ds = grid.cell * 0.6;
  // Interleaved gradient noise (Jimenez 2014): neighbouring rays start at different depths.
  let jitter = fract(52.9829189 * fract(dot(pos.xy, vec2f(0.06711056, 0.00583715))));
  for (var t = span.x; t < last; t += ds) {
    let step = min(ds, last - t);
    let p = rayAt(ray, t + jitter * step);
    let rough = textureSampleLevel(gas, samp, fireSmokeUv(grid, p), 0.0);
    if (rough.y + rough.w < 0.0008) { continue; }
    let g = fireSmokeSmooth(gas, samp, grid, p);
    let top = 1.0 - smoothstep(0.82, 1.0, fireSmokeUv(grid, p).y);
    let smoke = 3.6 * g.y;
    let glow = blackbodyColor(g.x + 293.0, 1500.0) * g.w * 190.0;
    let l = textureSampleLevel(light, samp, volumeLightingUv(box, p), 0.0).rgb;
    acc = volumeSegmentStep(acc, (glow + smoke * vec3f(0.6) * (l + vec3f(0.05, 0.06, 0.08))) * top, (smoke + 24.0 * g.w) * top, step);
    if (acc.w < 0.005) { break; }
  }
  var c = acc.rgb + acc.w * back;
  // Very bright light stops being pure in colour: each channel spills a little into the others.
  c = vec3f(dot(c, vec3f(0.945, 0.045, 0.010)), dot(c, vec3f(0.028, 0.950, 0.022)), dot(c, vec3f(0.012, 0.045, 0.943)));
  return vec4f(encode(1.0 - exp(-1.2 * c)), 1.0);
}
