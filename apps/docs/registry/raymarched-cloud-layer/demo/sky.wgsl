// Demo and preview entry shader (fullscreen effect into an rgba8unorm target of the output size):
// sky-view-lut's sky and sun disc behind this item's clouds, a flat dark sea below the horizon
// (a backdrop, not water: dark blue-grey, tending to the horizon sky's colour at grazing angles),
// tone mapped as 1 - exp(-exposure * L), then gamma 2.2. The output is display-encoded: render it
// into a plain `rgba8unorm` target, not an sRGB one.
import {
  SkyViewLut, skyViewLutLuminance, skyViewLutRaySphere, skyViewLutSunDisc,
} from "../../sky-view-lut/sky-view-lut.wgsl";
import { raymarchedCloudLayerDiscVisibility, raymarchedCloudLayerOver, raymarchedCloudLayerSample } from "../raymarched-cloud-layer.wgsl";

struct RaymarchedCloudLayerDemoCamera {
  // Unit view direction; exposure: scale applied before the tone map.
  rayForward: vec3f, exposure: f32,
  // Right and up of the image, already scaled by tan(fovY / 2) * aspect and tan(fovY / 2).
  rayRight: vec3f, _pad0: f32,
  rayUp: vec3f, _pad1: f32,
}

@group(0) @binding(0) var<uniform> sky: SkyViewLut;
@group(0) @binding(1) var<uniform> camera: RaymarchedCloudLayerDemoCamera;
@group(0) @binding(2) var transmittance: texture_2d<f32>;
@group(0) @binding(3) var skyView: texture_2d<f32>;
@group(0) @binding(4) var skySampler: sampler;
@group(0) @binding(5) var cloudView: texture_2d<f32>;
@group(0) @binding(6) var cloudSampler: sampler;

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
// horizon sky's display colour as the ray grazes the surface (a Schlick-like falloff). The same
// lines as `sky-view-lut/demo/sky.wgsl`.
fn seaBackdrop(directionY: f32, horizon: vec3f) -> vec3f {
  let fresnel = SEA_F0 + (1.0 - SEA_F0) * pow(1.0 - saturate(-directionY), SEA_FALLOFF);
  return mix(SEA_COLOR, horizon, fresnel);
}

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let direction = normalize(camera.rayForward + ndc.x * camera.rayRight + ndc.y * camera.rayUp);
  let origin = vec3f(0.0, sky.observerHeight, 0.0);
  if (skyViewLutRaySphere(origin, direction, sky.groundRadius) >= 0.0) {
    let horizon = normalize(vec3f(direction.x, 0.0, direction.z));
    return vec4f(seaBackdrop(direction.y, display(skyViewLutLuminance(sky, skyView, skySampler, horizon))), 1.0);
  }
  let cloud = raymarchedCloudLayerSample(cloudView, cloudSampler, uv);
  let disc = skyViewLutSunDisc(sky, transmittance, skySampler, direction);
  let behind = skyViewLutLuminance(sky, skyView, skySampler, direction) + disc * raymarchedCloudLayerDiscVisibility(cloud);
  return vec4f(display(raymarchedCloudLayerOver(cloud, behind)), 1.0);
}
