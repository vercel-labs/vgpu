/**
 * CPU reference of `aerial-perspective-volume`, written from its contract (issue 518, section 3, with
 * the review applied: midpoint steps, `distance <= 0` answered before the direction is read), not from
 * the WGSL. Doubles, kilometres inside, planet centre at the origin, y up. It reads the tables of
 * sky-view-lut's own CPU reference (`referenceSky`), which are rounded to half floats like the GPU's.
 * Test support only.
 */
import {
  mediumAt,
  miePhase,
  rayleighPhase,
  sampleTable,
  lookupTransmittance,
  type ReferenceSky,
  type Vec3,
} from '../sky-view-lut/reference';
import type { AerialPerspectiveVolumeValue } from './aerial-perspective-volume';

export interface AirResult {
  inscatter: Vec3;
  transmittance: Vec3;
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (a: Vec3) => Math.sqrt(dot(a, a));
const saturate = (x: number) => Math.min(1, Math.max(0, x));
const sub = (x: number, n: number) => ((x + 0.5 / n) * n) / (n + 1);

/** Nearest non-negative distance along unit `dir` from `origin` to the sphere of `radius`; -1 on a miss. */
export function raySphere(origin: Vec3, dir: Vec3, radius: number): number {
  const b = dot(origin, dir);
  const c = dot(origin, origin) - radius * radius;
  const discriminant = b * b - c;
  if (discriminant < 0) return -1;
  const root = Math.sqrt(discriminant);
  if (-b - root >= 0) return -b - root;
  return -b + root >= 0 ? -b + root : -1;
}

/** Psi(r, muS) from the multi-scatter table with the published mapping (contract section 3). */
function multiScatterAt(sky: ReferenceSky, r: number, muS: number): Vec3 {
  const m = sky.medium;
  const u = sub(saturate(0.5 + 0.5 * muS), 32);
  const v = sub(saturate((r - m.groundRadius) / (m.atmosphereRadius - m.groundRadius)), 32);
  const texel = sampleTable(sky.multiScatter, u, v);
  return [texel[0], texel[1], texel[2]];
}

/** Where the air ends along `direction` from the observer, km: the nearer of the ground and the top. */
export function airEnd(sky: ReferenceSky, direction: Vec3): number {
  const origin: Vec3 = [0, sky.observerHeight, 0];
  const bottom = raySphere(origin, direction, sky.medium.groundRadius);
  const top = raySphere(origin, direction, sky.medium.atmosphereRadius);
  if (bottom < 0) return top;
  return top > 0 ? Math.min(top, bottom) : bottom;
}

/** One midpoint step over [t0, t1] km: adds to `state` in place. */
function step(sky: ReferenceSky, direction: Vec3, t0: number, t1: number, state: AirResult): void {
  const dt = t1 - t0;
  if (!(dt > 0)) return;
  const m = sky.medium;
  const t = 0.5 * (t0 + t1);
  const x: Vec3 = [direction[0] * t, sky.observerHeight + direction[1] * t, direction[2] * t];
  const r = length(x);
  const up: Vec3 = [x[0] / r, x[1] / r, x[2] / r];
  const medium = mediumAt(m, Math.max(0, r - m.groundRadius));
  const s = sky.sunDirection;
  const muS = dot(s, up);
  const c = dot(direction, s);
  const sunT = lookupTransmittance(m, sky.transmittance, r, muS);
  const lifted: Vec3 = [x[0] + 0.01 * up[0], x[1] + 0.01 * up[1], x[2] + 0.01 * up[2]];
  const shadow = raySphere(lifted, s, m.groundRadius) >= 0 ? 0 : 1;
  const psi = multiScatterAt(sky, r, muS);
  const pM = miePhase(m.mieG, c);
  const pR = rayleighPhase(c);
  for (let k = 0; k < 3; k++) {
    const source = sky.sunIlluminance[k]! * (shadow * sunT[k]! * (medium.mie[k]! * pM + medium.rayleigh[k]! * pR) + psi[k]! * medium.scattering[k]!);
    const extinction = Math.max(medium.extinction[k]!, 1e-7);
    const stepT = Math.exp(-extinction * dt);
    state.inscatter[k] = state.inscatter[k]! + (state.transmittance[k]! * (source - source * stepT)) / extinction;
    state.transmittance[k] = state.transmittance[k]! * stepT;
  }
}

/**
 * The air along `direction` for `distance` metres in `steps` equal midpoint steps, cut where the air
 * ends: the converged answer the volume approximates.
 */
export function airIntegral(sky: ReferenceSky, direction: Vec3, distance: number, steps: number): AirResult {
  const state: AirResult = { inscatter: [0, 0, 0], transmittance: [1, 1, 1] };
  if (!(distance > 0)) return state;
  const end = Math.min(distance * 0.001, airEnd(sky, direction));
  if (!(end > 0)) return state;
  for (let i = 0; i < steps; i++) step(sky, direction, (i * end) / steps, ((i + 1) * end) / steps, state);
  return state;
}

/** The distance in metres of slice k of D: maxDistance ((k + 0.5) / D)^2. */
export function sliceDistance(maxDistance: number, k: number, depth: number): number {
  const w = (k + 0.5) / depth;
  return maxDistance * w * w;
}

/** What the volume holds along one ray: the march through the D slices, one midpoint step each. */
export function airColumn(sky: ReferenceSky, direction: Vec3, maxDistance: number, depth: number): AirResult[] {
  const end = airEnd(sky, direction);
  const state: AirResult = { inscatter: [0, 0, 0], transmittance: [1, 1, 1] };
  const out: AirResult[] = [];
  let previous = 0;
  for (let k = 0; k < depth; k++) {
    const slice = sliceDistance(maxDistance, k, depth) * 0.001;
    const t1 = Math.min(slice, end);
    step(sky, direction, Math.min(previous, t1), t1, state);
    previous = slice;
    out.push({ inscatter: [...state.inscatter], transmittance: [...state.transmittance] });
  }
  return out;
}

/** The camera ray through screen point `uv` (0..1, v down) of a volume uniform. */
export function rayOf(volume: AerialPerspectiveVolumeValue, uv: [number, number]): Vec3 {
  const x = (uv[0] * 2 - 1) * volume.tanHalfFov * volume.aspect;
  const y = (1 - uv[1] * 2) * volume.tanHalfFov;
  const d: Vec3 = [
    volume.forward[0] + volume.right[0] * x + volume.up[0] * y,
    volume.forward[1] + volume.right[1] * x + volume.up[1] * y,
    volume.forward[2] + volume.right[2] * x + volume.up[2] * y,
  ];
  const l = length(d);
  return [d[0] / l, d[1] / l, d[2] / l];
}

/** What `aerialPerspectiveVolumeSample` returns at `distance` metres, from a column (contract: fade under slice 0). */
export function sampleColumn(column: readonly AirResult[], maxDistance: number, distance: number): AirResult {
  if (!(distance > 0)) return { inscatter: [0, 0, 0], transmittance: [1, 1, 1] };
  const depth = column.length;
  const w = Math.sqrt(distance / maxDistance);
  const first = 0.5 / depth;
  const z = Math.max(w, first) * depth - 0.5;
  const k0 = Math.min(Math.max(Math.floor(z), 0), depth - 1);
  const k1 = Math.min(k0 + 1, depth - 1);
  const f = Math.min(Math.max(z - k0, 0), 1);
  const fade = Math.min(1, (w * w) / (first * first));
  const lerp = (a: Vec3, b: Vec3): Vec3 => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  const l = lerp(column[k0]!.inscatter, column[k1]!.inscatter);
  const t = lerp(column[k0]!.transmittance, column[k1]!.transmittance);
  return { inscatter: [l[0] * fade, l[1] * fade, l[2] * fade], transmittance: [1 - (1 - t[0]) * fade, 1 - (1 - t[1]) * fade, 1 - (1 - t[2]) * fade] };
}
