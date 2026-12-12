// Aerial perspective as a small volume: the light the air adds between the camera and a surface, and
// how much of the surface's light it lets through, stored for a grid of view rays and distances.
// S. Hillaire, "A Scalable and Production Ready Sky and Atmosphere Rendering Technique", EGSR 2020
// (its aerial-perspective volume), with the air, the tables and the integrator of sky-view-lut, whose
// item this one reads (`uses`). Contract: issue 518 of this repository, with its review applied.
//
// No bindings. The volume pass (passes/aerial-perspective-volume.wgsl) fills two 3D textures; the
// caller's shader reads them with `aerialPerspectiveVolumeSample` and composites
//   seen = surface * transmittance + inscatter.
//
// Conventions (sky-view-lut's): y up; the caller works in metres, inside kilometres with the planet
// centre at the origin and the observer at (0, sky.observerHeight, 0). Texel (i, j, k) of a W x H x D
// volume holds the air along the camera ray through screen point ((i + 0.5) / W, (j + 0.5) / H), v down,
// from the observer to the distance maxDistance ((k + 0.5) / D)^2 metres along the ray.

import {
  SKY_VIEW_LUT_PLANET_RADIUS_OFFSET,
  SkyViewLut,
  skyViewLutMedium,
  skyViewLutMiePhase,
  skyViewLutMultiScatter,
  skyViewLutRayleighPhase,
  skyViewLutRaySphere,
  skyViewLutTransmittance,
} from "../sky-view-lut/sky-view-lut.wgsl";

/** The camera and the extent of a volume (64 bytes). Build it with `aerialPerspectiveVolumeUniform`. */
export struct AerialPerspectiveVolume {
  // Unit vectors, world axes. tanHalfFov: tan(vertical field of view / 2).
  forward: vec3f, tanHalfFov: f32,
  // aspect: width / height of the picture the volume is laid over.
  right: vec3f, aspect: f32,
  // maxDistance: metres along a ray covered by the volume (its last slice centre is at 0.969 of it).
  up: vec3f, maxDistance: f32,
  // Texels in x, y and z.
  size: vec3f, _pad0: f32,
}

/** What the air does to a surface's light: seen = surface * transmittance + inscatter. */
export struct AerialPerspectiveVolumeSample { inscatter: vec3f, transmittance: vec3f }

/** The running state of a march along one ray: light added so far, and the fraction let through. */
export struct AerialPerspectiveVolumeMarch { inscatter: vec3f, transmittance: vec3f }

/** Metres along the ray at slice coordinate `w` (0..1): maxDistance w^2. */
export fn aerialPerspectiveVolumeDistance(volume: AerialPerspectiveVolume, w: f32) -> f32 {
  return volume.maxDistance * w * w;
}

/** The slice coordinate of a distance in metres: sqrt(distance / maxDistance), 0 for distance <= 0. */
export fn aerialPerspectiveVolumeSlice(volume: AerialPerspectiveVolume, distance: f32) -> f32 {
  return sqrt(max(distance, 0.0) / volume.maxDistance);
}

/** The unit world direction of the camera ray through screen point `uv` (0..1, v down). */
export fn aerialPerspectiveVolumeRay(volume: AerialPerspectiveVolume, uv: vec2f) -> vec3f {
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  return normalize(volume.forward + volume.right * (ndc.x * volume.tanHalfFov * volume.aspect) + volume.up * (ndc.y * volume.tanHalfFov));
}

/** The screen point (0..1, v down) of a world direction in front of the camera. */
export fn aerialPerspectiveVolumeScreen(volume: AerialPerspectiveVolume, direction: vec3f) -> vec2f {
  let depth = max(dot(direction, volume.forward), 1e-6);
  let x = dot(direction, volume.right) / (depth * volume.tanHalfFov * volume.aspect);
  let y = dot(direction, volume.up) / (depth * volume.tanHalfFov);
  return vec2f(0.5 + 0.5 * x, 0.5 - 0.5 * y);
}

/** One step of the integrator over [t0, t1] km along the ray, sampled at its midpoint. */
export fn aerialPerspectiveVolumeStep(
  sky: SkyViewLut, transmittance: texture_2d<f32>, multiScatter: texture_2d<f32>, samp: sampler,
  direction: vec3f, t0: f32, t1: f32, march: AerialPerspectiveVolumeMarch,
) -> AerialPerspectiveVolumeMarch {
  let dt = t1 - t0;
  if (dt <= 0.0) {
    return march;
  }
  let origin = vec3f(0.0, sky.observerHeight, 0.0);
  let x = origin + direction * (0.5 * (t0 + t1));
  let r = length(x);
  let up = x / r;
  let medium = skyViewLutMedium(sky, x);
  let muS = dot(sky.sunDirection, up);
  let c = dot(direction, sky.sunDirection);
  let sunT = skyViewLutTransmittance(sky, transmittance, samp, r, muS);
  let shadow = select(1.0, 0.0, skyViewLutRaySphere(x + up * SKY_VIEW_LUT_PLANET_RADIUS_OFFSET, sky.sunDirection, sky.groundRadius) >= 0.0);
  let psi = skyViewLutMultiScatter(sky, multiScatter, samp, r, muS);
  let phased = medium.mie * skyViewLutMiePhase(sky.mieG, c) + medium.rayleigh * skyViewLutRayleighPhase(c);
  let source = sky.sunIlluminance * (shadow * sunT * phased + psi * medium.scattering);
  let k = max(medium.extinction, vec3f(1e-7));
  let stepT = exp(-k * dt);
  return AerialPerspectiveVolumeMarch(
    march.inscatter + march.transmittance * (source - source * stepT) / k,
    march.transmittance * stepT,
  );
}

/**
 * Distance along a ray from a point at radius `r` km on the y axis, with `cosZenith` = direction.y, to
 * the sphere of `radius`: the nearest non-negative root, or -1 on a miss. `r` is passed instead of
 * taken as length(origin): in f32 that length can come back several centimetres short at the planet's
 * radius (measured: 1.906 m above the ground for an observer 1.953 m up), which moves a ground hit
 * seen from a few metres up by a few percent.
 */
export fn aerialPerspectiveVolumeRaySphere(r: f32, cosZenith: f32, radius: f32) -> f32 {
  let b = r * cosZenith;
  let c = (r - radius) * (r + radius);
  let delta = b * b - c;
  if (delta < 0.0) {
    return -1.0;
  }
  let root = sqrt(delta);
  // The two roots are -b - root and -b + root; each is written where it does not cancel.
  let q = -(b + select(-root, root, b >= 0.0));
  if (q == 0.0) {
    return 0.0;
  }
  let near = min(q, c / q);
  let far = max(q, c / q);
  if (near >= 0.0) {
    return near;
  }
  return select(-1.0, far, far >= 0.0);
}

/** Where the air ends along a ray from the observer, km: the ground or the top, whichever is nearer. */
export fn aerialPerspectiveVolumeAirEnd(sky: SkyViewLut, direction: vec3f) -> f32 {
  let bottom = aerialPerspectiveVolumeRaySphere(sky.observerHeight, direction.y, sky.groundRadius);
  let top = aerialPerspectiveVolumeRaySphere(sky.observerHeight, direction.y, sky.atmosphereRadius);
  if (bottom < 0.0) {
    return top;
  }
  return select(bottom, min(top, bottom), top > 0.0);
}

/**
 * Reads the volume for a surface `distance` metres away through screen point `uv`. 0 or less gives
 * no air. Under the first slice (distance < maxDistance (0.5 / D)^2) the first slice is scaled by
 * distance / its distance; beyond the last slice the last one is read.
 */
export fn aerialPerspectiveVolumeSample(
  volume: AerialPerspectiveVolume, inscatter: texture_3d<f32>, transmittance: texture_3d<f32>, samp: sampler,
  uv: vec2f, distance: f32,
) -> AerialPerspectiveVolumeSample {
  if (!(distance > 0.0)) {
    return AerialPerspectiveVolumeSample(vec3f(0.0), vec3f(1.0));
  }
  let w = aerialPerspectiveVolumeSlice(volume, distance);
  let first = 0.5 / volume.size.z;
  let uvw = vec3f(uv, max(w, first));
  let l = textureSampleLevel(inscatter, samp, uvw, 0.0).rgb;
  let t = textureSampleLevel(transmittance, samp, uvw, 0.0).rgb;
  // Below the first slice centre: inscatter and 1 - transmittance grow with the distance.
  let fade = min(1.0, (w * w) / (first * first));
  return AerialPerspectiveVolumeSample(l * fade, 1.0 - (1.0 - t) * fade);
}

/** The surface's light seen through the air: surface * transmittance + inscatter. */
export fn aerialPerspectiveVolumeApply(surface: vec3f, air: AerialPerspectiveVolumeSample) -> vec3f {
  return surface * air.transmittance + air.inscatter;
}
