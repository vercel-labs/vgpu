// March the ash. The grid holds its large rolls; carved noise that travels with the flow adds the small ones.
import { Camera, viewRay, ashGlow, ASH_EXTINCTION, ASH_ALBEDO } from "../ashfall.wgsl";
import { FireSmokeGrid, fireSmokeUv, fireSmokeVelocityUv } from "../../../fire-smoke-solver/fire-smoke-solver.wgsl";
import { VolumeLightingBox, volumeLightingUv, volumeLightingSun } from "../../../volume-lighting/volume-lighting.wgsl";
import { volumeSegmentStart, volumeSegmentStep } from "../../../volume-segment/segment.wgsl";
import { Ray, rayAt, rayAabb } from "../../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { SkyViewLut, skyViewLutSunLight } from "../../../sky-view-lut/sky-view-lut.wgsl";
import { AerialPerspectiveVolume, aerialPerspectiveVolumeSample } from "../../../aerial-perspective-volume/aerial-perspective-volume.wgsl";
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<uniform> grid: FireSmokeGrid;
@group(0) @binding(2) var<uniform> box: VolumeLightingBox;
@group(0) @binding(3) var gas: texture_3d<f32>;
@group(0) @binding(4) var light: texture_3d<f32>;
@group(0) @binding(5) var samp: sampler;
@group(0) @binding(6) var scene: texture_2d<f32>;
@group(0) @binding(7) var velocity: texture_3d<f32>;
@group(0) @binding(8) var noise: texture_3d<f32>;
@group(0) @binding(9) var tiled: sampler;
@group(0) @binding(10) var<uniform> sky: SkyViewLut;
@group(0) @binding(11) var transmittance: texture_2d<f32>;
@group(0) @binding(12) var<uniform> air: AerialPerspectiveVolume;
@group(0) @binding(13) var inscatter: texture_3d<f32>;
@group(0) @binding(14) var clearness: texture_3d<f32>;
const TURN = 7.0;
struct Drift { a: vec3f, b: vec3f, mix_: f32 }
// The noise rides the flow for TURN seconds, then starts again from where it is. Two copies half a turn
// apart fade into each other, so the restart never shows.
fn drift(p: vec3f, time: f32) -> Drift {
  let v = vec3f(textureSampleLevel(velocity, samp, fireSmokeVelocityUv(grid, p, 0u), 0.0).x,
    textureSampleLevel(velocity, samp, fireSmokeVelocityUv(grid, p, 1u), 0.0).y,
    textureSampleLevel(velocity, samp, fireSmokeVelocityUv(grid, p, 2u), 0.0).z);
  let t = time / TURN;
  let f = fract(t);
  let g = fract(t + 0.5);
  return Drift(v * (f - 0.5) * TURN - vec3f(0, 137.0, 53.0) * floor(t), v * (g - 0.5) * TURN - vec3f(0, 137.0, 53.0) * floor(t + 0.5) + vec3f(311, 0, 97), abs(2.0 * f - 1.0));
}
// Push the lookup about by the noise, so every surface in the grid breaks into smaller rolls of its own.
struct Grain { push: vec3f, bite: f32 }
fn grainAt(q: vec3f) -> Grain {
  let broad = textureSampleLevel(noise, tiled, q / 610.0, 0.0);
  let fine = textureSampleLevel(noise, tiled, q / 233.0, 0.0);
  return Grain(42.0 * (broad.gba - 0.5) + 23.0 * (fine.bga - 0.5), broad.b * 0.45 + fine.g * 0.35 + fine.b * 0.20);
}
fn grain(p: vec3f, d: Drift) -> Grain {
  let a = grainAt(p - d.a);
  let b = grainAt(p - d.b);
  return Grain(mix(a.push, b.push, d.mix_), mix(a.bite, b.bite, d.mix_));
}
fn smokeAt(p: vec3f) -> f32 { return textureSampleLevel(gas, samp, fireSmokeUv(grid, p), 0.0).y; }
fn ash(p: vec3f, d: Drift) -> f32 {
  let g = grain(p, d);
  let smoke = smokeAt(p + g.push);
  // Thin ash is eaten into shreds; thick ash keeps its body.
  let carve = 0.75 * (1.0 - smoothstep(0.3, 1.8, smoke));
  return smoothstep(0.0, 0.30, smoke - 0.06 - carve * (1.0 - g.bite));
}
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(scene));
  let at = pos.xy / ceil(camera.size * camera.plumeScale);
  let toward = viewRay(camera, at * camera.size);
  let stretch = length(toward);
  let ray = Ray(camera.eye, 0.0, toward / stretch, 1e6);
  var span = rayAabb(ray, grid.origin, grid.origin + grid.size * grid.cell);
  span.y = min(span.y, textureLoad(scene, vec2i(at * size), 0).a * stretch);
  var acc = volumeSegmentStart();
  if (span.y <= span.x) { return acc; }
  let sun = skyViewLutSunLight(sky, transmittance, samp);
  // Interleaved gradient noise (Jimenez 2014): neighbouring rays start at different depths.
  let jitter = fract(52.9829189 * fract(dot(floor(pos.xy), vec2f(0.06711056, 0.00583715))));
  let cosine = dot(ray.direction, sky.sunDirection);
  let extent = grid.size * grid.cell;
  var t = span.x + jitter * grid.cell;
  var depth = 0.0;
  var weight = 0.0;
  for (var i = 0; i < 260 && t < span.y; i++) {
    let p = rayAt(ray, t);
    let g = textureSampleLevel(gas, samp, fireSmokeUv(grid, p), 0.0);
    if (g.y < 0.01) { t += grid.cell * 1.4; continue; }
    let ds = grid.cell * 0.5;
    let d = drift(p, camera.time);
    var density = ash(p, d);
    let q = (p - grid.origin) / extent;
    let edge = min(min(q.x, 1.4 * (1.0 - q.x)), min(q.z, 1.0 - q.z));
    density *= smoothstep(0.0, 0.16, edge) * smoothstep(0.0, 0.14, 1.0 - q.y);
    if (density > 0.002) {
      let l = textureSampleLevel(light, samp, volumeLightingUv(box, p), 0.0);
      // Two close looks towards the sun shade each roll from its neighbour; the grid knows the rest.
      var near = 0.0;
      for (var k = 0; k < 3; k++) {
        let s = p + sky.sunDirection * (14.0 + 24.0 * f32(k));
        near += ash(s, d) * 24.0;
      }
      let shade = 0.72 * l.a + ASH_EXTINCTION * near * 0.62;
      let extinction = ASH_EXTINCTION * density;
      let powder = 1.0 - 0.45 * exp(-3.0 * density);
      // The hot core shows through gaps between the darker rolls.
      var glow = ashGlow(g);
      if (glow.r > 0.0) { glow *= 2.6 * (1.0 - smoothstep(0.28, 0.56, grain(p, d).bite)); }
      let source = glow * density + extinction * ASH_ALBEDO * (l.rgb * powder + sun * volumeLightingSun(shade, cosine) * 3.1);
      let before = acc.w;
      acc = volumeSegmentStep(acc, source, extinction, ds);
      depth += (before - acc.w) * t;
      weight += before - acc.w;
      if (acc.w < 0.01) { break; }
    }
    t += ds;
  }
  if (weight > 0.0) {
    // Air between the eye and the ash.
    let a = aerialPerspectiveVolumeSample(air, inscatter, clearness, samp, at, depth / weight);
    acc = vec4f(acc.rgb * a.transmittance + a.inscatter * (1.0 - acc.w), acc.w);
  }
  return acc;
}
