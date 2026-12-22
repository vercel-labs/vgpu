// For each cell, how much gas lies towards the sun, the sky and the lamp, and what light is left.
import { VolumeLightingBox, VolumeLamp, volumeLampFlux } from "../volume-lighting.wgsl";
@group(0) @binding(0) var<uniform> box: VolumeLightingBox;
@group(0) @binding(1) var medium: texture_3d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var<storage, read> lamp: VolumeLamp;
@group(0) @binding(4) var lightOut: texture_storage_3d<rgba16float, write>;

// Metres from `p` (box metres) to where the box ends along `d`.
fn exit(p: vec3f, d: vec3f) -> f32 {
  // A direction that runs along a face never leaves through it.
  let level = abs(d) < vec3f(1e-6);
  let t = select((select(vec3f(0.0), box.extent, d > vec3f(0.0)) - p) / select(d, vec3f(1.0), level), vec3f(1e9), level);
  return max(min(t.x, min(t.y, t.z)), 0.0);
}
// Optical depth from p along a unit direction for `reach` metres. Steps grow, so the nearest gas is sampled finest.
fn depthTowards(p: vec3f, d: vec3f, reach: f32) -> f32 {
  let n = f32(box.steps);
  var sum = 0.0;
  for (var i = 0.0; i < n; i += 1.0) {
    let a = i / n;
    let b = (i + 1.0) / n;
    let t = reach * 0.5 * (a * a + b * b);
    sum += textureSampleLevel(medium, samp, (p + d * t) / box.extent, 0.0).a * reach * (b * b - a * a);
  }
  return sum;
}
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= vec3u(box.size))) { return; }
  let p = (vec3f(id) + 0.5) / box.size * box.extent;
  var light = vec3f(0.0);
  if (max(lamp.power.r, max(lamp.power.g, lamp.power.b)) > 0.0) {
    let to = lamp.position - box.origin - p;
    let d = max(length(to), 1e-6);
    // The lamp is a ball: stop at its surface, or the gas that glows would shade itself.
    let depth = depthTowards(p, to / d, max(d - 0.7 * lamp.radius, 0.0));
    light += volumeLampFlux(lamp, box.origin + p) * exp(-depth);
  }
  var open = 0.0;
  if (any(box.sky > vec3f(0.0))) {
    // Straight up and four slanted looks stand for the whole sky.
    let up = vec3f(0, 1, 0);
    open = 0.36 * exp(-0.6 * depthTowards(p, up, exit(p, up)));
    for (var i = 0u; i < 4u; i++) {
      let s = normalize(select(vec3f(f32(i) - 1.0, 0.8, 0.0), vec3f(0.0, 0.8, f32(i) - 2.0), (i & 1u) == 1u));
      open += 0.16 * exp(-0.6 * depthTowards(p, s, exit(p, s)));
    }
  }
  light += box.sky * open;
  let shade = depthTowards(p, box.sunDirection, min(box.sunReach, exit(p, box.sunDirection)));
  textureStore(lightOut, id, vec4f(light, shade));
}
