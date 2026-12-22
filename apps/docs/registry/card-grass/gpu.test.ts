import { expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';
import probe from './probe.wgsl';

it('pins the roots, offsets only tips and spans three double-sided planes', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST || process.env.VGPU_VALIDATE === 'require') throw error;
    return ctx.skip(String(error));
  });
  try {
    const out = target(gpu, { size: [18, 1], format: 'rgba32float' });
    const render = effect(gpu, probe);
    frame(gpu, (f) => f.pass(out, render));
    const data = await out.color.readFloats({ mipLevel: 0, region: 'all' });
    let dx = 2 * Math.cos(0.37),
      dz = 2 * Math.sin(0.37);
    for (let plane = 0; plane < 3; plane++) {
      for (const [corner, side] of [-1, 1, -1, -1, 1, 1].entries()) {
        const top = [2, 3, 5].includes(corner);
        const i = 24 * plane + 4 * corner;
        expect(data[i]).toBeCloseTo(1 + side * dx + (top ? 0.75 : 0), 5);
        expect(data[i + 1]).toBe(top ? 7 : 2);
        expect(data[i + 2]).toBeCloseTo(3 + side * dz - (top ? 0.5 : 0), 5);
        expect(data[i + 3]! > 0).toBe(!top);
      }
      [dx, dz] = [(dx - Math.sqrt(3) * dz) / 2, (dz + Math.sqrt(3) * dx) / 2];
    }
  } finally {
    gpu.dispose();
  }
});
