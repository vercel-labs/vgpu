/**
 * Runs `sample-probe.wgsl` for the GPU tests: one state per draw, up to 64 cases per draw, four floats
 * per case back. Test support only.
 */
import { effect, target, type init } from 'vgpu/node';

import type { HosekWilkieSkyStateValue, Vec3 } from './hosek-wilkie-sky';
import probeShader from './sample-probe.wgsl';

export type NodeGpu = Awaited<ReturnType<typeof init>>;

export const BATCH = 64;
export const MODE = { radiance: 0, radianceAngles: 1, distribution: 2, chi: 3, angle: 4, members: 5 } as const;

export interface ProbeCase {
  direction: Vec3;
  theta: number;
  gamma: number;
  cosTheta: number;
}

const outputs = new WeakMap<object, ReturnType<typeof target>>();

/** The state as the shader holds it: every number rounded to f32. */
export function roundedState(state: HosekWilkieSkyStateValue): HosekWilkieSkyStateValue {
  const round = (value: unknown): unknown => (Array.isArray(value) ? value.map((v) => Math.fround(v as number)) : Math.fround(value as number));
  return Object.fromEntries(Object.entries(state).map(([key, value]) => [key, round(value)])) as unknown as HosekWilkieSkyStateValue;
}

export function roundedCase(c: ProbeCase): ProbeCase {
  return {
    direction: c.direction.map(Math.fround) as Vec3,
    theta: Math.fround(c.theta),
    gamma: Math.fround(c.gamma),
    cosTheta: Math.fround(c.cosTheta),
  };
}

export async function runProbe(gpu: NodeGpu, state: HosekWilkieSkyStateValue, cases: readonly ProbeCase[], mode: number): Promise<Float32Array> {
  let output = outputs.get(gpu);
  if (!output) {
    output = target(gpu, { size: [BATCH, 1], format: 'rgba32float' });
    outputs.set(gpu, output);
  }
  const pass = effect(gpu, probeShader, { label: 'hosek-wilkie-sky-probe' });
  if (cases.length === 0) throw new Error('runProbe: no cases');
  const result = new Float32Array(cases.length * 4);
  try {
    for (let start = 0; start < cases.length; start += BATCH) {
      const slice = cases.slice(start, start + BATCH);
      // Pad the last batch with its first case; the padding is not read back.
      const padded = Array.from({ length: BATCH }, (_, i) => slice[i] ?? slice[0]!);
      pass.set({ batch: { cases: padded.map((c) => ({ ...c, _pad0: 0, _pad1: 0 })) }, probe: { mode }, state });
      pass.draw({ target: output });
      const floats = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      result.set(floats.subarray(0, slice.length * 4), start * 4);
    }
  } finally {
    pass.dispose();
  }
  return result;
}

/** A deterministic pseudo-random sequence in 0..1 (mulberry32). */
export function createRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A unit vector from a uniform point on the sphere (or the upper half when `upper`). */
export function randomDirection(random: () => number, upper = false): Vec3 {
  const y = upper ? random() : 2 * random() - 1;
  const phi = 2 * Math.PI * random();
  const r = Math.sqrt(Math.max(1 - y * y, 0));
  return [r * Math.cos(phi), y, r * Math.sin(phi)];
}
