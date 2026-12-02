// Demo entry shader (fullscreen effect): the sky and the sun disc seen through a pinhole camera,
// tone mapped as 1 - exp(-exposure * L), then gamma 2.2. The output is already display-encoded:
// render it into an `rgba8unorm` target, not an sRGB one. The demo has no ocean, so below the
// horizon the sky is looked up with the direction's y clamped to 0.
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
  let luminance = skyAtmosphereLuminance(sky, skyView, samp, skyDirection)
    + skyAtmosphereSunDisc(sky, transmittance, samp, direction);
  let mapped = 1.0 - exp(-camera.exposure * luminance);
  return vec4f(pow(mapped, vec3f(1.0 / 2.2)), 1.0);
}
