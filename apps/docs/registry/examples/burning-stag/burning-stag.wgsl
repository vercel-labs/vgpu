// What the passes share: the camera, the light of the evening, and how the fire looks.
import { blackbodyColor } from "../../blackbody-color/blackbody-color.wgsl";
import { simplexNoise2 } from "../../simplex-noise/simplex-noise.wgsl";

export struct Camera {
  eye: vec3f, focal: f32,
  right: vec3f, aspect: f32,
  up: vec3f, time: f32,
  forward: vec3f, near: f32,
  size: vec2f, scale: f32, pad: f32,
}
export const GLOW_REFERENCE = 1500.0;
// The last light, low over the sea to the right of the stag.
export const SUNSET = vec3f(0.42, 0.02, -0.907);

export fn project(camera: Camera, world: vec3f) -> vec4f {
  let d = world - camera.eye;
  let depth = dot(d, camera.forward);
  return vec4f(dot(d, camera.right) * camera.focal / camera.aspect, dot(d, camera.up) * camera.focal, depth - camera.near, depth);
}
export fn axialDepth(camera: Camera, world: vec3f) -> f32 { return dot(world - camera.eye, camera.forward); }
export fn viewRay(camera: Camera, at: vec2f) -> vec3f {
  let uv = (at * 2.0 - 1.0) * vec2f(camera.aspect, -1.0) / camera.focal;
  return camera.forward + camera.right * uv.x + camera.up * uv.y;
}

// Dusk: deep blue overhead, dusty rose lower down, one band of fire-coloured cloud over the sea.
export fn dusk(direction: vec3f, time: f32) -> vec3f {
  let d = normalize(direction);
  let y = max(d.y, 0.0);
  let toward = pow(max(dot(normalize(vec3f(d.x, 0.0, d.z)), normalize(vec3f(SUNSET.x, 0.0, SUNSET.z))), 0.0), 3.0);
  var c = mix(vec3f(0.135, 0.105, 0.165), vec3f(0.058, 0.092, 0.205), smoothstep(0.02, 0.24, y));
  c = mix(c, vec3f(0.020, 0.043, 0.125), smoothstep(0.14, 0.75, y));
  c += vec3f(0.36, 0.105, 0.062) * exp(-y * 17.0) * (0.22 + 0.78 * toward);
  // Long thin clouds, lit from underneath near the sun and slate above.
  let p = vec2f(atan2(d.x, -d.z) * 2.4 + 0.002 * time, y);
  let warp = simplexNoise2(p * vec2f(0.8, 5.0), 71u);
  let streak = simplexNoise2(vec2f(p.x * 0.9 + 0.3 * warp, p.y * 40.0 + 0.45 * warp), 72u)
    + 0.6 * simplexNoise2(vec2f(p.x * 2.6, p.y * 105.0 + 0.6 * warp), 73u) + 0.4 * simplexNoise2(vec2f(p.x * 6.5, p.y * 240.0), 74u) + 0.2 * simplexNoise2(vec2f(p.x * 19.0, p.y * 420.0), 75u);
  let cloud = smoothstep(0.05, 1.35, streak) * smoothstep(0.004, 0.03, y) * (1.0 - smoothstep(0.24, 0.62, y));
  let lit = exp(-pow((y - 0.045) / 0.034, 2.0));
  let under = mix(vec3f(0.092, 0.080, 0.130), vec3f(1.35, 0.36, 0.115), clamp(lit * (0.12 + 0.95 * toward), 0.0, 1.0));
  return mix(c, under, 0.8 * cloud);
}

// gas: temperature above the air (K), smoke, fuel, flame. Radiance per metre.
export fn flameGlow(gas: vec4f) -> vec3f {
  if (gas.w < 1e-4) { return vec3f(0.0); }
  return blackbodyColor(gas.x + 285.0, GLOW_REFERENCE) * gas.w * 95.0;
}
export const SMOKE = 2.3;
export fn gasExtinction(gas: vec4f) -> f32 { return SMOKE * gas.y + 9.0 * gas.w; }
