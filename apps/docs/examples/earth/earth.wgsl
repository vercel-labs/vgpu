// Shades day/night, procedural clouds, sunset, and atmospheric fresnel.

import { fbm3, saturate, valueRemap } from "./planet-common.wgsl";

const PI: f32 = 3.141592653589793;
const NIGHT_LIGHT_COLOR = vec3f(1.0, 0.72, 0.36);
const NIGHT_OCEAN = vec3f(0.008, 0.020, 0.050);
const SUNSET_CLOUD_COLOR = vec3f(0.525, 0.273, 0.249);
const ATMOSPHERE_COLOR = vec3f(0.51, 0.714, 1.0);
const ATMOSPHERE_SUNSET_COLOR = vec3f(1.0, 0.373, 0.349);
const CLOUD_COLOR = vec3f(0.9);
const CLOUD_NORMAL_SCALE: f32 = 0.01;
// Pale gold under the 0.7 cap, so guide lines never bloom.
const GUIDE_COLOR = vec3f(0.78, 0.7, 0.44);
const AXIAL_TILT: f32 = 23.44;
// Grid lines sit behind the named lines at this strength.
const GRID_STRENGTH: f32 = 0.28;

struct EarthUniforms {
  viewProjection: mat4x4f,
  model: mat4x4f,
  cameraPosition: vec3f,
  time: f32,
  lightDirection: vec3f,
  dayMapMix: f32,
  nightMapMix: f32,
  // One bit per reference line: five latitude guides, prime meridian, latitude grid, longitude grid.
  lines: u32,
  // Spacing of the faint latitude and longitude grid, in degrees.
  gridStep: f32,
};

@group(0) @binding(0) var<uniform> earth: EarthUniforms;
@group(0) @binding(1) var surfaceMap: texture_2d<f32>;
@group(0) @binding(2) var cloudMap: texture_2d<f32>;
@group(0) @binding(3) var mapSampler: sampler;
@group(0) @binding(4) var dayMap: texture_2d<f32>;
@group(0) @binding(5) var nightMap: texture_2d<f32>;

struct VertexIn {
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
};

struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
  @location(3) local: vec3f,
};

// Applies the daily spin and the axial tilt to a planet-frame vector.
fn spinToWorld(value: vec3f) -> vec3f {
  return (earth.model * vec4f(value, 0.0)).xyz;
}

@vertex
fn vs_main(input: VertexIn) -> VertexOut {
  var out: VertexOut;
  out.world = spinToWorld(input.position);
  out.normal = spinToWorld(input.normal);
  out.uv = input.uv;
  out.local = input.position;
  out.clip = earth.viewProjection * vec4f(out.world, 1.0);
  return out;
}

fn curveUp(x: f32, factor: f32) -> f32 {
  return (1.0 - factor / (x + factor)) * (factor + 1.0);
}

fn cloudSlope(uv: vec2f, scale: f32) -> vec2f {
  let scaled = scale / 10.0;
  let dx = dpdx(uv);
  let dy = dpdy(uv);
  let center = scaled * textureSample(cloudMap, mapSampler, uv).r;
  return vec2f(
    scaled * textureSample(cloudMap, mapSampler, uv + dx).r - center,
    scaled * textureSample(cloudMap, mapSampler, uv + dy).r - center,
  );
}

fn perturbNormal(surfacePosition: vec3f, surfaceNormal: vec3f, slope: vec2f) -> vec3f {
  let sigmaX = dpdx(surfacePosition);
  let sigmaY = dpdy(surfacePosition);
  let r1 = cross(sigmaY, surfaceNormal);
  let r2 = cross(surfaceNormal, sigmaX);
  let determinant = dot(sigmaX, r1);
  let gradient = sign(determinant) * (slope.x * r1 + slope.y * r2);
  return normalize(abs(determinant) * surfaceNormal - gradient);
}

// Antialiased coverage of a thin line at `center` degrees, `width` being one pixel in degrees.
fn latitudeLine(latitude: f32, center: f32, width: f32) -> f32 {
  return 1.0 - smoothstep(0.25 * width, 1.0 * width, abs(latitude - center));
}

fn lineEnabled(bit: u32) -> f32 {
  return f32((earth.lines >> bit) & 1u);
}

// The named latitude lines, fixed to the ground, each switched by its own bit.
fn latitudeGuides(local: vec3f) -> f32 {
  let latitude = asin(clamp(normalize(local).y, -1.0, 1.0)) * (180.0 / PI);
  let width = max(fwidth(latitude), 1e-4);
  let centers = array<f32, 5>(90.0 - AXIAL_TILT, AXIAL_TILT, 0.0, -AXIAL_TILT, AXIAL_TILT - 90.0);
  var coverage = 0.0;
  for (var index = 0u; index < 5u; index++) {
    coverage = max(coverage, latitudeLine(latitude, centers[index], width) * lineEnabled(index));
  }
  return coverage;
}

// The prime meridian: the 0° longitude half-circle on the +X side, where the photo maps put Greenwich.
fn primeMeridian(local: vec3f) -> f32 {
  let surface = normalize(local);
  let offset = asin(clamp(surface.z, -1.0, 1.0)) * (180.0 / PI);
  let width = max(fwidth(offset), 1e-4);
  return latitudeLine(offset, 0.0, width) * step(0.0, surface.x);
}

// Distance in degrees from `value` to the nearest grid line.
fn gridDistance(value: f32) -> f32 {
  return abs(value - round(value / earth.gridStep) * earth.gridStep);
}

// Faint latitude rings and longitude lines every gridStep degrees.
fn coordinateGrid(local: vec3f) -> f32 {
  let surface = normalize(local);
  let latitude = asin(clamp(surface.y, -1.0, 1.0)) * (180.0 / PI);
  let latitudeWidth = max(fwidth(latitude), 1e-4);
  let rings = latitudeLine(gridDistance(latitude), 0.0, latitudeWidth) * lineEnabled(6u);

  // atan2 jumps at ±180°; a second reading with the seam on the other side gives a clean width there.
  let longitude = atan2(surface.z, surface.x) * (180.0 / PI);
  let flipped = atan2(-surface.z, -surface.x) * (180.0 / PI);
  let longitudeWidth = max(min(fwidth(longitude), fwidth(flipped)), 1e-4);
  // Longitude lines stop at the last latitude ring so they don't crowd the poles.
  let poleLimit = 90.0 - earth.gridStep;
  let poleFade = 1.0 - smoothstep(poleLimit, poleLimit + 1.0, abs(latitude));
  let meridians = latitudeLine(gridDistance(longitude), 0.0, longitudeWidth) * poleFade * lineEnabled(7u);

  return max(rings, meridians) * GRID_STRENGTH;
}

@fragment
fn fs_main(input: VertexOut) -> @location(0) vec4f {
  let lightDirection = normalize(earth.lightDirection);
  let normal = normalize(input.normal);
  let toCamera = earth.cameraPosition - input.world;
  let viewDirection = normalize(toCamera);
  let distanceToCamera = length(toCamera);

  // The bake texture shares this sphere's uv convention, so it samples unshifted.
  let surface = textureSample(surfaceMap, mapSampler, input.uv);
  // Equirect photo runs west to east from longitude 0 at its centre, so sample it mirrored in u.
  let photoUv = vec2f(fract(0.5 - input.uv.x), input.uv.y);
  let photo = textureSample(dayMap, mapSampler, photoUv);
  let albedo = mix(surface.rgb, photo.rgb, earth.dayMapMix);
  // Night photo: dim terrain plus city lights, on the same grid as the day photo.
  let nightPhoto = textureSample(nightMap, mapSampler, photoUv).rgb;
  // Lights are warm and bright; the terrain glow is faint and blue, so subtract it to isolate cities.
  let lightMask = saturate(max(nightPhoto.r, nightPhoto.g) - 0.02);
  // The 4096 downsample dims small clusters, so lift lights harder than the terrain glow.
  let photoLights = nightPhoto * (1.0 + 2.4 * lightMask) * 1.35;
  // Without the photo, fall back to the lights baked into surface.a.
  let bakedLights = NIGHT_LIGHT_COLOR * surface.a * 1.6;
  let nightEmission = mix(bakedLights, photoLights, earth.nightMapMix);
  let slope = cloudSlope(input.uv, CLOUD_NORMAL_SCALE);
  let guideCoverage = max(
    latitudeGuides(input.local),
    max(primeMeridian(input.local) * lineEnabled(5u), coordinateGrid(input.local)),
  );
  var result = vec3f(0.0);

  let rawLambert = dot(normal, lightDirection);
  // Twilight runs to the sun 6 degrees below the horizon, so slightly more than half the planet is lit.
  let dayFactor = saturate(valueRemap(rawLambert, -0.105, 0.22, 0.0, 1.0));
  let sunLight = saturate(rawLambert * 0.8 + 0.35);
  let nightSide = 1.0 - dayFactor;
  result = albedo * mix(0.045, sunLight * 1.12, dayFactor);
  // Night side falls back to deep ocean blue, then city lights show through.
  result = mix(result, NIGHT_OCEAN, nightSide * nightSide);

  let distanceFactor = saturate(1.0 - distanceToCamera);
  var noiseFactor = 0.0;
  if (distanceFactor > 0.0) {
    let rotation = earth.time * 0.005;
    let rotated = vec3f(
      input.local.x * cos(rotation) - input.local.z * sin(rotation),
      input.local.y,
      input.local.x * sin(rotation) + input.local.z * cos(rotation),
    );
    noiseFactor = valueRemap(fbm3(rotated * 100.0, 4), -1.0, 1.0, 0.0, 1.0) * 0.5 * distanceFactor;
  }

  var cloudFactor = textureSample(cloudMap, mapSampler, input.uv).r;
  let cloudNoiseFactor = saturate(valueRemap(cloudFactor, 0.0, 0.5, 0.5, 1.0) * noiseFactor);
  cloudFactor = saturate(cloudFactor - cloudNoiseFactor);

  let cloudNormal = perturbNormal(input.world, normal, slope);
  let cloudNormalFactor = dot(cloudNormal, lightDirection);
  let cloudShadowFactor = curveUp(clamp(valueRemap(cloudNormalFactor, 0.0, 0.3, 0.3, 1.0), 0.3, 1.0), 0.5);
  var cloudColor = CLOUD_COLOR * cloudShadowFactor;

  var sunsetFactor = clamp(valueRemap(rawLambert, -0.1, 0.85, -1.0, 1.0), -1.0, 1.0);
  sunsetFactor = cos(sunsetFactor * PI) * 0.5 + 0.5;
  let sunsetCloudFactor = pow(cloudFactor, 1.5) * sunsetFactor;
  cloudColor = mix(cloudColor, SUNSET_CLOUD_COLOR, sunsetCloudFactor);
  cloudColor = cloudColor * mix(0.08, clamp(sunLight, 0.1, 1.0), dayFactor);
  result = mix(result, cloudColor, saturate(cloudFactor * 0.6));

  // Lights fade in through twilight and are partly hidden under cloud.
  let lightsFade = smoothstep(0.35, 1.0, nightSide);
  result = result + nightEmission * lightsFade * (1.0 - saturate(cloudFactor * 0.55));

  // Guides stay readable on the night side, under the atmosphere rim.
  result = mix(result, GUIDE_COLOR, guideCoverage * 0.65);

  let rim = pow(1.0 - saturate(dot(normal, viewDirection)), 3.5);
  let fresnelSunsetFactor = saturate(valueRemap(dot(-lightDirection, viewDirection), 0.97, 1.0, 0.0, 1.0));
  let atmosphere = mix(ATMOSPHERE_COLOR, ATMOSPHERE_SUNSET_COLOR, fresnelSunsetFactor);
  // The night limb is a thin dim glow, not the bright daytime haze.
  result = mix(result, atmosphere, rim * mix(0.32, 0.8, saturate(dayFactor * 1.4)));

  // Cap at 0.7 so the 0.71 bright-pass threshold blooms only the sun.
  return vec4f(clamp(result * 0.9, vec3f(0.0), vec3f(0.7)), 1.0);
}
