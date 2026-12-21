import { expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';
import { warmCoolToneCpu, warmCoolToneParams } from './warm-cool-tone-shading';
import shader from './probe.wgsl';

it('keeps the Figure 8 red surface distinct on both sides of grazing', () => {
  const red = [1, 0, 0] as const;
  expect(warmCoolToneCpu(-1, red)).toEqual([0.25, 0, 0.55]);
  expect(warmCoolToneCpu(0, red)).toEqual([0.525, 0.15, 0.275]);
  expect(warmCoolToneCpu(1, red)).toEqual([0.8, 0.3, 0]);
});

it('matches the two opposing lights of §4.4 across the full signed cosine', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const pass = effect(gpu, shader);
    const bases = [[1, 0, 0], [0, 0, 0], [1, 1, 1], [0.25, 0.75, 0.5]] as const;
    const out = target(gpu, { size: [65, bases.length], format: 'rgba32float' });
    for (const params of [warmCoolToneParams(), warmCoolToneParams({ b: 0.8, y: 0.1, alpha: 0.9, beta: 0.2 })]) {
      pass.set({ params });
      frame(gpu, f => f.pass(out, pass));
      const pixels = await out.color.readFloats({ mipLevel: 0, region: 'all' });
      const { b, y, alpha, beta } = params;
      for (const [row, base] of bases.entries()) {
        for (let x = 0; x <= 64; x++) {
          const n = x / 32 - 1;
          const cpu = warmCoolToneCpu(n, base, params);
          base.forEach((value, channel) => {
            const ambient = ((channel === 2 ? b : y) + (alpha + beta) * value) / 2;
            const light = ((channel === 2 ? -b : y) + (beta - alpha) * value) / 2;
            const expected = ambient + Math.max(n, 0) * light - Math.max(-n, 0) * light;
            expect(cpu[channel]).toBeCloseTo(expected, 12);
            expect(pixels[4 * (row * 65 + x) + channel]).toBeCloseTo(expected, 6);
          });
        }
      }
    }
  } finally {
    gpu.dispose();
  }
});
