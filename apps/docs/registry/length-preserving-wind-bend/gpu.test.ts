import { expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';
import probe from './probe.wgsl';

// Distance to the closest integer, then cubic interpolation between extrema.
const triangle = (t: number) => 2 * Math.abs(t - Math.round(t));
const ease = (x: number) => x ** 3 + 3 * (1 - x) * x ** 2;
const oscillation = (t: number) => ease(triangle(t)) - 0.5;

it('keeps the root radius and separates edge and leaf motion across wave wraps', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST || process.env.VGPU_VALIDATE === 'require') throw error;
    return ctx.skip(String(error));
  });
  try {
    const width = 33;
    const out = target(gpu, { size: [width, 2], format: 'rgba32float' });
    const render = effect(gpu, probe);
    frame(gpu, (f) => f.pass(out, render));
    const data = await out.color.readFloats({ mipLevel: 0, region: 'all' });
    for (let i = 0; i < width; i++) {
      const t = (i - 8) / 8;
      const h = Math.max(t, 0) / 2;
      const offset = i === 16 ? 0 : 0.25 * (4 * h ** 2 + 4 * h ** 3 + h ** 4);
      // Wind opposes the horizontal component. Recover the bent direction by angle.
      const angle = Math.atan2(0.5 - offset, t);
      const radius = i === 8 ? 0 : Math.hypot(0.5, t);
      const horizontal = radius * Math.sin(angle);
      const bend = [-0.6 * horizontal, radius * Math.cos(angle), 0.8 * horizontal, triangle(t)];
      const edge = i & 1 ? oscillation(1.975 * t + 0.25) + oscillation(0.793 * t + 0.25) : 0;
      const leaf = i & 2 ? oscillation(0.375 * t - 0.125) + oscillation(0.193 * t - 0.125) : 0;
      const detail = [0.6 * edge, leaf, -0.8 * edge, ease(triangle(t))];
      for (let c = 0; c < 4; c++) {
        expect(data[4 * i + c]).toBeCloseTo(bend[c]!, 5);
        expect(data[4 * (i + width) + c]).toBeCloseTo(detail[c]!, 5);
      }
    }
  } finally {
    gpu.dispose();
  }
});
