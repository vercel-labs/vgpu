// March the flames and smoke in front of a picture whose alpha holds its depth.
import { Camera, viewRay, flameGlow, gasExtinction, SMOKE } from "../burning-stag.wgsl";
import { FireSmokeGrid, fireSmokeUv, fireSmokeSmooth } from "../../../fire-smoke-solver/fire-smoke-solver.wgsl";
import { VolumeLightingBox, volumeLightingUv } from "../../../volume-lighting/volume-lighting.wgsl";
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
  let at = pos.xy / ceil(camera.size * camera.scale);
  let toward = viewRay(camera, at);
  let stretch = length(toward);
  let ray = Ray(camera.eye, 0.0, toward / stretch, 100.0);
  var span = rayAabb(ray, grid.origin, grid.origin + grid.size * grid.cell);
  span.y = min(span.y, textureLoad(scene, vec2i(at * vec2f(textureDimensions(scene))), 0).a * stretch);
  var acc = volumeSegmentStart();
  if (span.y <= span.x) { return acc; }
  let ds = grid.cell * 0.65;
  // Interleaved gradient noise (Jimenez 2014): neighbouring rays start at different depths.
  let jitter = fract(52.9829189 * fract(dot(floor(pos.xy), vec2f(0.06711056, 0.00583715))));
  for (var t = span.x; t < span.y; t += ds) {
    let step = min(ds, span.y - t);
    let p = rayAt(ray, t + jitter * step);
    let uv = fireSmokeUv(grid, p);
    let rough = textureSampleLevel(gas, samp, uv, 0.0);
    if (rough.y + rough.w < 0.001) { continue; }
    let g = fireSmokeSmooth(gas, samp, grid, p);
    let edge = min(min(uv.x, 1.0 - uv.x), 2.0 * min(uv.z, 1.0 - uv.z));
    let fade = smoothstep(0.0, 0.13, edge) * (1.0 - smoothstep(0.74, 0.98, uv.y));
    let l = textureSampleLevel(light, samp, volumeLightingUv(box, p), 0.0).rgb;
    let lit = SMOKE * g.y * vec3f(0.34, 0.32, 0.32) * (l + vec3f(0.058, 0.066, 0.115));
    acc = volumeSegmentStep(acc, (flameGlow(g) + lit) * fade, gasExtinction(g) * fade, step);
    if (acc.w < 0.005) { break; }
  }
  return acc;
}
