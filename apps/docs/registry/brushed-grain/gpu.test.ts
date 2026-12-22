import probe from './probe.wgsl';
import { expect, it } from 'vitest';
import { effect, init, target } from 'vgpu/node';
import { simplexNoise3Cpu } from '../simplex-noise/simplex-noise';
import { brushedGrainCircularCpu, brushedGrainLinearCpu, brushedGrainFrequencyCpu } from './brushed-grain';

// Differentiate scalar noise, not the analytic gradient used by both implementations.
function reference([x, y, z]: readonly [number, number, number], row: number) {
  const angle = row === 1 ? Math.atan2(4, 3) : 0;
  const r = Math.hypot(x, y);
  const u = row ? y * Math.cos(angle) - x * Math.sin(angle) : r;
  const v = row ? x * Math.cos(angle) + y * Math.sin(angle) : y;
  const height = (du: number, dz: number) => simplexNoise3Cpu([13 * u + du, 9 * z + dz, v], 27);
  const h = 1e-5;
  const slope = (height(h, 0) - height(-h, 0)) / (2 * h);
  const depth = (height(0, h) - height(0, -h)) / (2 * h);
  const fade = Math.min(1, 13 * r);
  const nx = row ? -Math.sin(angle) : (fade * x) / (r || 1);
  const ny = row ? Math.cos(angle) : (fade * y) / (r || 1);
  return [nx * slope, ny * slope, depth, height(0, 0)];
}

function samples(check: (i: number, row: number, p: [number, number, number], expected: number[]) => void) {
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 64; i++) {
      const p: [number, number, number] = [(i - 32) / 32, (i - 32) / 64, (i - 15) / 64];
      check(i, row, p, reference(p, row));
    }
  }
}

it('keeps the same marks and centre fade in metres and millimetres', () => {
  const f = brushedGrainFrequencyCpu(2);
  expect(f).toEqual([96, 96, 3]);
  expect(() => brushedGrainFrequencyCpu(0)).toThrow(RangeError);
  const p = [0.002, 0.003, 0.01] as const;
  const mm = [2, 3, 10] as const;
  const g = brushedGrainFrequencyCpu(2000);
  const dial = brushedGrainCircularCpu(p, f, 27);
  const sheet = brushedGrainLinearCpu(p, [1, 0], f, 27);
  brushedGrainCircularCpu(mm, g, 27).forEach((v, i) => expect(v).toBeCloseTo(dial[i]!, 6));
  brushedGrainLinearCpu(mm, [1, 0], g, 27).forEach((v, i) => expect(v).toBeCloseTo(sheet[i]!, 6));
});

it('matches scalar finite differences for radial, oblique and zero-direction samples', () => {
  const f = [13, 9, 1] as const;
  samples((_, row, p, expected) => {
    const actual = row
      ? brushedGrainLinearCpu(p, row === 1 ? [3, 4] : [0, 0], f, 27)
      : brushedGrainCircularCpu(p, f, 27);
    actual.forEach((x, k) => expect(x).toBeCloseTo(expected[k]!, 6));
  });
  expect(() => brushedGrainCircularCpu([0, 0, 0], [-1, 1, 1], 1)).toThrow(RangeError);
  expect(() => brushedGrainLinearCpu([0, 0, 0], [Infinity, 0], f, 0)).toThrow(RangeError);
});

it('matches the same reference on the GPU including the axis', async (context) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    context.skip(String(error));
  });
  if (!gpu) return;
  try {
    const out = target(gpu, { size: [64, 6], format: 'rgba32float' });
    const pass = effect(gpu, probe);
    pass.draw({ target: out });
    const data = await out.color.readFloats({ mipLevel: 0, region: 'all' });
    samples((i, row, _, expected) => {
      expected.forEach((x, k) => expect(Math.abs(data[4 * (64 * row + i) + k]! - x)).toBeLessThan(0.0002));
    });
    for (let i = 0; i < 64 * 4; i++) {
      expect(data[3 * 64 * 4 + i]).toBeCloseTo(data[4 * 64 * 4 + i]!, 4);
    }
    // The README steel recipe must produce lit pixels and varying roughness.
    const steel = data.slice(5 * 64 * 4);
    expect(steel.every((v) => Number.isFinite(v) && v > 0)).toBe(true);
    const roughness = steel.filter((_, i) => i % 4 === 3);
    expect(Math.max(...roughness) - Math.min(...roughness)).toBeGreaterThan(0.01);
    pass.dispose();
  } finally {
    gpu.dispose();
  }
});
