/**
 * CPU reference of `froxel-volumetric-fog`, written from its contract (the PR description), not from
 * the WGSL. Doubles, metres, y up. The sun's light and the sky's are given as numbers (the tests take
 * them from sky-view-lut's CPU reference, `skySunLight` and `skyAmbient`); the shadow map is a function.
 * Test support only.
 */
import type { FroxelVolumetricFogGridValue, FroxelVolumetricFogMediumValue, Vec3 } from './froxel-volumetric-fog';

export interface FogResult {
  inscatter: Vec3;
  transmittance: number;
}

export interface FogLight {
  sunDirection: Vec3;
  sunLight: Vec3;
  skyAmbient: Vec3;
  /** 1 where the sun reaches the world point, 0 in shadow (filtered values between). */
  shadow: (p: Vec3) => number;
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function density(medium: FroxelVolumetricFogMediumValue, y: number): number {
  return medium.density * Math.exp(-Math.max(y - medium.baseHeight, 0) / medium.falloff);
}

/** Henyey-Greenstein, per steradian; cosTheta = 1 straight on. */
export function phase(g: number, cosTheta: number): number {
  return (1 - g * g) / (4 * Math.PI * Math.max(1 + g * g - 2 * g * cosTheta, 1e-6) ** 1.5);
}

/** The camera ray through screen point uv (0..1, v down). */
export function rayOf(grid: FroxelVolumetricFogGridValue, uv: [number, number]): Vec3 {
  const x = (uv[0] * 2 - 1) * grid.tanHalfFov * grid.aspect;
  const y = (1 - uv[1] * 2) * grid.tanHalfFov;
  const d: Vec3 = [0, 1, 2].map((k) => grid.forward[k]! + grid.right[k]! * x + grid.up[k]! * y) as Vec3;
  const l = Math.hypot(...d);
  return [d[0] / l, d[1] / l, d[2] / l];
}

export function sliceDistance(maxDistance: number, k: number, depth: number): number {
  const w = (k + 0.5) / depth;
  return maxDistance * w * w;
}

/** Source per metre at p: scattering (sun shadow phase + ambient / 2), the contract's split of the light. */
export function source(medium: FroxelVolumetricFogMediumValue, light: FogLight, direction: Vec3, p: Vec3): { source: Vec3; extinction: number } {
  const extinction = density(medium, p[1]);
  const lit = light.shadow(p);
  const ph = phase(medium.anisotropy, dot(direction, light.sunDirection));
  return {
    extinction,
    source: [0, 1, 2].map((k) => medium.albedo[k]! * extinction * (medium.sun * light.sunLight[k]! * lit * ph + medium.ambient * 0.5 * light.skyAmbient[k]!)) as Vec3,
  };
}

/** What the integrated volume holds along one ray: inject at each segment's midpoint, then integrate. */
export function fogColumn(grid: FroxelVolumetricFogGridValue, medium: FroxelVolumetricFogMediumValue, light: FogLight, direction: Vec3): FogResult[] {
  const depth = grid.size[2];
  const out: FogResult[] = [];
  const L: Vec3 = [0, 0, 0];
  let T = 1;
  let previous = 0;
  for (let k = 0; k < depth; k++) {
    const end = sliceDistance(grid.maxDistance, k, depth);
    const mid = 0.5 * (previous + end);
    const p: Vec3 = [0, 1, 2].map((c) => grid.position[c]! + direction[c]! * mid) as Vec3;
    const { source: S, extinction } = source(medium, light, direction, p);
    const sigma = Math.max(extinction, 1e-7);
    const stepT = Math.exp(-sigma * (end - previous));
    for (let c = 0; c < 3; c++) L[c] = L[c]! + (T * (S[c]! - S[c]! * stepT)) / sigma;
    T *= stepT;
    previous = end;
    out.push({ inscatter: [...L], transmittance: T });
  }
  return out;
}

/** The fog along a ray to `distance` metres in `steps` equal midpoint steps: the converged answer. */
export function fogIntegral(grid: FroxelVolumetricFogGridValue, medium: FroxelVolumetricFogMediumValue, light: FogLight, direction: Vec3, distance: number, steps: number): FogResult {
  const L: Vec3 = [0, 0, 0];
  let T = 1;
  if (!(distance > 0)) return { inscatter: L, transmittance: 1 };
  const dt = distance / steps;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) * dt;
    const p: Vec3 = [0, 1, 2].map((c) => grid.position[c]! + direction[c]! * t) as Vec3;
    const { source: S, extinction } = source(medium, light, direction, p);
    const sigma = Math.max(extinction, 1e-7);
    const stepT = Math.exp(-sigma * dt);
    for (let c = 0; c < 3; c++) L[c] = L[c]! + (T * (S[c]! - S[c]! * stepT)) / sigma;
    T *= stepT;
  }
  return { inscatter: L, transmittance: T };
}

/** What `froxelVolumetricFogSample` returns at `distance` from a column (fade under slice 0). */
export function sampleColumn(column: readonly FogResult[], maxDistance: number, distance: number): FogResult {
  if (!(distance > 0)) return { inscatter: [0, 0, 0], transmittance: 1 };
  const depth = column.length;
  const w = Math.sqrt(distance / maxDistance);
  const first = 0.5 / depth;
  const z = Math.max(w, first) * depth - 0.5;
  const k0 = Math.min(Math.max(Math.floor(z), 0), depth - 1);
  const k1 = Math.min(k0 + 1, depth - 1);
  const f = Math.min(Math.max(z - k0, 0), 1);
  const fade = Math.min(1, (w * w) / (first * first));
  const a = column[k0]!;
  const b = column[k1]!;
  return {
    inscatter: [0, 1, 2].map((c) => (a.inscatter[c]! + (b.inscatter[c]! - a.inscatter[c]!) * f) * fade) as Vec3,
    transmittance: 1 - (1 - (a.transmittance + (b.transmittance - a.transmittance) * f)) * fade,
  };
}

/**
 * The shadow test of the contract against a depth map given as a function of texel (x, y): 2 x 2
 * nearest texels compared with the point's depth minus bias, blended bilinearly; outside the map, lit.
 */
export function shadowAt(viewProjection: readonly number[], bias: number, width: number, height: number, depthAt: (x: number, y: number) => number, p: Vec3): number {
  const m = viewProjection;
  const clip = [0, 1, 2, 3].map((r) => m[r]! * p[0] + m[4 + r]! * p[1] + m[8 + r]! * p[2] + m[12 + r]!);
  const ndc = [clip[0]! / clip[3]!, clip[1]! / clip[3]!, clip[2]! / clip[3]!];
  if (Math.abs(ndc[0]!) > 1 || Math.abs(ndc[1]!) > 1 || ndc[2]! < 0 || ndc[2]! > 1) return 1;
  const tx = (0.5 + 0.5 * ndc[0]!) * width - 0.5;
  const ty = (0.5 - 0.5 * ndc[1]!) * height - 0.5;
  const bx = Math.floor(tx);
  const by = Math.floor(ty);
  const fx = tx - bx;
  const fy = ty - by;
  const d = ndc[2]! - bias;
  const lit = (x: number, y: number) => (d <= depthAt(Math.min(Math.max(x, 0), width - 1), Math.min(Math.max(y, 0), height - 1)) ? 1 : 0);
  const top = lit(bx, by) * (1 - fx) + lit(bx + 1, by) * fx;
  const bottom = lit(bx, by + 1) * (1 - fx) + lit(bx + 1, by + 1) * fx;
  return top * (1 - fy) + bottom * fy;
}
