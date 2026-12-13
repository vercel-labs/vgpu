import { perlinGradientAt, perlinFade } from "../improved-perlin-noise/improved-perlin-noise.wgsl";
import { cellularNoise3Tiled } from "../cellular-noise/cellular-noise.wgsl";

fn cloudGradient(p: vec3f) -> f32 {
  let f = fract(p);
  let w = perlinFade(f);
  var corners: array<f32, 8>;
  for (var i = 0; i < 8; i++) {
    let offset = vec3i(i & 1, (i >> 1u) & 1, i >> 2u);
    let gradient = perlinGradientAt((vec3i(p) + offset) % vec3i(4), 0u);
    corners[i] = dot(gradient, f - vec3f(offset));
  }
  let lo = mix(mix(corners[0], corners[1], w.x), mix(corners[2], corners[3], w.x), w.y);
  let hi = mix(mix(corners[4], corners[5], w.x), mix(corners[6], corners[7], w.x), w.y);
  return saturate(0.5 + 0.5 * mix(lo, hi, w.z));
}

fn cloudBand(p: vec3f, k: i32) -> f32 {
  return saturate(1.0 - cellularNoise3Tiled(p * f32(k), vec3i(k)).f1);
}

export fn perlinWorleyDilate(p: f32, w: vec3f) -> f32 {
  return mix(p, 1.0, dot(w, vec3f(4,2,1)) / 7.0);
}

export fn perlinWorleyErode(d: f32, w: vec3f) -> f32 {
  let threshold = dot(w, vec3f(4,2,1)) / 14.0;
  return saturate((d - threshold) / (1.0 - threshold));
}

export fn perlinWorley3(point: vec3f) -> vec4f {
  let p = fract(point);
  let w = vec3f(cloudBand(p,8), cloudBand(p,16), cloudBand(p,32));
  return vec4f(perlinWorleyDilate(cloudGradient(p * 4.0), w), w);
}

export fn perlinWorleyDetail(point: vec3f) -> vec3f {
  let p = fract(point);
  return vec3f(cloudBand(p,4), cloudBand(p,8), cloudBand(p,16));
}
