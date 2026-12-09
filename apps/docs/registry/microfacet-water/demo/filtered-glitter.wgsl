// Demo and picture-test entry shader for the filtered glitter: the flat sea y = 0, its normals from
// the three fields of fft-ocean (`fftOceanCascadesSample`), shaded with `microfacetWaterColor`. The
// same code draws three versions, picked by `scene.mode`:
//   0 (A, "sparkle"): all three fields at full strength everywhere; the uniform's roughness.
//   1 (B, faded):      fields 1 and 2 faded by the pixel's footprint; the uniform's roughness.
//   2 (C, filtered):   faded as B; roughness widened by the slope variance B no longer draws
//                      (`fftOceanCascadesLostVariance` -> `microfacetWaterFilteredRoughness`).
//   3 (diagnostics):   vec4f(footprint, fade.y, fade.z, lostVariance); sky pixels vec4f(-1, 0, 0, 0).
// Field 0 always keeps weight 1 (`vec3f(1.0, fade.yz)`), so it never counts as lost.
//
// One draw: entry { vertex: "vs_main", fragment: "fs_main" }, 3 vertices (full-screen triangle), no
// vertex buffers, no depth buffer. It follows the viewport, so a panel is one draw with its own
// viewport; `scene.viewport` is that panel's size in pixels. Each pixel's eye ray is intersected with
// y = 0 (the flat grid of the contract, evaluated per pixel); a ray that does not reach it sees the
// sky. Output is linear radiance at the scale of `sunLight`, no exposure or tone mapping.
// `skyStrength` 0 removes every sky term (background, skyReflection, skyAmbient).
import { MicrofacetWater, MicrofacetWaterLight, microfacetWaterColor, microfacetWaterFilteredRoughness, microfacetWaterReflect } from "../microfacet-water.wgsl";
import { FftOceanCascades, fftOceanCascadesFade, fftOceanCascadesLostVariance, fftOceanCascadesSample } from "../../fft-ocean/fft-ocean.wgsl";

// A ray reaches the water when its direction points down by more than this (y of a unit vector).
const MIN_DOWN: f32 = 1e-4;
// Footprint of a pixel next to the horizon whose neighbour ray misses the water: fully faded.
const FOOTPRINT_HORIZON: f32 = 1e6;
// Sky radiance by elevation, mix(horizon, zenith, sqrt(y)), plus a halo around the sun (same
// gradient as surface.wgsl). The background adds the sun disc; skyReflection does not.
const SKY_HORIZON: vec3f = vec3f(0.30, 0.26, 0.24);
const SKY_ZENITH: vec3f = vec3f(0.05, 0.10, 0.22);
const SKY_HALO: f32 = 0.15;
const SKY_HALO_POWER: f32 = 24.0;
// Cosine-weighted mean of the gradient over the upper hemisphere (halo left out, under 1%).
const SKY_AMBIENT: vec3f = vec3f(0.30, 0.26, 0.24) * 0.2 + vec3f(0.05, 0.10, 0.22) * 0.8;
// Sun disc of the background: angular radius 0.6 degrees.
const SUN_DISC_COS: f32 = 0.99994517;
const SUN_DISC_RADIANCE: f32 = 50.0;

struct FilteredGlitterScene {
  // Inverse of the column-major projection * view, clip z in [0, 1] (WebGPU).
  inverseViewProjection: mat4x4f,
  // Eye position in world space, metres, above the water (y > 0).
  cameraPosition: vec3f,
  // 1: demo sky (background, reflection, ambient); 0: none (picture test).
  skyStrength: f32,
  // Unit direction from the surface towards the sun.
  sunDirection: vec3f,
  // 0 A sparkle, 1 B faded, 2 C faded + filtered roughness, 3 diagnostics.
  mode: u32,
  // Sun illuminance on a surface facing it.
  sunLight: vec3f,
  // `fftOceanCascadesSlopeVariance(sea, { height })`, with the height of `sea.heightScale`.
  slopeVariance: vec3f,
  // Size in pixels of the area this draw covers (the panel).
  viewport: vec2f,
}

@group(0) @binding(0) var<uniform> sea: FftOceanCascades;
@group(0) @binding(1) var field0: texture_2d<f32>;
@group(0) @binding(2) var field1: texture_2d<f32>;
@group(0) @binding(3) var field2: texture_2d<f32>;
@group(0) @binding(4) var fieldSampler: sampler;
@group(0) @binding(5) var<uniform> shading: MicrofacetWater;
@group(0) @binding(6) var<uniform> scene: FilteredGlitterScene;

fn skyRadiance(direction: vec3f) -> vec3f {
  let gradient = mix(SKY_HORIZON, SKY_ZENITH, sqrt(saturate(direction.y)));
  // Kept above 0 so pow never sees a zero base.
  let toward = max(dot(direction, scene.sunDirection), 1e-6);
  return gradient + scene.sunLight * (SKY_HALO * pow(toward, SKY_HALO_POWER));
}

// Unit eye ray through the point `ndc` of the draw.
fn eyeRay(ndc: vec2f) -> vec3f {
  let nearPoint = scene.inverseViewProjection * vec4f(ndc, 0.0, 1.0);
  let midPoint = scene.inverseViewProjection * vec4f(ndc, 0.5, 1.0);
  return normalize(midPoint.xyz / midPoint.w - nearPoint.xyz / nearPoint.w);
}

// Point of y = 0 hit by the eye ray `direction` (xz), for direction.y < -MIN_DOWN.
fn waterPoint(direction: vec3f) -> vec2f {
  let t = scene.cameraPosition.y / -direction.y;
  return scene.cameraPosition.xz + direction.xz * t;
}

struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) ndc: vec2f,
}

@vertex
fn vs_main(@builtin(vertex_index) vi: u32) -> VertexOut {
  let ndc = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u)) * 2.0 - 1.0;
  var out: VertexOut;
  out.clip = vec4f(ndc, 0.0, 1.0);
  out.ndc = ndc;
  return out;
}

@fragment
fn fs_main(@location(0) ndc: vec2f) -> @location(0) vec4f {
  let direction = eyeRay(ndc);
  if (direction.y > -MIN_DOWN) {
    if (scene.mode == 3u) {
      return vec4f(-1.0, 0.0, 0.0, 0.0);
    }
    var color = skyRadiance(direction);
    let disc = smoothstep(SUN_DISC_COS - 2e-5, SUN_DISC_COS + 2e-5, dot(direction, scene.sunDirection));
    color += scene.sunLight * (SUN_DISC_RADIANCE * disc);
    return vec4f(scene.skyStrength * color, 1.0);
  }

  // Footprint: square root of the pixel's area on the water, from the rays one pixel to the right
  // and one pixel down (exact for the plane up to the pixel's curvature, no screen derivatives, so
  // it holds next to the horizon and across panel edges).
  let p = waterPoint(direction);
  let pixel = 2.0 / scene.viewport;
  let dirX = eyeRay(ndc + vec2f(pixel.x, 0.0));
  let dirY = eyeRay(ndc - vec2f(0.0, pixel.y));
  var footprint = FOOTPRINT_HORIZON;
  if (dirX.y < -MIN_DOWN && dirY.y < -MIN_DOWN) {
    let ex = waterPoint(dirX) - p;
    let ey = waterPoint(dirY) - p;
    footprint = sqrt(abs(ex.x * ey.y - ex.y * ey.x));
  }

  let fade = fftOceanCascadesFade(sea, footprint);
  let faded = vec3f(1.0, fade.yz);
  let lost = fftOceanCascadesLostVariance(scene.slopeVariance, faded);
  if (scene.mode == 3u) {
    return vec4f(footprint, fade.y, fade.z, lost);
  }

  var weights = faded;
  var shaded = shading;
  if (scene.mode == 0u) {
    weights = vec3f(1.0);
  } else if (scene.mode == 2u) {
    shaded.roughness = microfacetWaterFilteredRoughness(shading.roughness, lost);
  }

  let s = fftOceanCascadesSample(field0, field1, field2, fieldSampler, sea, weights, p);
  let view = -direction;
  let light = MicrofacetWaterLight(
    scene.sunDirection,
    scene.sunLight,
    scene.skyStrength * skyRadiance(microfacetWaterReflect(s.normal, view)),
    scene.skyStrength * SKY_AMBIENT,
  );
  // Flat plane: height above rest 0 (no crest glow), no foam.
  let color = microfacetWaterColor(shaded, light, s.normal, view, 0.0, 0.0);
  return vec4f(color, 1.0);
}
