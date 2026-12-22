// Sky of the realistic-ocean example: one full-screen triangle into the HDR target, drawn first and
// without depth; the water covers everything below the horizon afterwards. sky-view-lut's sky,
// the high thin clouds at 7 km when `scene.extra.z` is 1, the sun disc, then raymarched-cloud-layer'
// cumulus (1.6 to 4.2 km) over all of it, the disc dimmed by the cloud in front of it.
import { RealisticOceanScene, realisticOceanClouds, realisticOceanCloudDensity, realisticOceanExposure } from "../realistic-ocean.wgsl";
import { SkyViewLut, skyViewLutAmbient, skyViewLutLuminance, skyViewLutSunDisc, skyViewLutSunLight } from "../../../sky-view-lut/sky-view-lut.wgsl";
import { raymarchedCloudLayerDiscVisibility, raymarchedCloudLayerOver, raymarchedCloudLayerSample } from "../../../raymarched-cloud-layer/raymarched-cloud-layer.wgsl";

@group(0) @binding(0) var<uniform> scene: RealisticOceanScene;
@group(0) @binding(1) var<uniform> sky: SkyViewLut;
@group(0) @binding(2) var transmittance: texture_2d<f32>;
@group(0) @binding(3) var skyView: texture_2d<f32>;
@group(0) @binding(4) var skySampler: sampler;
@group(0) @binding(5) var cloudView: texture_2d<f32>;
@group(0) @binding(6) var cloudSampler: sampler;

struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) ndc: vec2f,
  @location(1) @interpolate(flat, either) exposure: f32,
  @location(2) @interpolate(flat, either) sunLight: vec3f,
  @location(3) @interpolate(flat, either) ambient: vec3f,
}

@vertex
fn vs_main(@builtin(vertex_index) vi: u32) -> VertexOut {
  let ndc = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u)) * 2.0 - 1.0;
  var out: VertexOut;
  out.clip = vec4f(ndc, 0.0, 1.0);
  out.ndc = ndc;
  out.sunLight = skyViewLutSunLight(sky, transmittance, skySampler);
  out.ambient = skyViewLutAmbient(sky, skyView, skySampler);
  out.exposure = realisticOceanExposure(scene, normalize(sky.sunDirection), out.sunLight, out.ambient);
  return out;
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4f {
  let direction = normalize(scene.rayForward + in.ndc.x * scene.rayRight + in.ndc.y * scene.rayUp);
  let sunDirection = normalize(sky.sunDirection);
  // Angle of one pixel: tan(half fov) over half the height, from the derivatives of the ray.
  let pixelAngle = max(length(dpdx(direction)), length(dpdy(direction)));
  var behind = skyViewLutLuminance(sky, skyView, skySampler, direction);
  var discDim = 1.0;
  if (scene.extra.z > 0.5) {
    behind = realisticOceanClouds(scene, direction, pixelAngle, sunDirection, in.sunLight, in.ambient, behind);
    discDim = 1.0 - 0.5 * realisticOceanCloudDensity(scene, direction, pixelAngle);
  }
  // The cloud texel of this pixel (the full-screen triangle's ndc, y down in uv).
  let cloud = raymarchedCloudLayerSample(cloudView, cloudSampler, in.ndc * vec2f(0.5, -0.5) + 0.5);
  // The disc is about 14 000 times the sun's illuminance: only clear sky lets it through.
  let disc = skyViewLutSunDisc(sky, transmittance, skySampler, direction) * discDim * raymarchedCloudLayerDiscVisibility(cloud);
  let colour = raymarchedCloudLayerOver(cloud, behind + disc);
  return vec4f(min(colour * in.exposure, vec3f(60000.0)), 1.0);
}
