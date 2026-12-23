// March the recorded ash. The recording holds its large rolls; carved noise that travels with the flow adds the
// small ones.
import { Camera, viewRay, ashGlow, ASH_EXTINCTION, ASH_ALBEDO, ASH_FULL, SHADE_FALL } from "../ashfall.wgsl";
import { VolumeLoop, volumeLoopSample } from "../../../volume-loop/volume-loop.wgsl";
import { volumeLightingSun } from "../../../volume-lighting/volume-lighting.wgsl";
import { volumeSegmentStart, volumeSegmentStep } from "../../../volume-segment/segment.wgsl";
import { Ray, rayAt, rayAabb } from "../../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { SkyViewLut, skyViewLutSunLight } from "../../../sky-view-lut/sky-view-lut.wgsl";
import { AerialPerspectiveVolume, aerialPerspectiveVolumeSample } from "../../../aerial-perspective-volume/aerial-perspective-volume.wgsl";
struct Plume { origin: vec3f, cell: f32, extent: vec3f, time: f32, sky: vec3f, taken: f32 }
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<uniform> plume: Plume;
@group(0) @binding(2) var<uniform> loop_: VolumeLoop;
@group(0) @binding(3) var recording: texture_3d<f32>;
@group(0) @binding(4) var flow: texture_3d<f32>;
@group(0) @binding(5) var samp: sampler;
@group(0) @binding(6) var scene: texture_2d<f32>;
@group(0) @binding(7) var noise: texture_3d<f32>;
@group(0) @binding(8) var tiled: sampler;
@group(0) @binding(10) var<uniform> sky: SkyViewLut;
@group(0) @binding(11) var transmittance: texture_2d<f32>;
@group(0) @binding(12) var<uniform> air: AerialPerspectiveVolume;
@group(0) @binding(13) var inscatter: texture_3d<f32>;
@group(0) @binding(14) var clearness: texture_3d<f32>;
// The noise rides the flow for this long, then starts again from where it is. Ten turns fill the loop.
const TURNS = 10.0;
struct Drift { a: vec3f, b: vec3f, mix_: f32 }
// Two copies half a turn apart fade into each other, so the restart never shows (after Neyret, Advected Textures, 2003). Every turn has its own patch
// of noise, and they repeat with the loop.
fn drift(v: vec3f) -> Drift {
  let turn = loop_.seconds / TURNS;
  let t = plume.time / turn;
  let f = fract(t);
  let g = fract(t + 0.5);
  let patchA = floor(t) % TURNS;
  let patchB = floor(t + 0.5) % TURNS;
  return Drift(v * (f - 0.5) * turn - vec3f(0, 137.0, 53.0) * patchA, v * (g - 0.5) * turn - vec3f(0, 137.0, 53.0) * patchB + vec3f(311, 0, 97), abs(2.0 * f - 1.0));
}
// Push the lookup about by the noise, so every surface in the recording breaks into smaller rolls of its own.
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
fn recorded(p: vec3f, v: vec3f) -> vec4f {
  let r = volumeLoopSample(loop_, recording, samp, (p - plume.origin) / plume.extent, plume.time, v / plume.extent);
  return vec4f(r.x * r.x * ASH_FULL, r.yzw);
}
// Thin ash is eaten into shreds; thick ash keeps its body.
fn carve(smoke: f32, bite: f32) -> f32 {
  return smoothstep(0.0, 0.30, smoke - 0.06 - 0.75 * (1.0 - smoothstep(0.3, 1.8, smoke)) * (1.0 - bite));
}
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(scene));
  let at = pos.xy / ceil(camera.size * camera.plumeScale);
  let toward = viewRay(camera, at * camera.size);
  let stretch = length(toward);
  let ray = Ray(camera.eye, 0.0, toward / stretch, 1e6);
  var span = rayAabb(ray, plume.origin, plume.origin + plume.extent);
  span.y = min(span.y, textureLoad(scene, vec2i(at * size), 0).a * stretch);
  var acc = volumeSegmentStart();
  if (plume.taken == 0.0 || span.y <= span.x) { return acc; }
  let sun = skyViewLutSunLight(sky, transmittance, samp);
  // Interleaved gradient noise (Jimenez 2014): neighbouring rays start at different depths.
  let jitter = fract(52.9829189 * fract(dot(floor(pos.xy), vec2f(0.06711056, 0.00583715))));
  let cosine = dot(ray.direction, sky.sunDirection);
  var t = span.x + jitter * plume.cell;
  var depth = 0.0;
  var weight = 0.0;
  for (var i = 0; i < 200 && t < span.y; i++) {
    let p = rayAt(ray, t);
    let q = (p - plume.origin) / plume.extent;
    // xyz: the ash's usual way. w: the most ash this place ever holds; where that is none, take a long step.
    let usual = textureSampleLevel(flow, samp, q, 0.0);
    if (usual.w < 0.01) { t += plume.cell * 1.9; continue; }
    let v = usual.xyz;
    let r = recorded(p, v);
    if (r.x < 0.06) { t += plume.cell * 1.5; continue; }
    let ds = plume.cell * 0.7;
    let d = drift(v);
    let g = grain(p, d);
    var density = carve(recorded(p + g.push, v).x, g.bite);
    let edge = min(min(q.x, 1.4 * (1.0 - q.x)), min(q.z, 1.0 - q.z));
    density *= smoothstep(0.0, 0.16, edge) * smoothstep(0.0, 0.14, 1.0 - q.y);
    if (density > 0.002) {
      // One close look towards the sun shades each roll from its neighbour; the recording knows the rest.
      let s = p + sky.sunDirection * 34.0;
      let h = grain(s, d);
      let near = carve(recorded(s + h.push, v).x, h.bite) * 72.0;
      let shade = 0.72 * SHADE_FALL * -log(max(r.y, 0.004)) + ASH_EXTINCTION * near * 0.62;
      let extinction = ASH_EXTINCTION * density;
      let powder = 1.0 - 0.45 * exp(-3.0 * density);
      // The hot core shows through gaps between the darker rolls.
      var glow = ashGlow(500.0 + 500.0 * r.w, r.x);
      if (glow.r > 0.0) { glow *= 2.6 * (1.0 - smoothstep(0.28, 0.56, g.bite)); }
      let source = glow * density + extinction * ASH_ALBEDO * (plume.sky * r.z * powder + sun * volumeLightingSun(shade, cosine) * 3.1);
      let before = acc.w;
      acc = volumeSegmentStep(acc, source, extinction, ds);
      depth += (before - acc.w) * t;
      weight += before - acc.w;
      if (acc.w < 0.03) { break; }
    }
    // Stride past places shredded to nothing, so rays that graze the ash do not hold up the rest.
    t += select(plume.cell * 1.1, ds, density > 0.002);
  }
  if (weight > 0.0) {
    // Air between the eye and the ash.
    let a = aerialPerspectiveVolumeSample(air, inscatter, clearness, samp, at, depth / weight);
    acc = vec4f(acc.rgb * a.transmittance + a.inscatter * (1.0 - acc.w), acc.w);
  }
  return acc;
}
