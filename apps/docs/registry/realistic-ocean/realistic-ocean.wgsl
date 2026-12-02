// Glue of the realistic-ocean example: how the five registry items are combined. Pure module:
// structs and functions only; the pass shaders in `passes/` declare the bindings.
//
// Conventions: world y up, metres; the sea's rest level is y = 0. Directions are unit vectors.
// `view` (ocean-shading) points from the surface to the eye; the sky's `direction` points away
// from the eye. Colours are linear radiance relative to the sky's `sunIlluminance`.
//
// The sea is one fft-ocean field sampled twice: the patch as it is ("primary"), and a copy shrunk
// by `detail.z` and turned by the angle whose cos and sin are `detail.xy` ("detail"); its height
// and sideways push are shrunk by the same factor, so its waves keep the same shape and slope.
// The two periods do not divide each other, so the sum does not repeat within the view, and the
// detail adds texture near the camera where the primary texels (1 m) are coarse.

import { FftOceanSurface, fftOceanDisplacement } from "../fft-ocean/fft-ocean.wgsl";

const REALISTIC_OCEAN_FIELD_SIZE: f32 = 256.0;

// The per-frame uniform of the example, filled by `realistic-ocean.ts`.
export struct RealisticOceanScene {
  // Column-major projection * view, reversed z (near plane = 1, infinitely far = 0).
  viewProjection: mat4x4f,
  cameraPosition: vec3f,
  // Distance (metres) from the camera at which the displacement starts to fade out.
  fadeStart: f32,
  // Camera right * tan(horizontal half field of view).
  rayRight: vec3f,
  // Distance (metres) at which the displacement is gone.
  fadeEnd: f32,
  // Camera up * tan(vertical half field of view).
  rayUp: vec3f,
  // Distance (metres) at which half of the water's light is replaced by the horizon haze.
  hazeDistance: f32,
  rayForward: vec3f,
  // Slope variance (both axes) one copy of the field loses when a pixel covers the whole patch.
  slopeVariance: f32,
  // cos and sin of the rotation of the detail copy, its scale (0..1), its weight in the foam.
  detail: vec4f,
  // Base glitter roughness, exposure at an illuminance of 1, how far the exposure follows the
  // illuminance (0 not at all, 1 fully), spare.
  look: vec4f,
}

// Exposure for the light of this frame: a camera exposes for the illuminance on the water,
// E = sunLight * sin(elevation) + pi * ambient (the sky's), but only partly (E^-look.z), as a
// photographer leaves a sunset darker than noon.
export fn realisticOceanExposure(scene: RealisticOceanScene, sunDirection: vec3f, sunLight: vec3f, ambient: vec3f) -> f32 {
  let rgb = sunLight * max(sunDirection.y, 0.0) + 3.141592653589793 * ambient;
  let illuminance = dot(rgb, vec3f(0.2126, 0.7152, 0.0722));
  return scene.look.y * pow(max(illuminance, 1e-5), -scene.look.z);
}

fn realisticOceanRotate(c: vec2f, p: vec2f) -> vec2f {
  return vec2f(c.x * p.x - c.y * p.y, c.y * p.x + c.x * p.y);
}

fn realisticOceanUnrotate(c: vec2f, p: vec2f) -> vec2f {
  return vec2f(c.x * p.x + c.y * p.y, -c.y * p.x + c.x * p.y);
}

// The rest position `p` (world metres, xz) in the patch coordinates of the detail copy; give it to
// fftOceanDisplacement with the detail surface, and to oceanFoamSample with its patch size.
export fn realisticOceanDetailPosition(scene: RealisticOceanScene, p: vec2f) -> vec2f {
  return realisticOceanRotate(scene.detail.xy, p);
}

// Displacement of the detail copy at rest position p, in world axes.
export fn realisticOceanDetailDisplacement(
  field: texture_2d<f32>, samp: sampler, detail: FftOceanSurface, scene: RealisticOceanScene, p: vec2f) -> vec3f {
  let d = fftOceanDisplacement(field, samp, detail, realisticOceanDetailPosition(scene, p));
  let horizontal = realisticOceanUnrotate(scene.detail.xy, d.xz);
  return vec3f(horizontal.x, d.y, horizontal.y);
}

// d(displacement)/dx and d/dz of one copy, as the mean slope over `step` metres: a difference over
// a long step is the average of the slope along it, so a pixel that covers many texels gets the
// filtered slope instead of one aliased sample (the field has no mipmaps).
struct RealisticOceanJacobian {
  dx: vec3f,
  dz: vec3f,
}

fn realisticOceanPrimaryJacobian(
  field: texture_2d<f32>, samp: sampler, s: FftOceanSurface, p: vec2f, step: f32) -> RealisticOceanJacobian {
  let h = 0.5 * step;
  var j: RealisticOceanJacobian;
  j.dx = (fftOceanDisplacement(field, samp, s, p + vec2f(h, 0.0)) - fftOceanDisplacement(field, samp, s, p - vec2f(h, 0.0))) / step;
  j.dz = (fftOceanDisplacement(field, samp, s, p + vec2f(0.0, h)) - fftOceanDisplacement(field, samp, s, p - vec2f(0.0, h))) / step;
  return j;
}

fn realisticOceanDetailJacobian(
  field: texture_2d<f32>, samp: sampler, s: FftOceanSurface, scene: RealisticOceanScene, p: vec2f, step: f32) -> RealisticOceanJacobian {
  let h = 0.5 * step;
  var j: RealisticOceanJacobian;
  j.dx = (realisticOceanDetailDisplacement(field, samp, s, scene, p + vec2f(h, 0.0))
    - realisticOceanDetailDisplacement(field, samp, s, scene, p - vec2f(h, 0.0))) / step;
  j.dz = (realisticOceanDetailDisplacement(field, samp, s, scene, p + vec2f(0.0, h))
    - realisticOceanDetailDisplacement(field, samp, s, scene, p - vec2f(0.0, h))) / step;
  return j;
}

export struct RealisticOceanNormal {
  normal: vec3f,
  roughness: f32,
}

// Shading normal and glitter roughness at rest position p for a pixel that covers `footprint`
// metres of rest positions. Each copy is differentiated over max(its texel, footprint); the slope
// variance the pixel cannot resolve is added to the GGX a^2 (Toksvig's idea), so the distant
// glitter widens instead of sparkling. A Phillips slope spectrum carries about the same variance
// per octave and the field spans 7 octaves (256 cells), hence log2(step / texel) / 7.
export fn realisticOceanNormal(
  field: texture_2d<f32>, samp: sampler, primary: FftOceanSurface, detail: FftOceanSurface,
  scene: RealisticOceanScene, p: vec2f, footprint: f32) -> RealisticOceanNormal {
  let texelA = primary.patchSize / REALISTIC_OCEAN_FIELD_SIZE;
  let texelB = detail.patchSize / REALISTIC_OCEAN_FIELD_SIZE;
  let stepA = max(texelA, footprint);
  let stepB = max(texelB, footprint);
  let a = realisticOceanPrimaryJacobian(field, samp, primary, p, stepA);
  let b = realisticOceanDetailJacobian(field, samp, detail, scene, p, stepB);
  let tangentX = vec3f(1.0, 0.0, 0.0) + a.dx + b.dx;
  let tangentZ = vec3f(0.0, 0.0, 1.0) + a.dz + b.dz;
  var n = normalize(cross(tangentZ, tangentX));
  if (n.y < 0.0) { n = -n; }

  let lost = scene.slopeVariance * (saturate(log2(stepA / texelA) / 7.0) + saturate(log2(stepB / texelB) / 7.0));
  let a0 = scene.look.x * scene.look.x;
  var out: RealisticOceanNormal;
  out.normal = n;
  out.roughness = clamp(sqrt(sqrt(a0 * a0 + lost)), 0.08, 1.0);
  return out;
}

// Weight of the displacement at `distance` metres from the camera: 1 near, 0 far, so the coarse
// far rings of the mesh do not turn the small waves into wobbling geometry.
export fn realisticOceanFade(scene: RealisticOceanScene, distance: f32) -> f32 {
  return 1.0 - smoothstep(scene.fadeStart, scene.fadeEnd, distance);
}

// Narkowicz's fit of the ACES filmic curve (2015), on exposed linear radiance; 0..1 out.
export fn realisticOceanToneMap(x: vec3f) -> vec3f {
  return saturate((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14));
}

// Linear 0..1 to the sRGB transfer curve, for outputs whose format does not encode on write.
export fn realisticOceanEncodeSrgb(c: vec3f) -> vec3f {
  let low = c * 12.92;
  let high = 1.055 * pow(max(c, vec3f(0.0031308)), vec3f(1.0 / 2.4)) - 0.055;
  return select(high, low, c <= vec3f(0.0031308));
}
