import { it, expect } from 'vitest';
import { init, target, frame, effect } from 'vgpu/node';
import {
  steppedGradientCpu as quantize,
  steppedGradientFilteredCpu as filtered,
  steppedGradientBoxFilteredCpu as filteredBox,
  steppedGradientRampCpu as ramp,
  steppedGradientBoxCpu as box,
} from './stepped-gradient';
import probe from './probe.wgsl';
it('rounds midpoint ties upward and preserves HDR and hard edges', () => {
  expect(quantize(0.375, 5)).toBe(0.5);
  expect(quantize(1)).toBe(1);
  expect(box([3, 1], [2, 2], 4, 5)).toBe(0.75);
  expect(box([-2, 2], [2, 2], 0)).toBe(1);
  expect(ramp([1, 2, 3], [3, 4, 5], 0.5, 3)).toEqual([2, 3, 4]);
  expect(() => quantize(0.1, 1)).toThrow('levels');
  expect(() => quantize(NaN)).toThrow('value');
  expect(() => box([0, 1], [-1, 1])).toThrow('halfSize');
  expect(() => box([0, 1], [0, 1], -1)).toThrow('falloff');
});
it('matches every level count across unclamped ramps and both axes of a rectangular light', async (ctx) => {
  const g = await init().catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    return ctx.skip(String(e));
  });
  try {
    const out = target(g, { size: [161, 510], format: 'rgba32float' });
    const render = effect(g, probe);
    frame(g, (f) => f.pass(out, render));
    const data = await out.color.readFloats({ mipLevel: 0, region: 'all' });
    let error = 0;
    for (let y = 0; y < 255; y++)
      for (let x = 0; x < 161; x++) {
        const t = (x - 16) / 128,
          n = y + 2;
        const colors = ramp([-0.5, 0.25, 3], [2, 1, 0.5], t, n);
        const wanted = [...colors, box([x - 80, y - 127], [20, 60], y % 3 ? 32 : 0, n)];
        const span = [0, 1 / 128, 0.0625, 2][x % 4]!;
        const extra = [
          filtered(t, span, n),
          filteredBox([x - 80, y - 127], [20, 60], y % 3 ? 32 : 0, 2.5, n),
          filtered(0.5, 1 / 1024, 2),
          filtered(t, 3, n),
        ];
        extra.forEach((v, k) => (error = Math.max(error, Math.abs(v - data[4 * (161 * (y + 255) + x) + k]!))));
        wanted.forEach((v, k) => (error = Math.max(error, Math.abs(v - data[4 * (161 * y + x) + k]!))));
      }
    console.info({ error });
    expect(error).toBeLessThan(1e-6);
  } finally {
    g.dispose();
  }
});

it('integrates across steps including the clamped tails and a moving square edge', () => {
  expect(filtered(0.375, 0.125, 5)).toBe(0.375);
  expect(filtered(0.25, 2, 2)).toBe(0.375);
  expect(filtered(0.375, 0, 5)).toBe(0.5);
  expect(filteredBox([2.25, 0], [2, 1], 0, 1)).toBe(0.25);
  expect(() => filtered(0.5, -1)).toThrow('width');
});
