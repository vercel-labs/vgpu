// Sky of the realistic-ocean example: one full-screen triangle into the HDR target, drawn first and
// without depth; the water covers everything below the horizon afterwards.
import { RealisticOceanScene, realisticOceanExposure } from "../realistic-ocean.wgsl";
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
}

@vertex
fn vs_main(@builtin(vertex_index) vi: u32) -> VertexOut {
  let ndc = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u)) * 2.0 - 1.0;
  var out: VertexOut;
  out.clip = vec4f(ndc, 0.0, 1.0);
  out.ndc = ndc;
  let sunLight = skyAtmosphereSunLight(sky, transmittance, skySampler);
  let ambient = skyAtmosphereAmbient(sky, skyView, skySampler);
  out.exposure = realisticOceanExposure(scene, normalize(sky.sunDirection), sunLight, ambient);
  return out;
}

@fragment
fn fs_main(@location(0) ndc: vec2f, @location(1) @interpolate(flat) exposure: f32) -> @location(0) vec4f {
  let direction = normalize(scene.rayForward + ndc.x * scene.rayRight + ndc.y * scene.rayUp);
  // The sun disc is about 14 000 times the sun's illuminance: clamped to what rgba16float holds below.
  let disc = skyAtmosphereSunDisc(sky, transmittance, skySampler, direction);
  let color = skyAtmosphereLuminance(sky, skyView, skySampler, direction) + disc;
  return vec4f(min(color * exposure, vec3f(60000.0)), 1.0);
}
