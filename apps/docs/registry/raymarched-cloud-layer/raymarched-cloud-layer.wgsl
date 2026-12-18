// Volumetric cumulus/stratus clouds between 1.6 and 4.2 km, lit by sky-view-lut's sun and sky.
// A. Schneider and N. Vos, "The Real-Time Volumetric Cloudscapes of Horizon: Zero Dawn" (SIGGRAPH
// 2015) for the noise, weather, height gradient, coverage remap and erosion; M. Wrenninge, "Oz: The
// Great and Volumetric" (SIGGRAPH 2013) for the multiple-scattering octaves; S. Hillaire (SIGGRAPH
// 2016) section 5.6.3 for the energy-conserving step. Extracted from apps/docs/registry/examples/atmosphere/
// (MIT): noise-common.wgsl, clouds-common.wgsl and clouds-march.wgsl, renamed with the prefix.
//
// Pure module: no resources and no entry points. Inside it distances are kilometres with the planet
// centre at the origin and y up. Directions are unit vectors; `dir` points from the eye outwards and
// `sunDirection` towards the sun. Radiance is relative to the sky's sunIlluminance, linear.
import {
  SkyViewLut, skyViewLutLuminance, skyViewLutRaySphere, skyViewLutTransmittance,
} from "../sky-view-lut/sky-view-lut.wgsl";

// 64 bytes; same field order as the example's `Clouds`, with `shadows` and `pad1` replaced by
// `offsetX` and `offsetZ` (the camera's horizontal position, km, a lookup offset). Km.
export struct RaymarchedCloudLayerLayer {
  bottom: f32, top: f32, coverage: f32, density: f32,
  shapeScale: f32, detailScale: f32, weatherScale: f32, wind: f32,
  detailStrength: f32, groundRadius: f32, curlStrength: f32, detailLodDistance: f32,
  typeBias: f32, seed: f32, offsetX: f32, offsetZ: f32,
}

// 80 bytes; the march pass's uniform. origin in km, planet-centric; size of the view target.
export struct RaymarchedCloudLayerRay {
  origin: vec3f, _pad0: f32,
  rayForward: vec3f, _pad1: f32,
  rayRight: vec3f, _pad2: f32,
  rayUp: vec3f, _pad3: f32,
  size: vec2f, _pad4: vec2f,
}

// Entry/exit of the cloud shell along a ray (km). `valid` is false when the ray misses the shell
// or hits the planet; `end` is already capped at start + 70 km.
export struct RaymarchedCloudLayerRange { start: f32, end: f32, valid: bool }

// Step budget from horizon to zenith rays (the example's fast mode, never doubled here).
const RAYMARCHED_CLOUD_LAYER_MARCH_STEPS: f32 = 160.0;
const RAYMARCHED_CLOUD_LAYER_MIN_MARCH_STEPS: f32 = 80.0;
const RAYMARCHED_CLOUD_LAYER_MAX_MARCH_STEPS: i32 = 320;
// Densities below this are treated as the cloud surface and marched with half steps.
const RAYMARCHED_CLOUD_LAYER_EDGE_DENSITY: f32 = 0.12;
const RAYMARCHED_CLOUD_LAYER_LIGHT_STEPS: i32 = 6;
const RAYMARCHED_CLOUD_LAYER_MAX_MARCH_DISTANCE: f32 = 70.0;
// Extinction per unit density, 1/km (cumulus, ~0.03/m).
const RAYMARCHED_CLOUD_LAYER_EXTINCTION: f32 = 32.0;
const RAYMARCHED_CLOUD_LAYER_ALBEDO: f32 = 0.97;
const RAYMARCHED_CLOUD_LAYER_FORWARD_G: f32 = 0.75;
const RAYMARCHED_CLOUD_LAYER_BACK_G: f32 = -0.3;
// Multiple-scattering octaves (Wrenninge): per-octave scattering, extinction and phase-eccentricity
// multipliers. Scattering 0.5: thick bases darken with the column above them.
const RAYMARCHED_CLOUD_LAYER_MS_OCTAVES: i32 = 6;
const RAYMARCHED_CLOUD_LAYER_MS_SCATTER: f32 = 0.5;
const RAYMARCHED_CLOUD_LAYER_MS_EXTINCTION: f32 = 0.5;
const RAYMARCHED_CLOUD_LAYER_MS_PHASE: f32 = 0.5;
// Mean of the detail fbm over the noise volume (measured 0.494): what the erosion applies where its
// pattern has faded out.
const RAYMARCHED_CLOUD_LAYER_DETAIL_FBM_MEAN: f32 = 0.5;
const RAYMARCHED_CLOUD_LAYER_PI: f32 = 3.14159265358979;
// Samples of the planet-shadow test start this far (km) above the sample point.
const RAYMARCHED_CLOUD_LAYER_PLANET_RADIUS_OFFSET: f32 = 0.01;
// Largest finite half float.
const RAYMARCHED_CLOUD_LAYER_HALF_MAX: f32 = 65504.0;

// ---------------------------------------------------------------------------------------------
// What a caller uses.

// The cloud texel for a full-resolution pixel: uv = fragCoord.xy / outputSize, with the item's
// linear clamp sampler (bilinear upsample).
export fn raymarchedCloudLayerSample(view: texture_2d<f32>, samp: sampler, uv: vec2f) -> vec4f {
  return textureSampleLevel(view, samp, uv, 0.0);
}

// What is behind the clouds (the sky, the sun disc) seen through them: rgb is premultiplied.
export fn raymarchedCloudLayerOver(cloud: vec4f, behind: vec3f) -> vec3f {
  return behind * cloud.a + cloud.rgb;
}

// Factor for a sun disc behind the clouds: 0 where the march stopped at its 1% transmittance cut-off,
// so the disc (about 14000 times sunIlluminance) cannot show through thick cloud.
export fn raymarchedCloudLayerDiscVisibility(cloud: vec4f) -> f32 {
  return saturate((cloud.a - 0.01) / 0.99);
}

// ---------------------------------------------------------------------------------------------
// Tileable 3D noise for the cloud textures. Every function wraps its lattice at `period`, so a
// texture filled over [0, 1) with an integer frequency repeats seamlessly.

export fn raymarchedCloudLayerPcg3d(input: vec3u) -> vec3u {
  var v = input * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}

export fn raymarchedCloudLayerHashCell(cell: vec3i, period: i32) -> vec3f {
  let wrapped = vec3u((cell % period + period) % period);
  return vec3f((raymarchedCloudLayerPcg3d(wrapped) >> vec3u(8u)) & vec3u(0xffffffu)) / 16777215.0;
}

// Tileable gradient noise in roughly [-1, 1].
export fn raymarchedCloudLayerPerlin3(p: vec3f, period: f32) -> f32 {
  let cell = floor(p);
  let f = p - cell;
  let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let base = vec3i(cell);
  let n = i32(period);
  var corners: array<f32, 8>;
  for (var i = 0; i < 8; i += 1) {
    let offset = vec3i(i & 1, (i >> 1) & 1, (i >> 2) & 1);
    let gradient = normalize(raymarchedCloudLayerHashCell(base + offset, n) * 2.0 - 1.0);
    corners[i] = dot(gradient, f - vec3f(offset));
  }
  let x0 = mix(corners[0], corners[1], w.x);
  let x1 = mix(corners[2], corners[3], w.x);
  let x2 = mix(corners[4], corners[5], w.x);
  let x3 = mix(corners[6], corners[7], w.x);
  return mix(mix(x0, x1, w.y), mix(x2, x3, w.y), w.z) * 1.4;
}

// Tileable cellular noise: distance to the nearest feature point, in [0, ~1].
export fn raymarchedCloudLayerWorley3(p: vec3f, period: f32) -> f32 {
  let cell = floor(p);
  let f = p - cell;
  let base = vec3i(cell);
  let n = i32(period);
  var minDistance = 1e9;
  for (var z = -1; z <= 1; z += 1) {
    for (var y = -1; y <= 1; y += 1) {
      for (var x = -1; x <= 1; x += 1) {
        let offset = vec3i(x, y, z);
        let feature = raymarchedCloudLayerHashCell(base + offset, n) + vec3f(offset) - f;
        minDistance = min(minDistance, dot(feature, feature));
      }
    }
  }
  return sqrt(minDistance);
}

export fn raymarchedCloudLayerPerlinFbm(p: vec3f, frequency: f32, octaves: i32) -> f32 {
  var f = frequency;
  var amplitude = 1.0;
  var sum = 0.0;
  var norm = 0.0;
  for (var i = 0; i < octaves; i += 1) {
    sum += raymarchedCloudLayerPerlin3(p * f, f) * amplitude;
    norm += amplitude;
    f *= 2.0;
    amplitude *= 0.5;
  }
  return sum / norm;
}

export fn raymarchedCloudLayerRemap(value: f32, low: f32, high: f32, newLow: f32, newHigh: f32) -> f32 {
  return newLow + (value - low) / (high - low) * (newHigh - newLow);
}

// ---------------------------------------------------------------------------------------------
// Weather and density.

export fn raymarchedCloudLayerHeightFraction(layer: RaymarchedCloudLayerLayer, altitude: f32) -> f32 {
  return saturate((altitude - layer.bottom) / (layer.top - layer.bottom));
}

// Weather texel at tangent-plane `xz` (km, the offset already added). The seed walks the tileable
// map; the wind moves the lookup towards +x/+z, so the field drifts towards -x/-z.
export fn raymarchedCloudLayerWeather(weather: texture_2d<f32>, samp: sampler, layer: RaymarchedCloudLayerLayer, xz: vec2f) -> vec4f {
  let seedOffset = vec2f(0.31 + fract(layer.seed * 0.173), 0.62 + fract(layer.seed * 0.377));
  return textureSampleLevel(weather, samp, xz / layer.weatherScale + seedOffset + vec2f(layer.wind * 0.004, layer.wind * 0.001), 0.0);
}

// Cumulus grows tall, stratus stays flat; both vanish at the layer bounds. A long taper raises the
// iso-surface threshold with height, so the 3D noise decides where each column's top sits.
export fn raymarchedCloudLayerHeightGradient(hf: f32, cloudType: f32) -> f32 {
  let stratus = smoothstep(0.0, 0.08, hf) * (1.0 - smoothstep(0.2, 0.42, hf));
  let cumulus = smoothstep(0.0, 0.1, hf) * (1.0 - smoothstep(0.45, 1.0, hf));
  return mix(stratus, cumulus, cloudType);
}

// Cloud density in [0, layer.density]. `position` is planet-centric (km); its xz plus the layer's
// offset is the tangent-plane coordinate. `cheap` skips the erosion detail (light marches).
// `viewDistance` from the camera drives the detail LOD rings (coarse to 4x, curl to 2x, fine to 1x
// detailLodDistance); past a ring the erosion continues at its mean.
export fn raymarchedCloudLayerDensity(
  layer: RaymarchedCloudLayerLayer, shape: texture_3d<f32>, detail: texture_3d<f32>, weather: texture_2d<f32>,
  curl: texture_2d<f32>, noiseSampler: sampler,
  position: vec3f, altitude: f32, viewDistance: f32, cheap: bool,
) -> f32 {
  let rawHf = raymarchedCloudLayerHeightFraction(layer, altitude);
  if (rawHf <= 0.0 || rawHf >= 1.0) { return 0.0; }
  let xz = position.xz + vec2f(layer.offsetX, layer.offsetZ);
  let w = raymarchedCloudLayerWeather(weather, noiseSampler, layer, xz);
  let coverage = saturate(raymarchedCloudLayerRemap(w.r, 0.3, 0.75, 0.0, 1.0) * layer.coverage * 1.2);
  if (coverage <= 0.0) { return 0.0; }
  // The constant offset picks a pleasant patch of the tiled noise around the origin.
  let unwarped = vec3f(xz.x, altitude, xz.y) + vec3f(53.0 + layer.wind * 0.02, 0.0, 29.0);
  // Gentle low-frequency domain warp hides the lattice of the tiled noise.
  let warp = textureSampleLevel(shape, noiseSampler, unwarped / (layer.shapeScale * 2.7) + vec3f(0.5, 0.2, 0.8), 0.0).gba - 0.5;
  let p = unwarped + warp * layer.shapeScale * 0.22;
  let s = textureSampleLevel(shape, noiseSampler, p / layer.shapeScale, 0.0);
  // Top relief: the low-frequency Worley cells decide how high each column reaches.
  let relief = mix(0.7, 1.1, s.r * 0.5 + s.g * 0.3 + s.b * 0.2);
  let hf = rawHf / (mix(0.7, 1.0, w.b) * relief);
  if (hf >= 1.0) { return 0.0; }
  let gradient = raymarchedCloudLayerHeightGradient(hf, saturate(w.g + layer.typeBias));
  if (gradient <= 0.0) { return 0.0; }
  let lowFbm = s.g * 0.625 + s.b * 0.25 + s.a * 0.125;
  var base = saturate(raymarchedCloudLayerRemap(s.r, lowFbm - 1.0, 1.0, 0.0, 1.0)) * gradient;
  base = saturate(raymarchedCloudLayerRemap(base, 1.0 - coverage, 1.0, 0.0, 1.0));
  // A small floor keeps the air between clouds clear instead of a faint fog.
  base = saturate((base - 0.06) / 0.94);
  if (base <= 0.0) { return 0.0; }
  // Interior structure so the optical depth varies, and a sharpening that makes the surface opaque
  // within metres. The erosion below runs on the soft base first: it needs the wide edge band.
  let interior = mix(0.35, 1.0, lowFbm) * layer.density;
  if (cheap) { return saturate(base * 2.2) * interior; }
  let edge = 1.0 - smoothstep(0.3, 0.6, base);
  let strength = edge * layer.detailStrength;
  if (strength <= 0.0) { return saturate(base * 2.2) * interior; }
  let coarseLod = 1.0 - smoothstep(layer.detailLodDistance * 3.0, layer.detailLodDistance * 4.0, viewDistance);
  var detailFbm = RAYMARCHED_CLOUD_LAYER_DETAIL_FBM_MEAN;
  if (coarseLod > 0.0) {
    let curlLod = 1.0 - smoothstep(layer.detailLodDistance * 1.5, layer.detailLodDistance * 2.0, viewDistance);
    let fineLod = 1.0 - smoothstep(layer.detailLodDistance * 0.6, layer.detailLodDistance, viewDistance);
    var distorted = p;
    if (curlLod > 0.0) {
      // Curl distortion of the lookup makes the edges wispy; it grows towards the cloud top.
      let flow = textureSampleLevel(curl, noiseSampler, p.xz / (layer.detailScale * 5.0), 0.0).rg * 2.0 - 1.0;
      distorted = p + vec3f(flow.x, 0.0, flow.y) * layer.curlStrength * curlLod * (0.3 + 0.7 * hf);
    }
    let coarse = textureSampleLevel(detail, noiseSampler, distorted / layer.detailScale, 0.0).rgb;
    var sampled = coarse.r * 0.625 + coarse.g * 0.25 + coarse.b * 0.125;
    if (fineLod > 0.0) {
      let fine = textureSampleLevel(detail, noiseSampler, distorted / (layer.detailScale * 0.27) + vec3f(0.5), 0.0).rgb;
      sampled = mix(sampled, fine.r * 0.625 + fine.g * 0.25 + fine.b * 0.125, 0.3 * fineLod);
    }
    detailFbm = mix(RAYMARCHED_CLOUD_LAYER_DETAIL_FBM_MEAN, sampled, coarseLod);
  }
  let modifier = mix(detailFbm, 1.0 - detailFbm, saturate(hf * 8.0)) * 0.45 * strength;
  let eroded = saturate(raymarchedCloudLayerRemap(base, modifier, 1.0, 0.0, 1.0));
  return saturate(eroded * 2.2) * interior;
}

// ---------------------------------------------------------------------------------------------
// Range along a ray.

// Both intersections with a sphere at the origin: (near, far), or (-1, -1) when missed. Written as
// the example (r^2 - R^2 in f32): about 0.3 m lost at the zenith, 14 m at the horizon.
fn raymarchedCloudLayerRaySphereBoth(origin: vec3f, dir: vec3f, radius: f32) -> vec2f {
  let b = 2.0 * dot(dir, origin);
  let c = dot(origin, origin) - radius * radius;
  let delta = b * b - 4.0 * c;
  if (delta < 0.0) { return vec2f(-1.0); }
  let root = sqrt(delta);
  return vec2f((-b - root) * 0.5, (-b + root) * 0.5);
}

// Entry/exit of the cloud shell for a camera below, inside or above it; invalid when the ray hits
// the planet. `end` is capped at start + 70 km.
export fn raymarchedCloudLayerRange(layer: RaymarchedCloudLayerLayer, origin: vec3f, dir: vec3f) -> RaymarchedCloudLayerRange {
  if (skyViewLutRaySphere(origin, dir, layer.groundRadius) >= 0.0) {
    return RaymarchedCloudLayerRange(0.0, 0.0, false);
  }
  let viewHeight = length(origin);
  let rBottom = layer.groundRadius + layer.bottom;
  let rTop = layer.groundRadius + layer.top;
  let bottom = raymarchedCloudLayerRaySphereBoth(origin, dir, rBottom);
  let top = raymarchedCloudLayerRaySphereBoth(origin, dir, rTop);
  var range = RaymarchedCloudLayerRange(0.0, 0.0, false);
  if (viewHeight < rBottom) {
    // Below the layer: the far bottom intersection is the entry, the far top one the exit.
    range = RaymarchedCloudLayerRange(max(bottom.y, 0.0), top.y, top.y > 0.0);
  } else if (viewHeight > rTop) {
    // Above the layer: enter at the near top intersection, exit at the near bottom one (or the far top).
    if (top.x < 0.0) { return RaymarchedCloudLayerRange(0.0, 0.0, false); }
    range = RaymarchedCloudLayerRange(top.x, select(top.y, bottom.x, bottom.x > 0.0), true);
  } else {
    range = RaymarchedCloudLayerRange(0.0, select(top.y, bottom.x, bottom.x > 0.0), true);
  }
  range.end = min(range.end, range.start + RAYMARCHED_CLOUD_LAYER_MAX_MARCH_DISTANCE);
  return range;
}

// ---------------------------------------------------------------------------------------------
// Phase, multiple scattering, light.

export fn raymarchedCloudLayerHenyeyGreenstein(cosTheta: f32, g: f32) -> f32 {
  let g2 = g * g;
  return (1.0 - g2) / (4.0 * RAYMARCHED_CLOUD_LAYER_PI * pow(1.0 + g2 - 2.0 * g * cosTheta, 1.5));
}

fn raymarchedCloudLayerDualLobePhase(cosTheta: f32, octave: f32) -> f32 {
  return mix(
    raymarchedCloudLayerHenyeyGreenstein(cosTheta, RAYMARCHED_CLOUD_LAYER_FORWARD_G * octave),
    raymarchedCloudLayerHenyeyGreenstein(cosTheta, RAYMARCHED_CLOUD_LAYER_BACK_G * octave),
    0.3,
  );
}

// Per-octave phase times scattering weight. Depends only on the ray/sun angle: built once per ray.
export fn raymarchedCloudLayerOctavePhases(cosTheta: f32) -> array<f32, 6> {
  var phases: array<f32, 6>;
  var scatter = 1.0;
  var phaseScale = 1.0;
  for (var i = 0; i < RAYMARCHED_CLOUD_LAYER_MS_OCTAVES; i += 1) {
    phases[i] = scatter * raymarchedCloudLayerDualLobePhase(cosTheta, phaseScale);
    scatter *= RAYMARCHED_CLOUD_LAYER_MS_SCATTER;
    phaseScale *= RAYMARCHED_CLOUD_LAYER_MS_PHASE;
  }
  return phases;
}

// Sum of attenuated scattering octaves; octave k sees exp(-od / 2^k): one exp for the last octave,
// then squaring going down.
export fn raymarchedCloudLayerMultiScatter(opticalDepth: f32, phases: array<f32, 6>) -> f32 {
  var sum = 0.0;
  var attenuation = exp(-opticalDepth * pow(RAYMARCHED_CLOUD_LAYER_MS_EXTINCTION, f32(RAYMARCHED_CLOUD_LAYER_MS_OCTAVES - 1)));
  for (var i = RAYMARCHED_CLOUD_LAYER_MS_OCTAVES - 1; i >= 0; i -= 1) {
    sum += phases[i] * attenuation;
    attenuation *= attenuation;
  }
  return sum;
}

// Optical depth towards the sun (already times the extinction) with doubling steps (20 m to 640 m).
// The three nearest samples use the full, eroded density and are jittered by `noise`; the far ones
// skip erosion and are weighted 0.75.
export fn raymarchedCloudLayerLightOpticalDepth(
  layer: RaymarchedCloudLayerLayer, shape: texture_3d<f32>, detail: texture_3d<f32>, weather: texture_2d<f32>,
  curl: texture_2d<f32>, noiseSampler: sampler,
  position: vec3f, sunDirection: vec3f, viewDistance: f32, noise: f32,
) -> f32 {
  var depth = 0.0;
  var t = 0.0;
  var step = 0.02;
  for (var i = 0; i < RAYMARCHED_CLOUD_LAYER_LIGHT_STEPS; i += 1) {
    let near = i < 3;
    let sample = t + step * select(0.5, mix(0.25, 0.75, noise), near);
    let samplePosition = position + sunDirection * sample;
    let altitude = length(samplePosition) - layer.groundRadius;
    depth += raymarchedCloudLayerDensity(layer, shape, detail, weather, curl, noiseSampler, samplePosition, altitude, viewDistance, !near)
      * step * select(0.75, 1.0, near);
    t += step;
    step *= 2.0;
  }
  return depth * RAYMARCHED_CLOUD_LAYER_EXTINCTION;
}

// pcg2d (Jarzynski & Olano 2020).
fn raymarchedCloudLayerPcg2d(v: vec2u) -> vec2u {
  var p = v * 1664525u + 1013904223u;
  p.x += p.y * 1664525u;
  p.y += p.x * 1664525u;
  p ^= p >> vec2u(16u);
  p.x += p.y * 1664525u;
  p.y += p.x * 1664525u;
  p ^= p >> vec2u(16u);
  return p;
}

// March offset per view texel in [0, 1): white noise across texels, static over time (the example's
// marchNoise at frame 0).
export fn raymarchedCloudLayerNoise(texel: vec2i) -> f32 {
  let spatial = f32(raymarchedCloudLayerPcg2d(vec2u(texel)).x) / 4294967296.0;
  return fract(spatial);
}

// ---------------------------------------------------------------------------------------------
// The march.

// Premultiplied in-scattered radiance (rgb) and transmittance (a) of the cloud layer along the ray
// from `origin` (km, planet-centric) in unit `dir`; (0, 0, 0, 1) when empty. `noise` in [0, 1)
// offsets the first sample. The sky's sun, illuminance and tables light the clouds.
export fn raymarchedCloudLayerMarch(
  layer: RaymarchedCloudLayerLayer, sky: SkyViewLut,
  shape: texture_3d<f32>, detail: texture_3d<f32>, weather: texture_2d<f32>, curl: texture_2d<f32>, noiseSampler: sampler,
  transmittance: texture_2d<f32>, skyView: texture_2d<f32>, skySampler: sampler,
  origin: vec3f, dir: vec3f, noise: f32,
) -> vec4f {
  let empty = vec4f(0.0, 0.0, 0.0, 1.0);
  let range = raymarchedCloudLayerRange(layer, origin, dir);
  if (!range.valid || range.end <= range.start || layer.coverage <= 0.0) { return empty; }

  let sunDirection = sky.sunDirection;
  let groundRadius = layer.groundRadius;
  let phases = raymarchedCloudLayerOctavePhases(dot(dir, sunDirection));

  // Sky ambient: the sky 60 degrees from the zenith, 90 degrees of azimuth from the sun (the
  // example's skyViewUv(viewHeight, 0.5, 0.0)), at the sky's observer height.
  let k = sqrt(0.75);
  let horizontal = vec2f(sunDirection.x, sunDirection.z);
  let horizontalSquared = dot(horizontal, horizontal);
  var ambientDirection = vec3f(k, 0.5, 0.0);
  if (horizontalSquared >= 1e-12) {
    let h = horizontal / sqrt(horizontalSquared);
    ambientDirection = vec3f(-k * h.y, 0.5, k * h.x);
  }
  let skyAmbient = skyViewLutLuminance(sky, skyView, skySampler, ambientDirection);
  let groundBounce = 0.15 * sky.sunIlluminance
    * skyViewLutTransmittance(sky, transmittance, skySampler, groundRadius, sunDirection.y)
    * max(sunDirection.y, 0.0) / RAYMARCHED_CLOUD_LAYER_PI;

  // Rays near the horizon cross far more cloud than rays near the zenith: the budget follows the elevation.
  let stepBudget = mix(RAYMARCHED_CLOUD_LAYER_MARCH_STEPS, RAYMARCHED_CLOUD_LAYER_MIN_MARCH_STEPS, abs(dir.y));
  let fineStep = max(0.02, (range.end - range.start) / stepBudget);
  let coarseStep = fineStep * 2.0;
  var t = range.start + fineStep * noise;
  var cloudTransmittance = 1.0;
  var luminance = vec3f(0.0);
  var depthSum = 0.0;
  var emptySamples = 0;
  var coarse = false;
  for (var i = 0; i < RAYMARCHED_CLOUD_LAYER_MAX_MARCH_STEPS; i += 1) {
    if (t >= range.end || cloudTransmittance < 0.01 || f32(i) >= stepBudget) { break; }
    let position = origin + dir * t;
    let altitude = length(position) - groundRadius;
    let sampleDensity = raymarchedCloudLayerDensity(layer, shape, detail, weather, curl, noiseSampler, position, altitude, t, false);
    if (sampleDensity <= 0.0) {
      emptySamples += 1;
      // After a few empty fine samples switch to coarse stepping; the pull-back below restores precision.
      coarse = emptySamples > 3;
      t += select(fineStep, coarseStep, coarse);
      continue;
    }
    if (coarse) {
      // A coarse step hit density: back up and resample finely.
      coarse = false;
      emptySamples = 0;
      t -= coarseStep - fineStep;
      continue;
    }
    emptySamples = 0;
    // Thin samples are the cloud's visible surface: halve the step there.
    let step = select(fineStep, fineStep * 0.5, sampleDensity < RAYMARCHED_CLOUD_LAYER_EDGE_DENSITY);
    let hf = raymarchedCloudLayerHeightFraction(layer, altitude);
    let up = position / length(position);
    let sunZenithCos = dot(up, sunDirection);
    // Planet shadow: after sunset only clouds whose own horizon still shows the sun stay lit.
    let earthShadow = select(1.0, 0.0, sunDirection.y < 0.06
      && skyViewLutRaySphere(position + up * RAYMARCHED_CLOUD_LAYER_PLANET_RADIUS_OFFSET, sunDirection, groundRadius) >= 0.0);
    let sunTransmittance = skyViewLutTransmittance(sky, transmittance, skySampler, groundRadius + altitude, sunZenithCos) * earthShadow;
    let opticalDepth = raymarchedCloudLayerLightOpticalDepth(layer, shape, detail, weather, curl, noiseSampler, position, sunDirection, t, noise);
    let sunScatter = raymarchedCloudLayerMultiScatter(opticalDepth, phases);
    // The sky lights a sample through the cloud above it; the sun's optical depth stands in for it
    // while the sun is high. The ground bounce stays small.
    let skyOcclusion = exp(-opticalDepth * 0.3 * saturate(sunDirection.y * 1.5));
    let ambient = skyAmbient * mix(0.12, 0.75, hf) * skyOcclusion + groundBounce * (1.0 - hf) * 0.1;
    let extinction = RAYMARCHED_CLOUD_LAYER_EXTINCTION * sampleDensity;
    let scattered = RAYMARCHED_CLOUD_LAYER_ALBEDO * extinction * (sky.sunIlluminance * sunTransmittance * sunScatter + ambient);
    let stepTransmittance = exp(-extinction * step);
    // Energy-conserving step (Hillaire 2016, 5.6.3).
    luminance += cloudTransmittance * (scattered - scattered * stepTransmittance) / extinction;
    depthSum += t * cloudTransmittance * (1.0 - stepTransmittance);
    cloudTransmittance *= stepTransmittance;
    t += step;
  }

  let opacity = 1.0 - cloudTransmittance;
  if (opacity <= 0.0) { return empty; }
  // Aerial perspective at the transmittance-weighted mean depth: the air between the eye and the
  // cloud dims its light by Tair and adds the sky's radiance in the share `haze` of the whole path.
  let meanDepth = depthSum / opacity;
  let r0 = length(origin);
  let mu0 = dot(origin, dir) / r0;
  let rd = sqrt(meanDepth * meanDepth + 2.0 * r0 * mu0 * meanDepth + r0 * r0);
  let mud = (r0 * mu0 + meanDepth) / rd;
  let totalTransmittance = skyViewLutTransmittance(sky, transmittance, skySampler, r0, mu0);
  let beyond = skyViewLutTransmittance(sky, transmittance, skySampler, rd, mud);
  let airTransmittance = clamp(totalTransmittance / max(beyond, vec3f(1e-6)), vec3f(0.0), vec3f(1.0));
  let haze = clamp((1.0 - airTransmittance) / max(1.0 - totalTransmittance, vec3f(1e-4)), vec3f(0.0), vec3f(1.0));
  let raised = vec3f(dir.x, max(dir.y, 0.0), dir.z);
  let skyDirection = raised / max(length(raised), 1e-6);
  let skyRadiance = skyViewLutLuminance(sky, skyView, skySampler, skyDirection);
  let color = luminance * airTransmittance + skyRadiance * haze * opacity;
  return vec4f(min(color, vec3f(RAYMARCHED_CLOUD_LAYER_HALF_MAX)), cloudTransmittance);
}
