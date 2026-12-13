/**
 * The CPU twins of `multiscatter-energy-compensation.wgsl` (Kulla, Conty, "Revisiting Physically Based
 * Shading at Imageworks", SIGGRAPH 2017 course), and the table of E_avg the shader needs per roughness.
 * Doubles. Written from the contract: the albedo E(mu) comes from split-sum-ibl's frozen `splitSumDfgCpu`
 * (A + B), E_avg from the midpoint rule over mu.
 *
 *   f_ms = (1 - E(mu_o)) (1 - E(mu_i)) / (pi (1 - E_avg))
 *   F_avg = f0 + (1 - f0) / 21,  F_ms = F_avg^2 E_avg / (1 - F_avg (1 - E_avg))
 *   compensation (image-based light) = F_ms (1 - E(mu_o))
 */
import { splitSumDfgCpu, type Vec2, type Vec3 } from '../split-sum-ibl/split-sum-ibl';

export type { Vec2, Vec3 };

function fail(fn: string, message: string): never {
  throw new RangeError(`${fn}: ${message}`);
}

function unitInterval(fn: string, name: string, value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) fail(fn, `${name} must be a number from 0 to 1, got ${String(value)}.`);
  return value;
}

function colour(fn: string, name: string, value: unknown): Vec3 {
  if (!Array.isArray(value) || value.length !== 3 || !value.every((x) => typeof x === 'number' && Number.isFinite(x))) {
    fail(fn, `${name} must be three finite numbers, got ${JSON.stringify(value)}.`);
  }
  return value as Vec3;
}

/** E(mu) = A + B. */
export function multiscatterSingleAlbedoCpu(dfg: Vec2): number {
  return dfg[0] + dfg[1];
}

/** f0 + (1 - f0) / 21, the cosine-weighted average of Schlick's Fresnel. */
export function multiscatterFresnelAverageCpu(f0: Vec3): Vec3 {
  const f = colour('multiscatterFresnelAverageCpu', 'f0', f0);
  return f.map((x) => x + (1 - x) / 21) as Vec3;
}

/** f_ms = (1 - eOut)(1 - eIn) / (pi (1 - eAvg)); 0 when eAvg is 1. */
export function multiscatterLobeCpu(eOut: number, eIn: number, eAvg: number): number {
  const fn = 'multiscatterLobeCpu';
  const o = unitInterval(fn, 'eOut', eOut);
  const i = unitInterval(fn, 'eIn', eIn);
  const a = unitInterval(fn, 'eAvg', eAvg);
  return 1 - a > 1e-6 ? ((1 - o) * (1 - i)) / (Math.PI * (1 - a)) : 0;
}

/** F_avg^2 E_avg / (1 - F_avg (1 - E_avg)). */
export function multiscatterFresnelCpu(fAvg: Vec3, eAvg: number): Vec3 {
  const f = colour('multiscatterFresnelCpu', 'fAvg', fAvg);
  const a = unitInterval('multiscatterFresnelCpu', 'eAvg', eAvg);
  return f.map((x) => (x * x * a) / (1 - x * (1 - a))) as Vec3;
}

/** F_ms (1 - E(mu_o)): add to f0 A + B and multiply by the prefiltered radiance. */
export function multiscatterCompensationCpu(dfg: Vec2, eAvg: number, f0: Vec3): Vec3 {
  const lost = 1 - multiscatterSingleAlbedoCpu(dfg);
  return multiscatterFresnelCpu(multiscatterFresnelAverageCpu(f0), eAvg).map((x) => x * lost) as Vec3;
}

/** E_avg = 2 integral E(mu) mu dmu by the midpoint rule with `steps` points, E from splitSumDfgCpu. */
export function multiscatterAverageAlbedoCpu(roughness: number, steps = 32, sampleCount = 1024): number {
  const r = unitInterval('multiscatterAverageAlbedoCpu', 'roughness', roughness);
  if (!Number.isInteger(steps) || steps < 1 || steps > 4096) fail('multiscatterAverageAlbedoCpu', `steps must be an integer from 1 to 4096, got ${String(steps)}.`);
  let sum = 0;
  for (let k = 0; k < steps; k++) {
    const mu = (k + 0.5) / steps;
    sum += multiscatterSingleAlbedoCpu(splitSumDfgCpu(mu, r, sampleCount)) * mu;
  }
  return (2 * sum) / steps;
}

/**
 * E_avg at `size` roughnesses (i + 0.5) / size, for a uniform array or a 1D texture the shader samples
 * with a linear filter. Computed once on the CPU: size x steps x sampleCount samples.
 */
export function multiscatterAverageAlbedoTable(size = 32, steps = 32, sampleCount = 512): Float32Array {
  if (!Number.isInteger(size) || size < 1 || size > 1024) fail('multiscatterAverageAlbedoTable', `size must be an integer from 1 to 1024, got ${String(size)}.`);
  return Float32Array.from({ length: size }, (_, i) => multiscatterAverageAlbedoCpu((i + 0.5) / size, steps, sampleCount));
}

/** Entries of the table the WGSL helper reads (MULTISCATTER_TABLE_SIZE). */
export const MULTISCATTER_TABLE_SIZE = 32;

/** The value of a uniform `MultiscatterAverageAlbedo`: the 32 entries, four per vec4. */
export interface MultiscatterAverageAlbedoValue {
  values: [number, number, number, number][];
}

/** The uniform value from a table of 32 entries (multiscatterAverageAlbedoTable(32) by default). */
export function multiscatterAverageAlbedoUniform(table: ArrayLike<number> = multiscatterAverageAlbedoTable(MULTISCATTER_TABLE_SIZE)): MultiscatterAverageAlbedoValue {
  if (!table || table.length !== MULTISCATTER_TABLE_SIZE || !Array.from(table).every((x) => Number.isFinite(x))) {
    fail('multiscatterAverageAlbedoUniform', `table must hold ${MULTISCATTER_TABLE_SIZE} finite numbers, got ${table?.length}.`);
  }
  return { values: Array.from({ length: 8 }, (_, i) => [table[i * 4]!, table[i * 4 + 1]!, table[i * 4 + 2]!, table[i * 4 + 3]!] as [number, number, number, number]) };
}

/** E_avg at a roughness from a 32-entry table: linear between the entries at (i + 0.5) / 32. */
export function multiscatterAverageAlbedoAtCpu(table: ArrayLike<number>, roughness: number): number {
  const x = Math.min(Math.max(Math.min(Math.max(roughness, 0), 1) * 32 - 0.5, 0), 31);
  const i = Math.floor(x);
  const j = Math.min(i + 1, 31);
  return table[i]! + (table[j]! - table[i]!) * (x - i);
}

