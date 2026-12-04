// Demo entry shader (fullscreen effect): the sky and the sun disc seen through a pinhole camera,
// tone mapped as 1 - exp(-exposure * L), then gamma 2.2. The output is already display-encoded:
// render it into an `rgba8unorm` target, not an sRGB one. Below the horizon is a flat dark sea, a
// backdrop and not water: a dark blue-grey that tends to the horizon sky's colour at grazing angles.
import { SkyAtmosphere, skyAtmosphereLuminance, skyAtmosphereSunDisc } from "../sky-atmosphere.wgsl";

struct SkyDemoCamera {
  // Unit view direction, world axes, y up. tanHalfFov: tan(vertical field of view / 2).
  forward: vec3f, tanHalfFov: f32,
  // Unit, pointing to the right of the image. aspect: width / height.
  right: vec3f, aspect: f32,
  // Unit, pointing to the top of the image. exposure: scale applied before the tone map.
  up: vec3f, exposure: f32,
}

@group(0) @binding(0) var<uniform> sky: SkyAtmosphere;
@group(0) @binding(1) var<uniform> camera: SkyDemoCamera;
@group(0) @binding(2) var transmittance: texture_2d<f32>;
@group(0) @binding(3) var skyView: texture_2d<f32>;
@group(0) @binding(4) var samp: sampler;

// Tone map 1 - exp(-exposure * L), then gamma 2.2.
fn display(luminance: vec3f) -> vec3f {
  return pow(1.0 - exp(-camera.exposure * luminance), vec3f(1.0 / 2.2));
}

// The sea's colour looking straight down, as display values (so it does not follow the exposure).
const SEA_COLOR: vec3f = vec3f(0.035, 0.05, 0.065);
// Reflectance of water at normal incidence, and the exponent of the falloff towards grazing angles
// (Schlick's is 5; 12 keeps the horizon's colour to the few degrees under it).
const SEA_F0: f32 = 0.02;
const SEA_FALLOFF: f32 = 12.0;

// The sea along a ray whose y is `directionY` (negative): the sea colour, blended towards the
// horizon sky's display colour as the ray grazes the surface (a Schlick-like falloff).
fn seaBackdrop(directionY: f32, horizon: vec3f) -> vec3f {
  let fresnel = SEA_F0 + (1.0 - SEA_F0) * pow(1.0 - saturate(-directionY), SEA_FALLOFF);
  return mix(SEA_COLOR, horizon, fresnel);
}

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let direction = normalize(
    camera.forward
      + camera.right * (ndc.x * camera.tanHalfFov * camera.aspect)
      + camera.up * (ndc.y * camera.tanHalfFov),
  );
  let clamped = vec3f(direction.x, max(direction.y, 0.0), direction.z);
  let skyDirection = clamped / max(length(clamped), 1e-6);
  let luminance = skyAtmosphereLuminance(sky, skyView, samp, skyDirection);
  if (direction.y < 0.0) {
    return vec4f(seaBackdrop(direction.y, display(luminance)), 1.0);
  }
  return vec4f(display(luminance + skyAtmosphereSunDisc(sky, transmittance, samp, direction)), 1.0);
}
