import { expect, it } from 'vitest';
import { frame, init, target } from 'vgpu/node';
import { createDancer, initial } from './a-dancer';
it('repeats a finite pose after motion, linear blending and a portrait resize', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    return ctx.skip(String(e));
  });
  try {
    const output = target(gpu, { size: [320, 180], format: 'rgba16float' });
    const scene = createDancer(gpu, output.size);
    async function capture(seconds: number, linear = false) {
      frame(gpu, (f) => scene.encode(f, output, seconds, { ...initial, linear }));
      const pixels = await Promise.all(
        [...scene.images, output].map((t) => t.color.readFloats({ mipLevel: 0, region: 'all' })),
      );
      for (const data of pixels) expect(data.every(Number.isFinite)).toBe(true);
      return pixels;
    }
    const first = await capture(0),
      other = await capture(0, true),
      moving = await capture(1);
    for (const sample of [other, moving])
      expect(sample[1].some((v, i) => Math.abs(v - first[1][i]) > 0.1)).toBe(true);
    output.resize([90, 160]);
    await capture(0.3);
    output.resize([320, 180]);
    const repeat = await capture(0);
    first.forEach((data, j) => expect(data.every((v, i) => v === repeat[j][i])).toBe(true));
    scene.dispose();
  } finally {
    gpu.dispose();
  }
});
