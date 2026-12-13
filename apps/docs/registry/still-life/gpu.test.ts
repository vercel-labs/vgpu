import { expect, it } from 'vitest';
import { frame, init, target } from 'vgpu/node';
import { createStillLife, defaults } from './scene';

it('replays finite radiance for both samplers, with different noise at equal counts', async context => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return context.skip(String(error));
  });
  try {
    const output = target(gpu, { size: [160, 96], format: 'rgba16float' });
    const scene = createStillLife(gpu, [32, 32]);
    scene.resize(output.size);
    async function render(sequence: string) {
      scene.reset();
      for (let i = 0; i < 8; i++) frame(gpu, f => scene.encode(f, output, { ...defaults, sequence }));
      const region = { mipLevel: 0, region: 'all' } as const;
      const pixels = await output.color.readFloats(region);
      expect(pixels.every(Number.isFinite)).toBe(true);
      expect(pixels.some((x, i) => i % 4 !== 3 && x > 0.5)).toBe(true);
      expect((await scene.hdr.color.readFloats(region)).every(Number.isFinite)).toBe(true);
      return pixels.slice();
    }
    const sobol = await render('Sobol');
    const pcg = await render('PCG');
    expect(pcg.some((x, i) => x !== sobol[i])).toBe(true);
    expect((await render('Sobol')).every((x, i) => x === sobol[i])).toBe(true);
    expect((await render('PCG')).every((x, i) => x === pcg[i])).toBe(true);
    scene.dispose();
  } finally {
    gpu.dispose();
  }
}, 30000);
