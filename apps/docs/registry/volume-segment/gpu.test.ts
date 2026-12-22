import { compute, init, storage } from 'vgpu/node';
import { expect, it } from 'vitest';
import probe from './probe.wgsl';
import decayProbe from './decay-probe.wgsl';
import { volumeSegmentStartCpu, volumeSegmentStepCpu } from './segment';

it('integrates clear emission and preserves a homogeneous layer under subdivision', () => {
  const start = volumeSegmentStartCpu();
  const light = [1, 2, 3] as const;
  expect(volumeSegmentStepCpu(start, light, 0, 2)).toEqual([2, 4, 6, 1]);
  const half = volumeSegmentStepCpu(start, light, 1, 0.5);
  const whole = volumeSegmentStepCpu(start, light, 1, 1);
  volumeSegmentStepCpu(half, light, 1, 0.5).forEach((v, i) => expect(v).toBeCloseTo(whole[i]!, 12));
});

function reference(i: number) {
  const sigma = [-1, 0, 1e-8, 0.001, 0.01, 0.5, 2, 100][i % 8]!;
  const d = (Math.floor(i / 8) - 1) / 16;
  const layer = volumeSegmentStepCpu(volumeSegmentStartCpu(), [1, 0, 0.5], sigma, d);
  return volumeSegmentStepCpu(layer, [0, 2, 0.25], 0.6, 0.7);
}

it('matches the independent reference on the GPU', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const count = 1024;
    const results = storage(gpu, count * 16, 'read-write');
    const kernel = compute(gpu, probe, { set: { results } });
    kernel.dispatch(count / 64);
    const data = new Float32Array(await results.read());
    let error = 0;
    for (let i = 0; i < count; i++) {
      reference(i).forEach((value, j) => {
        error = Math.max(error, Math.abs(data[4 * i + j]! - value));
      });
    }
    expect(error).toBeLessThan(0.00005);
  } finally {
    gpu.dispose();
  }
});

it('integrates a decaying glow across scales, step counts and optical depths', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const count = 16 * 4 * 3 * 4;
    const results = storage(gpu, count * 16, 'read-write');
    const kernel = compute(gpu, decayProbe, { set: { results } });
    kernel.dispatch(count / 64);
    const data = new Float32Array(await results.read());
    for (let i = 0; i < count; i++) {
      const radius = (i % 16) / 5;
      const sigma = [0, 0.0001, 0.19, 12][Math.floor(i / 16) % 4]!;
      // Exact integral of 2^(-r²-h) along h from zero to four, independent of units.
      const mass = 2 ** (-(radius ** 2)) * (15 / 16) / Math.LN2;
      const light = sigma === 0 ? mass : -Math.expm1(-sigma * mass) / sigma;
      const expected = [light, light / 2, light / 4, Math.exp(-sigma * mass)];
      // Midpoint quadrature error at 36 steps plus float accumulation at 256.
      expected.forEach((value, j) => {
        expect(Math.abs(data[4 * i + j]! - value), `ray ${i}, channel ${j}`).toBeLessThan(0.0004);
      });
    }
  } finally {
    gpu.dispose();
  }
});
