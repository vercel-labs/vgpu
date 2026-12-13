import { expect, it } from 'vitest';
import { init, target, effect } from 'vgpu/node';
import { sdfSoftShadow, sdfAmbientOcclusion } from './sdf-soft-shadows';
import type { SdfPoint } from '../sdf-operators/sdf-operators';
import probe from './probe.wgsl';
it('matches the double profile, short march and local occlusion', async (context) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    context.skip(String(error));
  });
  if (!gpu) return;
  try {
    const out = target(gpu, { size: [256, 1], format: 'rgba32float' });
    const pass = effect(gpu, probe);
    pass.draw({ target: out });
    const values = await out.color.readFloats({ mipLevel: 0, region: 'all' });
    pass.dispose();
    let worst = 0;
    for (let i = 0; i < 256; i++) {
      const p: SdfPoint = [0.5 + i / 256, 0, 0],
        n: SdfPoint = [0, 1, 0];
      const field = ([x, y, z]: SdfPoint) => Math.hypot(x, y - 2, z) - 1;
      const march = (width: number, minStep: number, maxSteps: number) =>
        sdfSoftShadow(p, n, { near: 0.002, far: 8, width, minStep, maxSteps }, field);
      const cpu = [march(0.04, 0.004, 256), march(0.15, 0.02, 32), sdfAmbientOcclusion(p, n, 2, field)];
      cpu.forEach((v, j) => {
        worst = Math.max(worst, Math.abs(values[4 * i + j]! - v));
      });
    }
    console.log('maximum visibility error', worst);
    expect(worst).toBeLessThan(0.0001);
  } finally {
    gpu.dispose();
  }
});
