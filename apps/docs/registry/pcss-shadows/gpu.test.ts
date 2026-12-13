import { expect, it } from 'vitest';
import { effect, frame, init, sampler, target } from 'vgpu/node';
import fixture from './fixture.wgsl';
import shader from './probe.wgsl';
import { pcssUniform, pcfShadowCpu, pcssShadowCpu } from './pcss';

it('matches mixed blockers, contact, biases and borders on the device', async (ctx) => {
  const gpu = await init().catch((err: Error) => {
    if (process.env.VGPU_DOCKER_TEST) throw err;
    return ctx.skip(err.message);
  });
  try {
    const map = target(gpu, { size: [32, 32], format: 'rgba16float' });
    const output = target(gpu, { size: [34, 34], format: 'rgba16float' });
    const make = effect(gpu, fixture);
    const probe = effect(gpu, shader);
    const nearest = sampler(gpu, { minFilter: 'nearest', magFilter: 'nearest' });
    const read = (u: number, v: number) => (u < 14 / 32 ? 2 : v < 11 / 32 ? 4 : 9);
    for (const bias of [0, 1, 2, 4]) {
      const settings = pcssUniform({ near: 2, width: 8, lightRadius: 0.5, bias });
      probe.set({ depths: map, nearest, settings });
      frame(gpu, (f) => {
        f.pass(map, make);
        f.pass(output, probe);
      });
      const pixels = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      for (let i = 0; i < 34 * 34; i++) {
        const uv = [((i % 34) - 0.5) / 32, (Math.floor(i / 34) - 0.5) / 32] as const;
        expect(Array.from(pixels.slice(i * 4, i * 4 + 4)), `${uv} bias=${bias}`).toEqual([
          pcssShadowCpu(read, uv, 6, settings),
          pcfShadowCpu(read, uv, 4, 0.125),
          0.0625,
          pcssShadowCpu(read, uv, 6, settings, [0, 1]),
        ]);
      }
    }
    probe.set({ settings: pcssUniform() });
    frame(gpu, (f) => f.pass(output, probe));
    const far = await output.color.readFloats({ mipLevel: 0, region: 'all' });
    expect(Array.from(far.slice(0, 4))).toEqual([1, 0, 0.50390625, 0.5]);
  } finally {
    gpu.dispose();
  }
});
