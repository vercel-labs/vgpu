/**
 * Gerstner waves on the CPU. The same formula as `gerstner.wgsl`, written from the equations
 * (Fournier and Reeves 1986) so the two implementations can be compared.
 *
 *   k = 2*pi / L          w = sqrt(g * k)          A = Q / k
 *   th = k * dot(D, p0) - w * t
 *   position.xz = p0 - sum(D * A * sin(th))        position.y = sum(A * cos(th))
 *
 * Keep the sum of the steepness values at or below 1 so crests do not loop. Nothing here clamps it.
 */

export interface GerstnerWave {
  /** Horizontal travel direction (x, z). Normalized by the functions below. */
  direction: readonly [number, number];
  /** Wavelength in metres. */
  wavelength: number;
  /** Steepness Q in [0, 1]. */
  steepness: number;
}

export interface GerstnerOptions {
  waves: readonly GerstnerWave[];
  /** Gravity in m/s^2. Default 9.81. */
  gravity?: number;
}

export interface GerstnerSampleResult {
  position: [number, number, number];
  normal: [number, number, number];
}

/** The value `set()` accepts for a `GerstnerWaves` uniform. */
export interface GerstnerUniformValue {
  waves: { direction: [number, number]; wavelength: number; steepness: number }[];
  count: number;
  gravity: number;
}

export const MAX_GERSTNER_WAVES = 8;
export const DEFAULT_GRAVITY = 9.81;

/** Four waves, sum of steepness 0.8. */
export const DEFAULT_WAVES: readonly GerstnerWave[] = [
  { direction: [1, 0], wavelength: 14, steepness: 0.3 },
  { direction: [0.7, 0.7], wavelength: 8, steepness: 0.2 },
  { direction: [-0.4, 0.9], wavelength: 5, steepness: 0.2 },
  { direction: [0.9, -0.4], wavelength: 3, steepness: 0.1 },
];

interface PreparedWave {
  readonly dx: number;
  readonly dz: number;
  readonly k: number;
  readonly w: number;
  readonly q: number;
}

/** Validated waves with the per-wave constants (unit direction, k, w) computed once. */
export interface PreparedGerstner {
  readonly waves: readonly PreparedWave[];
}

/**
 * Validates the options and precomputes what does not depend on position or time. Call it once
 * and sample with `sampleGerstnerPrepared` when sampling many points or frames.
 */
export function prepareGerstner(options: GerstnerOptions): PreparedGerstner {
  return { waves: prepareWaves(options) };
}

function prepareWaves(options: GerstnerOptions): PreparedWave[] {
  const { waves } = options;
  const gravity = options.gravity ?? DEFAULT_GRAVITY;
  if (waves.length > MAX_GERSTNER_WAVES) {
    throw new Error(`Gerstner waves: at most ${MAX_GERSTNER_WAVES} waves are supported, got ${waves.length}.`);
  }
  return waves.map((wave, index) => {
    const [x, z] = wave.direction;
    const length = Math.hypot(x, z);
    if (!(length > 0)) throw new Error(`Gerstner waves: wave ${index} has a zero-length direction.`);
    if (!(wave.wavelength > 0)) throw new Error(`Gerstner waves: wave ${index} needs a wavelength above 0.`);
    const k = (2 * Math.PI) / wave.wavelength;
    return { dx: x / length, dz: z / length, k, w: Math.sqrt(gravity * k), q: wave.steepness };
  });
}

/**
 * Surface point and normal for the particle whose rest position is `(x, z)` at `time` seconds.
 *
 * `(x, z)` is a rest position, not a world position: the returned `position` is displaced
 * horizontally, so `sampleGerstner(o, worldX, worldZ, t).position[1]` is not the water height at
 * `(worldX, worldZ)`. To get that height, solve for the rest position that lands on the world
 * point (a few fixed-point iterations: `rest = world - (position.xz - rest)`, starting from
 * `rest = world`) and read `position[1]` there.
 *
 * Validates and prepares the waves on every call; use `prepareGerstner` plus
 * `sampleGerstnerPrepared` in loops.
 */
export function sampleGerstner(
  options: GerstnerOptions,
  x: number,
  z: number,
  time: number,
): GerstnerSampleResult {
  return sampleGerstnerPrepared(prepareGerstner(options), x, z, time);
}

/** Same as `sampleGerstner` (`(x, z)` is a rest position) with the waves prepared once. */
export function sampleGerstnerPrepared(
  prepared: PreparedGerstner,
  x: number,
  z: number,
  time: number,
): GerstnerSampleResult {
  const waves = prepared.waves;
  let px = x;
  let py = 0;
  let pz = z;
  // Partial derivatives of position with respect to x and z, accumulated from the waves.
  // With A = Q / k, d(th)/dx = k * Dx and A * k = Q, so every term below carries Q directly.
  let xx = 1; // d(pos.x)/dx
  let xy = 0; // d(pos.y)/dx
  let xz = 0; // d(pos.z)/dx
  let zx = 0; // d(pos.x)/dz
  let zy = 0; // d(pos.y)/dz
  let zz = 1; // d(pos.z)/dz
  for (const { dx, dz, k, w, q } of waves) {
    const amplitude = q / k;
    const theta = k * (dx * x + dz * z) - w * time;
    const s = Math.sin(theta);
    const c = Math.cos(theta);
    px -= dx * amplitude * s;
    pz -= dz * amplitude * s;
    py += amplitude * c;
    xx -= q * dx * dx * c;
    xy -= q * dx * s;
    xz -= q * dx * dz * c;
    zx -= q * dx * dz * c;
    zy -= q * dz * s;
    zz -= q * dz * dz * c;
  }
  // normal = normalize(cross(dP/dz, dP/dx)): +y on a flat surface.
  const nx = zy * xz - zz * xy;
  const ny = zz * xx - zx * xz;
  const nz = zx * xy - zy * xx;
  const length = Math.hypot(nx, ny, nz);
  return {
    position: [px, py, pz],
    normal: length > 0 ? [nx / length, ny / length, nz / length] : [0, 1, 0],
  };
}

/**
 * Water height at the world point `(x, z)` at `time` seconds, for the waves prepared once.
 *
 * `sampleGerstner` takes a rest position and returns a displaced one, so its `position[1]` is not
 * the height at a world point. This solves for the rest position that lands on `(x, z)`: start at
 * the world point and repeat `rest -= position.xz(rest) - world`, then read the height there.
 * Each iteration shrinks the error by roughly 0.4 for `DEFAULT_WAVES` (steepness sum 0.8), more for
 * a gentler sea and less for a steeper one. The default of 8 keeps the height within 1e-3 (about
 * 2e-4 measured) for the default waves; 4 leaves up to 7e-3. Pass more for a steeper sea.
 */
export function gerstnerHeightAt(
  prepared: PreparedGerstner,
  x: number,
  z: number,
  time: number,
  iterations = 8,
): number {
  let restX = x;
  let restZ = z;
  for (let i = 0; i < iterations; i++) {
    const { position } = sampleGerstnerPrepared(prepared, restX, restZ, time);
    restX -= position[0] - x;
    restZ -= position[2] - z;
  }
  return sampleGerstnerPrepared(prepared, restX, restZ, time).position[1];
}

export function gerstnerUniform(options: GerstnerOptions): GerstnerUniformValue {
  const prepared = prepareWaves(options);
  const waves = options.waves;
  const entries: GerstnerUniformValue['waves'] = [];
  for (let i = 0; i < MAX_GERSTNER_WAVES; i++) {
    const wave = prepared[i];
    // Unused slots are padded with a harmless wave; `count` keeps the shader from reading them.
    entries.push(
      wave
        ? { direction: [wave.dx, wave.dz], wavelength: waves[i]!.wavelength, steepness: wave.q }
        : { direction: [1, 0], wavelength: 1, steepness: 0 },
    );
  }
  return { waves: entries, count: prepared.length, gravity: options.gravity ?? DEFAULT_GRAVITY };
}
