// Volumetric fog in froxels: a volume aligned with the camera's view (W x H screen cells, D depth
// slices) that holds, for each cell, the light the fog scatters towards the camera and how much of what
// lies behind it gets through, with the sun's light shafts from a shadow map.
// B. Wronski, "Volumetric Fog", SIGGRAPH 2014 Advances course (the froxel volume, inject then integrate);
// S. Hillaire, "Physically-based and Unified Volumetric Rendering", SIGGRAPH 2015 (the energy-conserving
// integration of each slice, (S - S e^(-sigma dt)) / sigma). The sun and the sky are sky-view-lut's.
//
// No bindings here. passes/froxel-volumetric-fog-inject.wgsl and passes/froxel-volumetric-fog-integrate.wgsl
// fill the volume; the caller reads it with `froxelVolumetricFogSample` and composites
//   seen = surface * transmittance + inscatter.
//
// Conventions: world space in metres, y up. Cell (i, j, k) is the camera ray through screen point
// ((i + 0.5) / W, (j + 0.5) / H), v down, over the segment from slice k - 1 to slice k, where slice k
// lies maxDistance ((k + 0.5) / D)^2 metres along the ray. The integrated volume holds, at (i, j, k),
// the fog from the camera to slice k.

/** The camera and the extent of the volume (80 bytes). Build it with `froxelVolumetricFogGridValue`. */
export struct FroxelVolumetricFogGrid {
  position: vec3f, tanHalfFov: f32,  // camera position, metres; tan(vertical field of view / 2)
  forward: vec3f, aspect: f32,       // unit; width / height of the picture
  right: vec3f, maxDistance: f32,    // unit; metres along a ray covered by the volume
  up: vec3f, _pad0: f32,             // unit
  size: vec3f, _pad1: f32,           // cells in x, y and depth
}

/**
 * The fog (48 bytes): extinction density * exp(-max(y - baseHeight, 0) / falloff) per metre, of which
 * `albedo` (per channel) is scattered; `anisotropy` is the Henyey-Greenstein g (0 even, towards 1
 * forward). `ambient` scales the light of the sky, `sun` the sun's.
 */
export struct FroxelVolumetricFogMedium {
  albedo: vec3f, density: f32,
  baseHeight: f32, falloff: f32, anisotropy: f32, ambient: f32,
  sun: f32, _pad0: f32, _pad1: f32, _pad2: f32,
}

/**
 * The sun's shadow map: `viewProjection` takes a world point to the map's clip space (x, y in -1..1,
 * z in 0..1, smaller nearer the sun); `enabled` 0 means everything is lit. `bias` is subtracted from a
 * point's depth before the comparison.
 */
export struct FroxelVolumetricFogShadow {
  viewProjection: mat4x4f,
  enabled: f32, bias: f32, _pad0: f32, _pad1: f32,
}

/** What the fog does to the light behind it: seen = surface * transmittance + inscatter. */
export struct FroxelVolumetricFogSample { inscatter: vec3f, transmittance: vec3f }

/** Metres along a ray at slice coordinate `w` (0..1): maxDistance w^2. */
export fn froxelVolumetricFogDistance(grid: FroxelVolumetricFogGrid, w: f32) -> f32 {
  return grid.maxDistance * w * w;
}

/** The slice coordinate of a distance in metres: sqrt(distance / maxDistance). */
export fn froxelVolumetricFogSlice(grid: FroxelVolumetricFogGrid, distance: f32) -> f32 {
  return sqrt(max(distance, 0.0) / grid.maxDistance);
}

/** The unit world direction of the camera ray through screen point `uv` (0..1, v down). */
export fn froxelVolumetricFogRay(grid: FroxelVolumetricFogGrid, uv: vec2f) -> vec3f {
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  return normalize(grid.forward + grid.right * (ndc.x * grid.tanHalfFov * grid.aspect) + grid.up * (ndc.y * grid.tanHalfFov));
}

/** The fog's extinction per metre at height `y`. */
export fn froxelVolumetricFogDensity(medium: FroxelVolumetricFogMedium, y: f32) -> f32 {
  return medium.density * exp(-max(y - medium.baseHeight, 0.0) / medium.falloff);
}

/** Henyey-Greenstein phase, per steradian; `cosTheta` is the cosine of the scattering angle (1: straight on). */
export fn froxelVolumetricFogPhase(g: f32, cosTheta: f32) -> f32 {
  let g2 = g * g;
  return (1.0 - g2) / (4.0 * 3.14159265358979 * pow(max(1.0 + g2 - 2.0 * g * cosTheta, 1e-6), 1.5));
}

/**
 * 1 where the sun reaches world point `p`, 0 in shadow: the 2 x 2 texels around it compared with its
 * depth and blended bilinearly, by the GPU's comparison filter (`compare` must be a linear,
 * clamp-to-edge comparison sampler with `less-equal`, as the item's `shadowSampler` is). Compatibility
 * mode allows no `textureLoad` of a depth texture, so the comparison is the sampler's.
 */
export fn froxelVolumetricFogShadowAt(shadow: FroxelVolumetricFogShadow, map: texture_depth_2d, compare: sampler_comparison, p: vec3f) -> f32 {
  let clip = shadow.viewProjection * vec4f(p, 1.0);
  let ndc = clip.xyz / clip.w;
  let uv = vec2f(0.5 + 0.5 * ndc.x, 0.5 - 0.5 * ndc.y);
  // Sampled in uniform control flow, then discarded where the map does not apply.
  let lit = textureSampleCompareLevel(map, compare, uv, ndc.z - shadow.bias);
  let outside = any(abs(ndc.xy) > vec2f(1.0)) || ndc.z < 0.0 || ndc.z > 1.0;
  return select(lit, 1.0, outside || shadow.enabled < 0.5);
}

/**
 * The light the fog scatters towards the camera per metre at `p`, for a view ray `direction`:
 * scattering * (sunLight * shadow * phase + ambient / 2), `ambient` being sky-view-lut's sky irradiance / pi
 * (the sky fills the upper half of the sphere, half the even phase's weight).
 */
export fn froxelVolumetricFogSource(
  medium: FroxelVolumetricFogMedium, extinction: f32, direction: vec3f, sunDirection: vec3f,
  sunLight: vec3f, skyAmbient: vec3f, shadow: f32,
) -> vec3f {
  let scattering = medium.albedo * extinction;
  // The light travels along -sunDirection and leaves towards the camera along -direction.
  let phase = froxelVolumetricFogPhase(medium.anisotropy, dot(direction, sunDirection));
  return scattering * (medium.sun * sunLight * shadow * phase + medium.ambient * 0.5 * skyAmbient);
}

/**
 * Reads the volume for a surface `distance` metres away through screen point `uv`. 0 or less gives no
 * fog; under the first slice the first is scaled by distance / its distance; beyond the last the last
 * is read.
 */
export fn froxelVolumetricFogSample(
  grid: FroxelVolumetricFogGrid, integrated: texture_3d<f32>, samp: sampler, uv: vec2f, distance: f32,
) -> FroxelVolumetricFogSample {
  if (!(distance > 0.0)) {
    return FroxelVolumetricFogSample(vec3f(0.0), vec3f(1.0));
  }
  let w = froxelVolumetricFogSlice(grid, distance);
  let first = 0.5 / grid.size.z;
  let texel = textureSampleLevel(integrated, samp, vec3f(uv, max(w, first)), 0.0);
  let fade = min(1.0, (w * w) / (first * first));
  return FroxelVolumetricFogSample(texel.rgb * fade, vec3f(1.0 - (1.0 - texel.a) * fade));
}

/** The light behind the fog seen through it: surface * transmittance + inscatter. */
export fn froxelVolumetricFogApply(surface: vec3f, fog: FroxelVolumetricFogSample) -> vec3f {
  return surface * fog.transmittance + fog.inscatter;
}
