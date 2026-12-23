// The branches: grey driftwood, blackening, glowing where they burn, and thinning as they are used up.
import { Camera, GLOW_REFERENCE, SUNSET, project, axialDepth, flameGlow } from "../burning-stag.wgsl";
import { fireSpreadTexel, fireSpreadChar } from "../../../fire-spread/fire-spread.wgsl";
import { rodSkin } from "../../../breakable-rods/breakable-rods.wgsl";
import { FireSmokeGrid, fireSmokeUv } from "../../../fire-smoke-solver/fire-smoke-solver.wgsl";
import { VolumeLamp, volumeLampIrradiance } from "../../../volume-lighting/volume-lighting.wgsl";
import { blackbodyColor } from "../../../blackbody-color/blackbody-color.wgsl";
import { simplexNoise3 } from "../../../simplex-noise/simplex-noise.wgsl";
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var state: texture_2d<f32>;
@group(0) @binding(2) var<storage, read> lamp: VolumeLamp;
@group(0) @binding(3) var<uniform> grid: FireSmokeGrid;
@group(0) @binding(4) var gas: texture_3d<f32>;
@group(0) @binding(5) var samp: sampler;
@group(0) @binding(6) var shown: texture_2d<f32>;
struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) state: vec4f,
  @location(3) look: vec2f,
}
@vertex fn vs_main(@location(0) offset: vec3f, @location(1) across: vec3f, @location(2) stride: vec3f, @location(3) piece: u32,
  @location(4) look: f32, @location(5) nearest: u32) -> Vertex {
  let s = textureLoad(state, fireSpreadTexel(nearest), 0);
  // Tone of the branch, and twice its view of the sky.
  let open = floor(look * 0.5);
  let used = smoothstep(0.35, 1.0, 1.0 - s.y);
  let bark = rodSkin(shown, piece, offset, across, stride, 1.0 - 0.52 * used);
  return Vertex(project(camera, bark.place), bark.place, bark.across, s, vec2f(look - 2.0 * open, open / 255.0));
}
@fragment fn fs_main(in: Vertex) -> @location(0) vec4f {
  let n = normalize(in.normal + vec3f(0.0, 1e-6, 0.0));
  let v = normalize(camera.eye - in.world);
  let q = in.world * vec3f(60.0, 34.0, 60.0);
  let grain = simplexNoise3(q, 3u);
  let fine = simplexNoise3(q * 3.1, 4u);
  let char = smoothstep(0.2, 0.8, fireSpreadChar(in.state) + (0.25 * grain + 0.1 * fine) * f32(in.state.y < 0.999));
  let drift = mix(mix(vec3f(0.21, 0.165, 0.125), vec3f(0.36, 0.30, 0.235), in.look.x), vec3f(0.17, 0.098, 0.052), smoothstep(0.1, 0.8, grain + 0.6 * in.look.x - 0.3));
  let albedo = mix(drift * (1.0 - 0.16 * fine), vec3f(0.013, 0.0115, 0.011), char);
  let open = in.look.y;
  // Dusk from above, the last light from the side.
  var c = albedo * vec3f(0.135, 0.165, 0.265) * open * (0.66 + 0.34 * n.y);
  let sun = normalize(SUNSET + vec3f(0.0, 0.06, 0.0));
  let h = normalize(sun + v);
  c += vec3f(0.95, 0.34, 0.15) * open * (albedo * max(dot(n, sun) * 0.8 + 0.2, 0.0) + 0.05 * pow(max(dot(n, h), 0.0), 22.0));
  // The whole fire from afar, and the flames right beside this branch.
  c += albedo / 3.14159265 * volumeLampIrradiance(lamp, in.world, n) * (0.25 + 0.75 * open);
  var beside = vec3f(0.0);
  for (var i = 1; i <= 4; i++) {
    let p = in.world + n * 0.045 * f32(i) + vec3f(0.0, 0.02, 0.0) * f32(i);
    beside += flameGlow(textureSampleLevel(gas, samp, fireSmokeUv(grid, p), 0.0)) * 0.045;
  }
  c += beside * (1.5 * albedo + 0.035);
  // Embers: hottest where it burns now, then dimming along the grain.
  let hot = clamp(in.state.x / 900.0, 0.0, 1.0);
  let vein = 0.45 + 0.55 * smoothstep(-0.25, 0.65, grain + 0.35 * fine + 0.25 * sin(1.3 * camera.time + 30.0 * in.look.x));
  let ember = char * hot * vein;
  c += blackbodyColor(790.0 + 490.0 * ember, GLOW_REFERENCE) * 9.0 * ember;
  return vec4f(c, axialDepth(camera, in.world));
}
