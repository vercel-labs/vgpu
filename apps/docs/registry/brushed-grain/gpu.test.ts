import probe from './probe.wgsl';
import { expect, it } from 'vitest';
import { effect, init, target } from 'vgpu/node';
import { simplexNoise3Cpu } from '../simplex-noise/simplex-noise';
import { brushedGrainCircularCpu, brushedGrainLinearCpu } from './brushed-grain';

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
  const nx = row ? -Math.sin(angle) : x / (r || 1);
  const ny = row ? Math.cos(angle) : y / (r || 1);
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
    const out = target(gpu, { size: [64, 3], format: 'rgba32float' });
    const pass = effect(gpu, probe);
    pass.draw({ target: out });
    const data = await out.color.readFloats({ mipLevel: 0, region: 'all' });
    samples((i, row, _, expected) => {
      expected.forEach((x, k) => expect(Math.abs(data[4 * (64 * row + i) + k]! - x)).toBeLessThan(0.0002));
    });
    pass.dispose();
  } finally {
    gpu.dispose();
  }
});
