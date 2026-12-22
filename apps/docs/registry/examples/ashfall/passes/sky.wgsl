// Dawn sky with thin high cloud.
import { Camera, viewRay } from "../ashfall.wgsl";
import { SkyViewLut, skyViewLutLuminance, skyViewLutSunLight } from "../../../sky-view-lut/sky-view-lut.wgsl";
import { simplexNoise2 } from "../../../simplex-noise/simplex-noise.wgsl";
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<uniform> sky: SkyViewLut;
@group(0) @binding(2) var skyView: texture_2d<f32>;
@group(0) @binding(3) var transmittance: texture_2d<f32>;
@group(0) @binding(4) var linear: sampler;
@vertex fn vs_main(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 1.0, 1.0);
}
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let d = normalize(viewRay(camera, pos.xy));
  let up = vec3f(d.x, max(d.y, 0.002), d.z);
  var c = skyViewLutLuminance(sky, skyView, linear, normalize(up));
  let p = up.xz / (up.y + 0.09) + vec2f(0.0006 * camera.time, 0);
  let warp = vec2f(simplexNoise2(p * 0.7, 21u), simplexNoise2(p * 0.7, 22u));
  let streak = simplexNoise2(p * vec2f(0.55, 2.4) + 0.5 * warp, 23u) + 0.5 * simplexNoise2(p * vec2f(1.6, 7.0) + warp, 24u) + 0.25 * simplexNoise2(p * vec2f(4.0, 17.0) + warp, 25u);
  let veil = smoothstep(-0.1, 1.5, streak) * smoothstep(0.02, 0.2, d.y) * 0.42;
  let toward = max(dot(d, sky.sunDirection), 0.0);
  let bright = skyViewLutSunLight(sky, transmittance, linear) * (0.035 + 0.12 * pow(toward, 6.0)) + 1.1 * c;
  c = mix(c, bright, veil);
  return vec4f(c, 60000.0);
}
