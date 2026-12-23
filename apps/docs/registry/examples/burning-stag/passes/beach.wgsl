// Sky, sea, and wet sand that mirrors what stands on it.
import { Camera, SUNSET, viewRay, dusk } from "../burning-stag.wgsl";
import { VolumeLamp, volumeLampIrradiance } from "../../../volume-lighting/volume-lighting.wgsl";
import { simplexNoise2, simplexNoise3 } from "../../../simplex-noise/simplex-noise.wgsl";
import { cellularNoise2 } from "../../../cellular-noise/cellular-noise.wgsl";
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var mirror: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var<storage, read> lamp: VolumeLamp;
const SURF = -15.5;
@vertex fn vs_main(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 1.0, 1.0);
}
// What the mirror shows, smeared up and down the way ripples smear it. The mirror's alpha is depth, 40 for nothing.
fn reflected(at: vec2f, d: vec3f, tilt: vec2f, smear: f32, shift: f32) -> vec3f {
  let sky = dusk(vec3f(d.x + tilt.x * 0.35, abs(d.y) + 0.2 * abs(tilt.y) + 0.012, d.z), camera.time);
  var seen = vec4f(0.0);
  for (var i = 0; i < 10; i++) {
    let k = (f32(i) + shift) / 10.0 * 2.0 - 1.0;
    let uv = at + vec2f(tilt.x * 0.030 * (1.0 + 0.4 * k), tilt.y * 0.055 + k * smear);
    let m = textureSampleLevel(mirror, samp, clamp(uv, vec2f(0.001), vec2f(0.999)), 0.0);
    seen += vec4f(m.rgb, m.a) * (1.0 - 0.55 * k * k);
  }
  // Weights of the ten taps.
  seen /= 8.18;
  return seen.rgb + seen.a * sky;
}
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let at = pos.xy / camera.size;
  let toward = viewRay(camera, at);
  let d = normalize(toward);
  if (d.y >= -0.0012) { return vec4f(dusk(d, camera.time), 60.0); }
  let t = -camera.eye.y / d.y;
  let p = camera.eye + d * t;
  let depth = min(t / length(toward), 60.0);
  // Interleaved gradient noise (Jimenez 2014) spreads the taps of neighbouring pixels.
  let shift = fract(52.9829189 * fract(dot(pos.xy, vec2f(0.06711056, 0.00583715))));
  let far = 1.0 - exp(-max(t - 20.0, 0.0) / 260.0);
  let horizon = dusk(vec3f(d.x, 0.004, d.z), camera.time);
  let edge = SURF + 0.9 * simplexNoise2(vec2f(p.x * 0.11, 0.05 * camera.time), 5u) + 0.35 * simplexNoise2(vec2f(p.x * 0.5, 0.11 * camera.time), 6u);
  if (p.z < edge) {
    // The sea: dark slopes facing us, dusk on the backs, one bright path under the last light.
    let q = vec2f(p.x * 0.55, p.z * 1.5 - 0.5 * camera.time);
    let wide = simplexNoise2(q * 0.35, 11u);
    let swell = wide + 0.55 * simplexNoise2(q, 12u) + 0.3 * simplexNoise2(q * vec2f(2.3, 2.7) + 0.2 * camera.time, 13u) * exp(-t / 110.0);
    let slope = 0.13 * swell;
    let f = 0.03 + 0.97 * pow(1.0 - clamp(-d.y + 0.05 + 0.5 * slope, 0.0, 1.0), 6.0);
    var c = mix(vec3f(0.006, 0.013, 0.027), dusk(vec3f(d.x + 0.05 * swell, abs(d.y) + 0.06 + 0.13 * max(slope, 0.0) * 2.0, d.z), camera.time), clamp(f, 0.0, 0.75));
    let path = pow(max(dot(normalize(vec3f(d.x, 0.0, d.z)), normalize(vec3f(SUNSET.x, 0.0, SUNSET.z))), 0.0), 60.0);
    c += vec3f(0.55, 0.15, 0.05) * path * smoothstep(0.45, 1.25, swell) * 0.8;
    // Two lines of surf, breaking and sliding in.
    for (var i = 0; i < 2; i++) {
      let along = f32(i) * 4.4;
      let roll = fract(0.045 * camera.time + 0.5 * f32(i));
      let line_ = edge - 0.4 - along - 2.2 * (1.0 - roll) + 0.5 * simplexNoise2(vec2f(p.x * 0.32 + 3.0 * f32(i), 0.1 * camera.time), 21u + u32(i));
      let off = p.z - line_;
      let torn = simplexNoise2(vec2f(p.x * 2.3, p.z * 4.0 + camera.time * 0.7), 23u) + 0.6 * simplexNoise2(vec2f(p.x * 7.0, p.z * 9.0 + camera.time), 24u);
      let crest = exp(-pow(off / (0.36 + 0.16 * roll), 2.0)) * smoothstep(-0.7, 0.5, torn + 0.45);
      let wash = smoothstep(-1.4, 0.0, -abs(off + 0.7)) * smoothstep(0.1, 0.9, torn) * 0.5;
      let life = sin(3.14159265 * clamp(roll * 1.1, 0.0, 1.0));
      let white = clamp(crest + wash * step(off, 0.1), 0.0, 1.0) * (0.35 + 0.65 * life);
      c = mix(c, vec3f(0.40, 0.39, 0.47), 0.92 * white);
      c *= 1.0 - 0.5 * exp(-pow((off - 0.34) / 0.16, 2.0)) * life;
    }
    return vec4f(mix(c, horizon, far), depth);
  }
  // The sand. A film of water lies over most of it; ribs and a few drier patches break the mirror.
  let near = exp(-t / 26.0);
  let broad = simplexNoise2(p.xz * vec2f(0.16, 0.42), 31u) + 0.5 * simplexNoise2(p.xz * vec2f(0.5, 1.4), 32u);
  // It stands in a hollow where the water stays.
  let film = clamp(smoothstep(-0.95, 0.1, broad + 0.5 * (1.0 - smoothstep(-9.0, 3.0, p.z))) + 0.8 * exp(-dot(p.xz, p.xz) / 9.0), 0.0, 1.0);
  let ribs = p.xz * vec2f(1.1, 6.5) + 0.6 * vec2f(simplexNoise2(p.xz * 0.9, 33u), simplexNoise2(p.xz * 0.7, 34u));
  let e = 0.16;
  let h0 = simplexNoise2(ribs, 35u);
  let run = vec2f(simplexNoise2(ribs + vec2f(e, 0.0), 35u) - h0, simplexNoise2(ribs + vec2f(0.0, e), 35u) - h0) / e;
  let small = p.xz * vec2f(9.0, 26.0);
  let s0 = simplexNoise2(small + 0.05 * camera.time, 36u);
  let tilt = (0.07 * run * near + 0.055 * vec2f(s0, simplexNoise2(small + 7.0, 37u)) * near) * mix(1.0, 0.45, film);
  let grit = simplexNoise2(p.xz * 60.0, 38u) * near;
  var albedo = mix(vec3f(0.235, 0.180, 0.140), vec3f(0.120, 0.088, 0.070), film) * (1.0 + 0.22 * h0 + 0.3 * grit);
  // Bits of shell and weed left by the tide.
  let bit = cellularNoise2(p.xz * vec2f(1.5, 2.1));
  let left = f32((bit.id & 7u) == 0u) * (1.0 - smoothstep(0.022, 0.05, bit.f1)) * near;
  albedo = mix(albedo, vec3f(0.020, 0.016, 0.014), left);
  let n = normalize(vec3f(-0.10 * run.x, 1.0, -0.16 * run.y));
  var c = albedo * (vec3f(0.155, 0.160, 0.205) + vec3f(0.30, 0.10, 0.05) * max(-n.z * 2.0, 0.0));
  c += albedo / 3.14159265 * volumeLampIrradiance(lamp, p, n);
  let fresnel = 0.035 + 0.965 * pow(1.0 - clamp(-d.y, 0.0, 1.0), 5.0);
  let shine = clamp(fresnel * 1.22 + 0.05, 0.0, 0.86) * mix(0.42, 1.0, film) * (1.0 - left);
  let smear = mix(0.060, 0.026, film) * (0.5 + 0.5 * near) * (1.0 + 0.5 * abs(run.y));
  c = mix(c, reflected(at, d, tilt, smear, shift), shine);
  // The last sheet of a wave slides up the sand and drains.
  let sheet = edge + 1.3 + 0.9 * sin(0.28 * camera.time) + 0.4 * simplexNoise2(vec2f(p.x * 0.6, 0.1 * camera.time), 41u);
  let lace = exp(-pow((p.z - sheet) / 0.07, 2.0)) * smoothstep(-0.3, 0.6, simplexNoise2(p.xz * vec2f(3.0, 6.0), 42u) + 0.3);
  c = mix(c, vec3f(0.20, 0.20, 0.26), 0.55 * lace);
  return vec4f(mix(c, horizon, far), depth);
}
