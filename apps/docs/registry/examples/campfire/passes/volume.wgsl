// March the fire and smoke in front of the scene. rgb: light from the gas, a: how much shows through.
import { Camera, MOON, MOON_DIRECTION, axialDepth } from "../campfire.wgsl";
import { flameGlow, gasExtinction, SMOKE_ALBEDO, SMOKE_EXTINCTION } from "../flame.wgsl";
import { FireSmokeGrid, fireSmokeUv, fireSmokeSmooth } from "../../../fire-smoke-solver/fire-smoke-solver.wgsl";
import { VolumeLightingBox, volumeLightingUv, volumeLightingSun } from "../../../volume-lighting/volume-lighting.wgsl";
import { volumeSegmentStart, volumeSegmentStep } from "../../../volume-segment/segment.wgsl";
import { Ray, rayAt, rayAabb } from "../../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<uniform> grid: FireSmokeGrid;
@group(0) @binding(2) var<uniform> box: VolumeLightingBox;
@group(0) @binding(3) var gas: texture_3d<f32>;
@group(0) @binding(4) var light: texture_3d<f32>;
@group(0) @binding(5) var samp: sampler;
@group(0) @binding(6) var scene: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(scene));
  let at = pos.xy / ceil(camera.size * camera.fireScale);
  let uv = (at * 2.0 - 1.0) * vec2f(camera.aspect, -1.0) / camera.focal;
  let toward = camera.forward + camera.right * uv.x + camera.up * uv.y;
  let stretch = length(toward);
  let ray = Ray(camera.eye, 0.0, toward / stretch, 100.0);
  var span = rayAabb(ray, grid.origin, grid.origin + grid.size * grid.cell);
  span.y = min(span.y, textureLoad(scene, vec2i(at * size), 0).a * stretch);
  var acc = volumeSegmentStart();
  if (span.y <= span.x) { return acc; }
  let ds = max(grid.cell * 0.55, (span.y - span.x) / 300.0);
  // Interleaved gradient noise (Jimenez 2014): neighbouring rays start at different depths.
  let jitter = fract(52.9829189 * fract(dot(floor(pos.xy), vec2f(0.06711056, 0.00583715))));
  let cosine = dot(ray.direction, MOON_DIRECTION);
  let extent = grid.size * grid.cell;
  for (var t = span.x; t < span.y; t += ds) {
    let step = min(ds, span.y - t);
    let p = rayAt(ray, t + jitter * step);
    let rough = textureSampleLevel(gas, samp, fireSmokeUv(grid, p), 0.0);
    if (rough.y + rough.w < 0.0008) { continue; }
    let g = fireSmokeSmooth(gas, samp, grid, p);
    // Thin the gas towards the open sides of the box so its walls never show.
    let q = (p - grid.origin) / extent;
    let edge = min(min(q.x, 1.0 - q.x), min(q.z, 1.0 - q.z));
    let fade = smoothstep(0.0, 0.10, edge) * smoothstep(0.0, 0.16, 1.0 - q.y);
    let l = textureSampleLevel(light, samp, volumeLightingUv(box, p), 0.0);
    let smoke = SMOKE_EXTINCTION * g.y;
    let lit = SMOKE_ALBEDO * smoke * (l.rgb + MOON * volumeLightingSun(l.a, cosine) * 6.0);
    acc = volumeSegmentStep(acc, (flameGlow(g) + lit) * fade, gasExtinction(g) * fade, step);
    if (acc.w < 0.004) { break; }
  }
  return acc;
}
