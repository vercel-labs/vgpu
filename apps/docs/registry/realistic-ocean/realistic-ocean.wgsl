// Glue of the realistic-ocean example: how the five registry items are combined, and the few pieces
// of shading they do not provide. Pure module: structs and functions only; the pass shaders in
// `passes/` declare the bindings.
//
// Conventions: world y up, metres; the sea's rest level is y = 0. Directions are unit vectors.
// `view` (ocean-shading) points from the surface to the eye; the sky's `direction` points away
// from the eye. Colours are linear radiance relative to the sky's `sunIlluminance`.
//
// The sea is three fft-ocean cascades (`createFftOceanCascades`): a swell field, a field of waves
// and a field of ripples, of incommensurate patch sizes and independent random numbers. The mesh
// carries the first two; every pixel shades with all three, each faded out once a pixel covers
// more than one of its texels (`fftOceanCascadesFade`), and the slope variance of what is faded
// out is added to the glitter's GGX alpha^2 instead (twice the per-axis variance), so the
// highlight widens with distance instead of breaking into single pixels.

import { FftOceanCascades, fftOceanCascadesFade, fftOceanCascadesSample } from "../fft-ocean/fft-ocean.wgsl";

const RO_PI: f32 = 3.141592653589793;

// The per-frame uniform of the example, filled by `realistic-ocean.ts`.
export struct RealisticOceanScene {
  // Column-major projection * view, reversed z (near plane = 1, infinitely far = 0).
  viewProjection: mat4x4f,
  cameraPosition: vec3f,
  // Seconds; drifts the clouds.
  time: f32,
  // Camera right * tan(horizontal half field of view).
  rayRight: vec3f,
  // Distance (metres) at which half of the water's light is replaced by the horizon haze.
  hazeDistance: f32,
  // Camera up * tan(vertical half field of view).
  rayUp: vec3f,
  // Base glitter roughness (perceptual, ocean-shading's), for the ripples no cascade carries.
  roughness: f32,
  rayForward: vec3f,
  // Exposure at an illuminance of 1.
  exposure: f32,
  // Per-axis slope variance of each cascade (measured on the chosen sea), for the lost roughness.
  slopeVariance: vec3f,
  // How far the exposure follows the illuminance (0 not at all, 1 fully).
  adaptation: f32,
  // Subsurface glow colour (linear, per unit sunlight) and its strength.
  glow: vec4f,
  // Colour of the bubbles under and around foam (linear, multiplies the ambient and sun) and the
  // scale of the foam's structure in metres.
  bubbles: vec4f,
  // Cloud cover 0..1, cloud brightness, foam erosion softness, spare.
  extra: vec4f,
  // Weight of each cascade in the shading normal (1 = as simulated), and of the sideways push.
  gain: vec4f,
  // Unit direction the wind blows towards [x, z], how much the foam's lace is stretched along it, spare.
  wind: vec4f,
  // The micro octave: cos and sin of its rotation, its scale against the smallest field, its gain.
  micro: vec4f,
}

// Exposure for the light of this frame: a camera exposes for the illuminance on the water,
// E = sunLight * sin(elevation) + pi * ambient (the sky's), but only partly (E^-adaptation), as a
// photographer leaves a sunset darker than noon.
export fn realisticOceanExposure(scene: RealisticOceanScene, sunDirection: vec3f, sunLight: vec3f, ambient: vec3f) -> f32 {
  let rgb = sunLight * max(sunDirection.y, 0.0) + RO_PI * ambient;
  let illuminance = dot(rgb, vec3f(0.2126, 0.7152, 0.0722));
  return scene.exposure * pow(max(illuminance, 1e-5), -scene.adaptation);
}

// --- Hash and noise (integer hash: identical on every GPU) ---------------------------------------

fn realisticOceanPcg2(v: vec2u) -> vec2u {
  var q = v * 1664525u + 1013904223u;
  q.x += q.y * 1664525u;
  q.y += q.x * 1664525u;
  q = q ^ (q >> vec2u(16u));
  q.x += q.y * 1664525u;
  q.y += q.x * 1664525u;
  q = q ^ (q >> vec2u(16u));
  return q;
}

fn realisticOceanHash2(c: vec2f) -> vec2f {
  return vec2f(realisticOceanPcg2(bitcast<vec2u>(vec2i(c)))) * (1.0 / 4294967296.0);
}

// Value noise, 0..1.
export fn realisticOceanNoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * (3.0 - 2.0 * f);
  let a = realisticOceanHash2(i).x;
  let b = realisticOceanHash2(i + vec2f(1.0, 0.0)).x;
  let c = realisticOceanHash2(i + vec2f(0.0, 1.0)).x;
  let d = realisticOceanHash2(i + vec2f(1.0, 1.0)).x;
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Distances to the nearest and second-nearest feature point of a jittered grid (Worley 1996).
export fn realisticOceanCells(p: vec2f) -> vec2f {
  let i = floor(p);
  let f = p - i;
  var f1 = 8.0;
  var f2 = 8.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let o = vec2f(f32(x), f32(y));
      let r = o + realisticOceanHash2(i + o) - f;
      let d = dot(r, r);
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return sqrt(vec2f(f1, f2));
}

// --- Surface -------------------------------------------------------------------------------------

export struct RealisticOceanSurface {
  normal: vec3f,
  // Perceptual roughness for ocean-shading (a = roughness^2).
  roughness: f32,
  // Jacobian of the horizontal displacement of the drawn cascades (1 flat, < 1 compressed).
  jacobian: f32,
  // Weights the cascades were drawn with.
  weights: vec3f,
}

// Shading normal and glitter roughness at rest position p for a pixel whose footprint on the water
// is `area` metres (square root of its area) and `long` metres along its longer axis; `mean` is
// sqrt(area * long). The waves are faded by `area`; the ripples, whose slopes are steepest, by
// `mean`, so they do not sparkle into single pixels; the swell by half of `mean` (its slopes are
// gentle), so it is drawn to about 400 m and gone by 800 m from a 3 m eye, before the long axis of
// a grazing pixel undersamples it into streaks along the horizon. Each cascade
// is drawn with `gain_i * fade_i`; it keeps (gain_i * fade_i)^2 of its slope variance, and
//   alpha^2 = roughness^4 + 2 * sum_i gain_i^2 (1 - fade_i^2) * slopeVariance_i
// (the micro octave counts as a fourth term with the smallest field's variance)
// (GGX's alpha^2 is the total slope variance, twice the per-axis one).
export fn realisticOceanSurface(
  field0: texture_2d<f32>, field1: texture_2d<f32>, field2: texture_2d<f32>, samp: sampler,
  sea: FftOceanCascades, scene: RealisticOceanScene, p: vec2f, area: f32, long: f32) -> RealisticOceanSurface {
  let mean = sqrt(area * long);
  let fade = vec3f(fftOceanCascadesFade(sea, 0.5 * mean).x, fftOceanCascadesFade(sea, area).y,
    fftOceanCascadesFade(sea, mean).z);
  let gain = scene.gain.xyz;
  let w = gain * fade;
  var shaded = sea;
  shaded.choppyScale = sea.choppyScale * scene.gain.w;
  let s = fftOceanCascadesSample(field0, field1, field2, samp, shaded, w, p);

  // The micro octave: the smallest field again, `micro.z` times smaller (height and push too, so
  // its slopes keep their size) and turned, for the centimetre ripples near the camera. Its slope
  // is added to the cascades' slope.
  let c = scene.micro.xy;
  var micro = shaded;
  micro.patchSizes = vec3f(sea.patchSizes.z * scene.micro.z);
  micro.heightScale = sea.heightScale * scene.micro.z;
  micro.choppyScale = shaded.choppyScale * scene.micro.z;
  let fadeMicro = fftOceanCascadesFade(micro, sqrt(area * long)).x;
  let wMicro = scene.micro.w * fadeMicro;
  let q = vec2f(c.x * p.x - c.y * p.y, c.y * p.x + c.x * p.y);
  let m = fftOceanCascadesSample(field2, field2, field2, samp, micro, vec3f(wMicro, 0.0, 0.0), q);
  let slopeA = -s.normal.xz / s.normal.y;
  let slopeM = -m.normal.xz / m.normal.y;
  let slope = slopeA + vec2f(c.x * slopeM.x + c.y * slopeM.y, -c.y * slopeM.x + c.x * slopeM.y);

  let lost = dot(gain * gain * (vec3f(1.0) - fade * fade), scene.slopeVariance)
    + scene.micro.w * scene.micro.w * (1.0 - fadeMicro * fadeMicro) * scene.slopeVariance.z;
  let a0 = scene.roughness * scene.roughness;
  var out: RealisticOceanSurface;
  out.normal = normalize(vec3f(-slope.x, 1.0, -slope.y));
  out.roughness = clamp(sqrt(sqrt(a0 * a0 + 2.0 * lost)), 0.08, 1.0);
  out.jacobian = s.foam;
  out.weights = w;
  return out;
}

// Light that enters a wave on its far side and leaves towards the eye through the thin upper part
// (the green glow of a backlit crest). Not a paper's model: a translucency lobe in the spirit of
// Barre-Brisebois and Bouchard (GDC 2011), taken on horizontal directions because a low sun's light
// crosses the wave sideways: (eye looks towards the sun)^4, times how high the point is on the wave
// (`height` metres above rest, full at `crest`) and how sharp the crest is (`jacobian`), times how much the face turns to the eye, fading
// as the sun climbs (a high sun lights the body from above instead).
export fn realisticOceanGlow(scene: RealisticOceanScene, normal: vec3f, view: vec3f, sunDirection: vec3f,
  sunLight: vec3f, height: f32, crest: f32, jacobian: f32) -> vec3f {
  let v = normalize(vec3f(view.x, 0.0, view.z) + vec3f(0.0, 1e-4, 0.0));
  let l = normalize(vec3f(sunDirection.x, 0.0, sunDirection.z) + vec3f(0.0, 1e-4, 0.0));
  let back = saturate(dot(v, -l));
  let back2 = back * back;
  let up = saturate(height / crest);
  // Only the thin top of a sharp crest: high, and squeezed (Jacobian below 1) by the choppy push.
  let sharp = saturate((1.02 - jacobian) * 5.0);
  let thin = up * up * (3.0 - 2.0 * up) * (0.15 + 0.85 * sharp);
  let face = saturate(dot(normal, view) * 1.5);
  let low = 1.0 - smoothstep(0.15, 0.6, sunDirection.y);
  return scene.glow.rgb * sunLight * (scene.glow.w * back2 * back2 * thin * face * low);
}

// Visible foam (0..1) from its density (0..1) at rest position p: the density erodes a lacy
// structure of cells and threads, so thin old foam keeps only threads and fresh dense foam is
// solid with holes. `footprint` is the square root of the pixel's area in metres: once it covers a
// good part of a cell the structure fades to its mean, so threads never shrink to single pixels.
export fn realisticOceanFoam(scene: RealisticOceanScene, density: f32, p: vec2f, footprint: f32) -> f32 {
  let size = scene.bubbles.w;
  let warp = vec2f(realisticOceanNoise(p / (3.1 * size)), realisticOceanNoise(p / (3.1 * size) + 17.3)) - 0.5;
  // Lace in wind axes, stretched along the wind: the trails behind a crest are streaks.
  let along = vec2f(dot(p, scene.wind.xy), dot(p, vec2f(-scene.wind.y, scene.wind.x)));
  let q = along / (size * vec2f(scene.wind.z, 1.0)) + 1.4 * warp;
  let big = realisticOceanCells(q);
  let small = realisticOceanCells(q * 2.1 + 5.1);
  // 0 at the centre of a cell (the dark holes of the lace), 1 towards its edges (the threads).
  let open = smoothstep(0.08, 0.62, big.x);
  let openSmall = smoothstep(0.1, 0.6, small.x);
  let blotch = realisticOceanNoise(p / (2.2 * size));
  let structure = saturate(0.55 * open + 0.2 * openSmall + 0.45 * blotch - 0.1);
  // Density the point needs to show foam: low on threads, high inside cells.
  // Above 1 in the middle of cells, so even the densest foam keeps a few holes.
  let need = mix(1.15, 0.3, structure);
  let soft = scene.extra.z;
  let lace = smoothstep(need - soft, need + soft, density) * smoothstep(0.18, 0.4, density);
  // Thin foam lets the water through: opacity grows with the density above what the point needs.
  let laceOpacity = lace * (0.55 + 0.45 * smoothstep(need, need + 0.35, density));
  let mean = smoothstep(0.45, 1.0, density) * 0.55;
  let resolved = 1.0 - smoothstep(0.1, 0.4, footprint / size);
  return mix(mean, laceOpacity, resolved);
}

// --- Sky -----------------------------------------------------------------------------------------

// High thin clouds on a plane `CLOUD_HEIGHT` metres up, seen along `direction` (unit, from the eye).
// Returns (in-scattered light, transmittance) for a sky colour `behind`: colour = behind * t + light.
const CLOUD_HEIGHT: f32 = 7000.0;

// `blur` is the angle (radians) one sample stands for: the pixel's for the sky, wider for a
// reflection whose normal wobbles. Octaves finer than that footprint on the cloud plane are
// replaced by their mean, so streaks near the horizon do not alias into single pixels.
export fn realisticOceanCloudDensity(scene: RealisticOceanScene, direction: vec3f, blur: f32) -> f32 {
  if (direction.y <= 0.004) { return 0.0; }
  let at = direction.xz * (CLOUD_HEIGHT / direction.y) + vec2f(scene.time * 6.0, scene.time * 2.0);
  // Metres of cloud plane one sample covers (stretched by 1 / y at grazing).
  let footprint = blur * CLOUD_HEIGHT / (direction.y * direction.y);
  // Streaks: stretched along one axis, warped by a slower noise.
  let c = vec2f(0.8, 0.6);
  let r = vec2f(c.x * at.x - c.y * at.y, c.y * at.x + c.x * at.y);
  var q = r * vec2f(1.0 / 9000.0, 1.0 / 2200.0);
  q += 0.9 * vec2f(realisticOceanNoise(q * 0.7 + 3.0), realisticOceanNoise(q * 0.7 + 11.0));
  var sum = 0.0;
  var amp = 0.5;
  var f = q;
  var scale = footprint / 2200.0;
  for (var i = 0; i < 5; i++) {
    let keep = 1.0 - smoothstep(0.25, 0.8, scale);
    sum += amp * mix(0.5, realisticOceanNoise(f), keep);
    f = f * vec2f(2.03, 2.31) + vec2f(1.7, 9.2);
    scale *= 2.31;
    amp *= 0.5;
  }
  let cover = scene.extra.x;
  let d = smoothstep(1.0 - cover, 1.0 - cover + 0.35, sum);
  // Far clouds sink into the haze.
  return d * smoothstep(0.004, 0.09, direction.y);
}

export fn realisticOceanClouds(scene: RealisticOceanScene, direction: vec3f, blur: f32, sunDirection: vec3f,
  sunLight: vec3f, ambient: vec3f, behind: vec3f) -> vec3f {
  let d = realisticOceanCloudDensity(scene, direction, blur);
  if (d <= 0.0) { return behind; }
  let cosTheta = dot(direction, sunDirection);
  // Henyey-Greenstein mixture: strong forward scattering near the sun, a little everywhere else.
  let g = 0.75;
  let hg = (1.0 - g * g) / (4.0 * RO_PI * pow(1.0 + g * g - 2.0 * g * cosTheta, 1.5));
  let phase = 0.7 * hg + 0.3 / (4.0 * RO_PI);
  let opacity = 0.6 * d;
  let light = sunLight * (phase * 2.2 * scene.extra.y) + ambient * 1.6;
  return behind * (1.0 - opacity) + light * opacity;
}

// --- Picture -------------------------------------------------------------------------------------

// S. Hill's fit of the ACES RRT + ODT (2016), on exposed linear sRGB radiance; 0..1 out.
export fn realisticOceanToneMap(x: vec3f) -> vec3f {
  let input = mat3x3f(
    vec3f(0.59719, 0.07600, 0.02840),
    vec3f(0.35458, 0.90834, 0.13383),
    vec3f(0.04823, 0.01566, 0.83777));
  let output = mat3x3f(
    vec3f(1.60475, -0.10208, -0.00327),
    vec3f(-0.53108, 1.10813, -0.07276),
    vec3f(-0.07367, -0.00605, 1.07602));
  let v = input * x;
  let a = v * (v + 0.0245786) - 0.000090537;
  let b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return saturate(output * (a / b));
}

// Linear 0..1 to the sRGB transfer curve, for outputs whose format does not encode on write.
export fn realisticOceanEncodeSrgb(c: vec3f) -> vec3f {
  let low = c * 12.92;
  let high = 1.055 * pow(max(c, vec3f(0.0031308)), vec3f(1.0 / 2.4)) - 0.055;
  return select(high, low, c <= vec3f(0.0031308));
}
