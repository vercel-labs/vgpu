import { expect, it } from 'vitest';
import { init, frame, target, effect } from 'vgpu/node';
import { stripeMaskFilteredCpu, stripeMaskPointCpu, stripeMaskCoverageCpu, stripeMaskFootprintCpu } from './filtered-stripe-mask';
import shader from './probe.wgsl';

it('preserves coverage across negative seams, moving phases and full periods', async ctx => {
  expect(stripeMaskCoverageCpu(0, .25, .25)).toBe(.5);
  expect(stripeMaskCoverageCpu(.5, .25, 2)).toBe(.25);
  expect(() => stripeMaskCoverageCpu(0, 1.01)).toThrow('duty');
  expect(() => stripeMaskCoverageCpu(0, .5, -1)).toThrow('width');
  const gpu = await init().catch(e => { if (process.env.VGPU_DOCKER_TEST) throw e; return ctx.skip(String(e)); });
  try {
    const out = target(gpu, { size: [128, 10], format: 'rgba32float' });
    const pass = effect(gpu, shader);
    frame(gpu, f => f.pass(out, pass));
    const data = await out.color.readFloats({ mipLevel: 0, region: 'all' });
    const widths = [0, .03125, .125, .8, 1, 1.25, .5, .375, 4.5, 63.25];
    for (const [j, width] of widths.entries()) {
      for (let i = 0; i < 128; i++) {
        const phase = (i - 64) / 32 + j / 16;
        const duty = (i % 9) / 8;
        const span = stripeMaskFootprintCpu(1 / 32, 1 / 16);
        const expected = [stripeMaskPointCpu(phase, duty), stripeMaskCoverageCpu(phase, duty, width),
          span, stripeMaskFilteredCpu(phase, .375, width)];
        if (width >= .5) expect(data[4 * (j * 128 + i) + 3]).toBe(.375);
        expected.forEach((v, c) => expect(data[4 * (j * 128 + i) + c]).toBeCloseTo(v, 5));
      }
    }
  } finally { gpu.dispose(); }
});
