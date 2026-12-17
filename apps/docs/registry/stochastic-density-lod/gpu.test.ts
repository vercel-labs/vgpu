import { expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';
import { pcgHashCpu } from '../pcg-hash/pcg-hash';
import { stochasticDensityKeepCpu } from './stochastic-density-lod';
import probe from './probe.wgsl';

// In world units the eight-unit range leaves one unit for a cubic fade.
function reference(id: number, distance: number) {
  const end = 5 + (7 * Math.floor(pcgHashCpu(id) / 256)) / 2 ** 24;
  const remaining = Math.max(0, Math.min(1, end - distance));
  return 3 * remaining ** 2 - 2 * remaining ** 3;
}

it('matches world-space fades for low and high ids and steps after a collapsed near plane', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST || process.env.VGPU_VALIDATE === 'require') throw error;
    return ctx.skip(String(error));
  });
  try {
    const out = target(gpu, { size: [256, 65], format: 'rgba32float' });
    const render = effect(gpu, probe);
    frame(gpu, (f) => f.pass(out, render));
    const data = await out.color.readFloats({ mipLevel: 0, region: 'all' });
    let error = 0;
    for (let y = 0; y <= 64; y++) {
      for (let x = 0; x < 256; x++) {
        const i = (y * 256 + x) * 4;
        const d = 4 + y / 8;
        for (const lane of [0, 3]) {
          const id = lane === 0 ? x : ~x >>> 0;
          const expected = reference(id, d);
          error = Math.max(
            error,
            Math.abs(data[i + lane]! - expected),
            Math.abs(stochasticDensityKeepCpu(id, d, 4, 12) - expected),
          );
        }
        if (data[i + 1] !== Number(!y) || data[i + 2] !== Number(!y)) throw new Error(`step at ${x}, ${y}`);
      }
    }
    expect(error).toBeLessThan(0.000002);
  } finally {
    gpu.dispose();
  }
});
