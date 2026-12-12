// Divergence-free velocity fields for smoke, dust and particles, from Bridson, Hourihan and Nordenstam,
// "Curl-Noise for Procedural Fluid Flow" (SIGGRAPH 2007): the velocity is the curl of a vector potential
// psi = (N1, N2, N3), so it has no sources or sinks and particles swirl without bunching up. The three
// components are `perlinNoise3Gradient` (improved-perlin-noise) with seeds seed, seed + 1, seed + 2, each
// drifting with time along its own direction; the curl of any smooth potential is divergence-free, at
// every time. Pure module: functions only, no bindings.
//
//   v = (dN3/dy - dN2/dz, dN1/dz - dN3/dx, dN2/dx - dN1/dy)
//
// Scale `position` to set the size of the swirls (one lattice cell is one eddy) and scale the result
// for the speed: |v| is about 1 to 3 per lattice cell, so multiply by your position scale for world units.
// With `time` fixed (0) the field stands still; add your own motion to `position` instead.
import { perlinNoise3Gradient } from "../improved-perlin-noise/improved-perlin-noise.wgsl";

// The drift of each potential component per unit of time.
const CURL_NOISE_DRIFT_0 = vec3f(0.31, 0.17, 0.47);
const CURL_NOISE_DRIFT_1 = vec3f(-0.23, 0.41, 0.13);
const CURL_NOISE_DRIFT_2 = vec3f(0.19, -0.37, 0.29);

// The curl of a potential whose components have gradients g0, g1, g2.
export fn curlNoiseCurl(g0: vec3f, g1: vec3f, g2: vec3f) -> vec3f {
  return vec3f(g2.y - g1.z, g0.z - g2.x, g1.x - g0.y);
}

// The velocity at `position` and `time` (seconds, or any unit of your clock). Seeds s, s + 1, s + 2 are
// the three components, so step seeds by 3 for unrelated fields.
export fn curlNoise3(position: vec3f, time: f32, seed: u32) -> vec3f {
  let g0 = perlinNoise3Gradient(position + time * CURL_NOISE_DRIFT_0, seed).xyz;
  let g1 = perlinNoise3Gradient(position + time * CURL_NOISE_DRIFT_1, seed + 1u).xyz;
  let g2 = perlinNoise3Gradient(position + time * CURL_NOISE_DRIFT_2, seed + 2u).xyz;
  return curlNoiseCurl(g0, g1, g2);
}
