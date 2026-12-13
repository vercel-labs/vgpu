import { expect, it } from 'vitest';
import { effect, init, target } from 'vgpu/node';
import probe from './probe.wgsl';
import { sphereTrace, sphereTraceNormal } from './sphere-tracing';
import { sdfSphere, type SdfPoint } from '../sdf-operators/sdf-operators';
it('recovers rejected steps, refines and terminates at the projected footprint', async (context) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    context.skip(String(error));
  });
  if (!gpu) return;
  try {
    const out = target(gpu, { size: [80, 3], format: 'rgba32float' });
    const pass = effect(gpu, probe);
    pass.draw({ target: out });
    const data = await out.color.readFloats({ mipLevel: 0, region: 'all' });
    pass.dispose();
    let worst = 0;
    const field = (p: SdfPoint) => sdfSphere(p, 1);
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 80; i++) {
        const x = i / 64,
          k = 4 * (j * 80 + i);
        const h = sphereTrace(
          [x, 0, 3],
          [0, 0, -1],
          {
            near: j ? 2.5 : 0,
            far: 6,
            epsilon: 0.0001,
            cone: j === 2 ? 0.01 : 0,
            relaxation: 1.25,
            maxSteps: 128,
          },
          field
        );
        expect(data[k + 2]).toBe(Number(h.hit));
        expect(Math.abs(data[k + 1]! - h.steps)).toBeLessThanOrEqual(1);
        worst = Math.max(worst, Math.abs(data[k]! - h.t));
        expect(data[k + 3]).toBeCloseTo(sphereTraceNormal([x, 0, 3 - h.t], 0.01, field)[0], 4);
      }
    console.log('worst range error', worst);
    expect(worst).toBeLessThan(2e-5);
  } finally {
    gpu.dispose();
  }
});
