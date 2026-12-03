// Demo and preview entry shader (fullscreen effect into an rgba8unorm target of the output size):
// sky-atmosphere's sky and sun disc behind this item's clouds, a flat dark sea below the horizon,
// tone mapped as 1 - exp(-exposure * L), then gamma 2.2. The output is display-encoded: render it
// into a plain `rgba8unorm` target, not an sRGB one.
import {
  SkyAtmosphere, skyAtmosphereAmbient, skyAtmosphereLuminance, skyAtmosphereRaySphere, skyAtmosphereSunDisc,
} from "../../sky-atmosphere/sky-atmosphere.wgsl";
import { volumetricCloudsDiscVisibility, volumetricCloudsOver, volumetricCloudsSample } from "../volumetric-clouds.wgsl";

struct VolumetricCloudsDemoCamera {
  // Unit view direction; exposure: scale applied before the tone map.
  rayForward: vec3f, exposure: f32,
  // Right and up of the image, already scaled by tan(fovY / 2) * aspect and tan(fovY / 2).
  rayRight: vec3f, _pad0: f32,
  rayUp: vec3f, _pad1: f32,
}

@group(0) @binding(0) var<uniform> sky: SkyAtmosphere;
@group(0) @binding(1) var<uniform> camera: VolumetricCloudsDemoCamera;
@group(0) @binding(2) var transmittance: texture_2d<f32>;
@group(0) @binding(3) var skyView: texture_2d<f32>;
@group(0) @binding(4) var skySampler: sampler;
@group(0) @binding(5) var cloudView: texture_2d<f32>;
@group(0) @binding(6) var cloudSampler: sampler;

// Reflectance of the flat sea under the sky's ambient light.
const SEA_ALBEDO: f32 = 0.04;

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let direction = normalize(camera.rayForward + ndc.x * camera.rayRight + ndc.y * camera.rayUp);
  let origin = vec3f(0.0, sky.observerHeight, 0.0);
  var behind = SEA_ALBEDO * skyAtmosphereAmbient(sky, skyView, skySampler);
  let cloud = volumetricCloudsSample(cloudView, cloudSampler, uv);
  if (skyAtmosphereRaySphere(origin, direction, sky.groundRadius) < 0.0) {
    let disc = skyAtmosphereSunDisc(sky, transmittance, skySampler, direction);
    behind = skyAtmosphereLuminance(sky, skyView, skySampler, direction) + disc * volumetricCloudsDiscVisibility(cloud);
  }
  let luminance = volumetricCloudsOver(cloud, behind);
  let mapped = 1.0 - exp(-camera.exposure * luminance);
  return vec4f(pow(mapped, vec3f(1.0 / 2.2)), 1.0);
}
