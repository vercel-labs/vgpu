// Gerstner (trochoidal) waves, after Fournier and Reeves 1986, "A Simple Model of Ocean Waves"
// (https://doi.org/10.1145/15886.15894). Pure primitive module: structs and functions only; the entry
// shader declares the uniform, typed with `GerstnerWaves`.
//
// For wave i with unit direction D, wavelength L and steepness Q:
//   k = 2*pi / L, w = sqrt(g * k), A = Q / k, th = k * dot(D, p0) - w * t
//   position.xz = p0 - sum D * A * sin(th)
//   position.y  =      sum     A * cos(th)
// The normal is normalize(cross(dP/dz, dP/dx)), +y on a flat surface. Right-handed, y up.
// Keep the sum of steepness at or below 1 so crests do not loop; nothing here clamps it.

const GERSTNER_MAX_WAVES: u32 = 8u;
const GERSTNER_TAU: f32 = 6.283185307179586;

export struct GerstnerWave {
  // Unit direction of travel on the xz plane (x, z). The CPU side normalizes it.
  direction: vec2f,
  // Wavelength in metres; must be > 0.
  wavelength: f32,
  // Steepness Q in [0, 1]; amplitude is Q / k.
  steepness: f32,
}

export struct GerstnerWaves {
  waves: array<GerstnerWave, 8>,
  // Number of active waves, read up to 8.
  count: u32,
  // Gravity in m/s^2 (9.81 by default on the CPU side).
  gravity: f32,
}

export struct GerstnerSample {
  // Displaced world position (x, y, z).
  position: vec3f,
  // Unit surface normal.
  normal: vec3f,
}

export fn gerstnerSample(waves: GerstnerWaves, p0: vec2f, time: f32) -> GerstnerSample {
  var offset = vec3f(0.0);
  // Accumulated partial derivatives, minus the identity part:
  //   dP/dx = (1 - sxx, -sx, -sxz), dP/dz = (-sxz, -sz, 1 - szz)
  var sxx = 0.0;
  var sxz = 0.0;
  var szz = 0.0;
  var sx = 0.0;
  var sz = 0.0;
  let count = min(waves.count, GERSTNER_MAX_WAVES);
  for (var i = 0u; i < count; i++) {
    let wave = waves.waves[i];
    let d = wave.direction;
    let k = GERSTNER_TAU / wave.wavelength;
    let w = sqrt(waves.gravity * k);
    let a = wave.steepness / k;
    let theta = k * dot(d, p0) - w * time;
    let s = sin(theta);
    let c = cos(theta);
    offset += vec3f(-d.x * a * s, a * c, -d.y * a * s);
    // d(A sin th)/dx = A k Dx cos th = Q Dx cos th; d(A cos th)/dx = -Q Dx sin th.
    let qc = wave.steepness * c;
    let qs = wave.steepness * s;
    sxx += d.x * d.x * qc;
    sxz += d.x * d.y * qc;
    szz += d.y * d.y * qc;
    sx += d.x * qs;
    sz += d.y * qs;
  }
  let dPdx = vec3f(1.0 - sxx, -sx, -sxz);
  let dPdz = vec3f(-sxz, -sz, 1.0 - szz);
  let position = vec3f(p0.x, 0.0, p0.y) + offset;
  let n = cross(dPdz, dPdx);
  let n2 = dot(n, n);
  let normal = select(vec3f(0.0, 1.0, 0.0), n * inverseSqrt(n2), n2 > 0.0);
  return GerstnerSample(position, normal);
}

export fn gerstnerDisplacement(waves: GerstnerWaves, p0: vec2f, time: f32) -> vec3f {
  var offset = vec3f(0.0);
  let count = min(waves.count, GERSTNER_MAX_WAVES);
  for (var i = 0u; i < count; i++) {
    let wave = waves.waves[i];
    let k = GERSTNER_TAU / wave.wavelength;
    let w = sqrt(waves.gravity * k);
    let a = wave.steepness / k;
    let theta = k * dot(wave.direction, p0) - w * time;
    let s = sin(theta);
    offset += vec3f(-wave.direction.x * a * s, a * cos(theta), -wave.direction.y * a * s);
  }
  return offset;
}
