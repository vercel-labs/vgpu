// Sky of the realistic-ocean example: one full-screen triangle into the HDR target, drawn first and
// without depth; the water covers everything below the horizon afterwards. sky-atmosphere's sky
// and sun disc, with a layer of high thin clouds in front of the sky (behind the sun disc's glare).
import { RealisticOceanScene, realisticOceanClouds, realisticOceanCloudDensity, realisticOceanExposure } from "../realistic-ocean.wgsl";
import { SkyAtmosphere, skyAtmosphereAmbient, skyAtmosphereLuminance, skyAtmosphereSunDisc, skyAtmosphereSunLight } from "../../sky-atmosphere/sky-atmosphere.wgsl";

@group(0) @binding(0) var<uniform> scene: RealisticOceanScene;
@group(0) @binding(1) var<uniform> sky: SkyAtmosphere;
@group(0) @binding(2) var transmittance: texture_2d<f32>;
@group(0) @binding(3) var skyView: texture_2d<f32>;
@group(0) @binding(4) var skySampler: sampler;

struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) ndc: vec2f,
  @location(1) @interpolate(flat) exposure: f32,
  @location(2) @interpolate(flat) sunLight: vec3f,
  @location(3) @interpolate(flat) ambient: vec3f,
}

@vertex
fn vs_main(@builtin(vertex_index) vi: u32) -> VertexOut {
  let ndc = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u)) * 2.0 - 1.0;
  var out: VertexOut;
  out.clip = vec4f(ndc, 0.0, 1.0);
  out.ndc = ndc;
  out.sunLight = skyAtmosphereSunLight(sky, transmittance, skySampler);
  out.ambient = skyAtmosphereAmbient(sky, skyView, skySampler);
  out.exposure = realisticOceanExposure(scene, normalize(sky.sunDirection), out.sunLight, out.ambient);
  return out;
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4f {
  let direction = normalize(scene.rayForward + in.ndc.x * scene.rayRight + in.ndc.y * scene.rayUp);
  let sunDirection = normalize(sky.sunDirection);
  // Angle of one pixel: tan(half fov) over half the height, from the derivatives of the ray.
  let pixelAngle = max(length(dpdx(direction)), length(dpdy(direction)));
  let base = skyAtmosphereLuminance(sky, skyView, skySampler, direction);
  let clouded = realisticOceanClouds(scene, direction, pixelAngle, sunDirection, in.sunLight, in.ambient, base);
  // Thin cloud dims the disc a little; the disc is about 14 000 times the sun's illuminance.
  let disc = skyAtmosphereSunDisc(sky, transmittance, skySampler, direction)
    * (1.0 - 0.5 * realisticOceanCloudDensity(scene, direction, pixelAngle));
  return vec4f(min((clouded + disc) * in.exposure, vec3f(60000.0)), 1.0);
}
