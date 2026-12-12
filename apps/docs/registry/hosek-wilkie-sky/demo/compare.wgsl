// The picture of `hosek-wilkie-sky`: two views of the same sky side by side, the same camera and the
// same sun. Left: hosek-wilkie-sky. Right: sky-view-lut. Both looking at the horizon towards the sun,
// with the sun disc of sky-view-lut in both (the Hosek-Wilkie RGB model has none), tone mapped alike
// as 1 - exp(-exposure * L). The Hosek-Wilkie radiance is multiplied by `hosekScale` to put it in
// sky-view-lut's units (matched at the zenith, see compare-view.ts). Below the horizon: a dark sea
// that takes each sky's horizon colour at grazing angles. Writes linear display values.
import { HosekWilkieSkyState, hosekWilkieSkyRadiance } from "../hosek-wilkie-sky.wgsl";
import { SkyViewLut, skyViewLutLuminance, skyViewLutSunDisc } from "../../sky-view-lut/sky-view-lut.wgsl";

struct CompareCamera {
  forward: vec3f, tanHalfFov: f32,
  right: vec3f, aspect: f32,
  up: vec3f, exposure: f32,
  hosekScale: f32, divider: f32, width: f32, _pad0: f32,
}

@group(0) @binding(0) var<uniform> camera: CompareCamera;
@group(0) @binding(1) var<uniform> hosek: HosekWilkieSkyState;
@group(0) @binding(2) var<uniform> sky: SkyViewLut;
@group(0) @binding(3) var transmittance: texture_2d<f32>;
@group(0) @binding(4) var skyView: texture_2d<f32>;
@group(0) @binding(5) var samp: sampler;

const SEA_COLOR: vec3f = vec3f(0.0012, 0.0024, 0.0042);

fn display(radiance: vec3f) -> vec3f {
  return 1.0 - exp(-camera.exposure * radiance);
}

fn skyRadiance(right: bool, direction: vec3f) -> vec3f {
  if (right) {
    return skyViewLutLuminance(sky, skyView, samp, direction);
  }
  return hosekWilkieSkyRadiance(hosek, direction) * camera.hosekScale;
}

@fragment fn fs_main(@builtin(position) position: vec4f, @location(0) uv: vec2f) -> @location(0) vec4f {
  let right = uv.x >= 0.5;
  if (abs(position.x - 0.5 * camera.width) < 0.5 * camera.divider) {
    return vec4f(vec3f(0.02), 1.0);
  }
  // Each half is its own view, centred on the sun.
  let localX = fract(uv.x * 2.0);
  let ndc = vec2f(localX * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let direction = normalize(camera.forward + camera.right * (ndc.x * camera.tanHalfFov * camera.aspect) + camera.up * (ndc.y * camera.tanHalfFov));
  let lifted = vec3f(direction.x, max(direction.y, 0.0), direction.z);
  let skyDirection = lifted / max(length(lifted), 1e-6);
  let radiance = skyRadiance(right, skyDirection);
  if (direction.y < 0.0) {
    let fresnel = 0.02 + 0.98 * pow(1.0 - saturate(-direction.y), 12.0);
    return vec4f(mix(SEA_COLOR, display(radiance), fresnel), 1.0);
  }
  return vec4f(display(radiance + skyViewLutSunDisc(sky, transmittance, samp, direction)), 1.0);
}
