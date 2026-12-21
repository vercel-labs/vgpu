import coord from './coord.wgsl';
import { expect, it } from 'vitest';
import { init, target, frame, effect } from 'vgpu/node';
import probe from './probe.wgsl';
import { parallelSplitShadowSelectCpu } from './reference';
it('matches the CPU choice and visibility blend for every split count', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    return ctx.skip(String(e));
  });
  try {
    const out = target(gpu, { size: [2048, 4], format: 'rgba32float' });
    const test = effect(gpu, probe);
    frame(gpu, (f) => f.pass(out, test));
    const values = await out.color.readFloats({ mipLevel: 0, region: 'all' });
    let error = 0;
    for (let i = 0; i < 8192; i++) {
      const { index, next, weight } = parallelSplitShadowSelectCpu(
        (i % 2048) / 64,
        1,
        [4, 8, 16, 30].slice(0, 1 + Math.floor(i / 2048))
      );
      for (const [k, v] of [index, next, weight, 0.25 + 0.5 * weight].entries())
        error = Math.max(error, Math.abs(v - values[4 * i + k]!));
    }
    const coords = effect(gpu, coord);
    frame(gpu, (f) => f.pass(out, coords));
    const mapped = await out.color.readFloats({ mipLevel: 0, region: 'all' });
    expect([...mapped.slice(0, 8)]).toEqual([0.75, 0.125, 0.5, 1, 1.25, 0.125, 0.5, 0]);
    console.info({ error });
    expect(error).toBeLessThan(2e-6);
  } finally {
    gpu.dispose();
  }
});
