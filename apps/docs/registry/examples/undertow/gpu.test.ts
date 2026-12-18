import { expect, it } from 'vitest';
import { frame, init, target } from 'vgpu/node';
import { createUndertow, initial } from './undertow';
it('repeats a finite pose after motion, linear blending and a portrait resize', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    return ctx.skip(String(e));
  });
  try {
    const output = target(gpu, { size: [320, 180], format: 'rgba16float' });
    const scene = await createUndertow(gpu, output.size);
    async function capture(seconds: number, linear = false, cel = true) {
      frame(gpu, (f) => scene.encode(f, output, seconds, { ...initial, linear, cel }));
      const pixels = await Promise.all(
        [...scene.images.map(t => t.color), output.color, scene.images[1].colors[1]!].map((t) => t.readFloats({ mipLevel: 0, region: 'all' })),
      );
      for (const data of pixels) expect(data.every(Number.isFinite)).toBe(true);
      return pixels;
    }
    const first = await capture(0),
      other = await capture(0, true),
      moving = await capture(1),
      soft = await capture(0, false, false);
    expect(soft[0].every((v,i) => v === first[0][i])).toBe(true);
    expect(soft[2].some((v,i) => Math.abs(v-first[2][i]) > .2)).toBe(true);
    // Light-space metres, not a projected binary mask. The clear value is
    // farther than any receiver; a changing pose must move blockers.
    expect(first[0].some((v, i) => i % 4 === 0 && v > 2.2 && v < 6)).toBe(true);
    expect(first[0].some((v, i) => i % 4 === 0 && v > 6)).toBe(true);
    expect(first[0].some((v, i) => i % 4 === 0 && Math.abs(v - moving[0][i]) > 0.1)).toBe(true);
    for (const sample of [other, moving])
      expect(sample[1].some((v, i) => Math.abs(v - first[1][i]) > 0.1)).toBe(true);
    output.resize([90, 160]);
    await capture(0.3);
    expect(scene.images[0].size).toEqual([1024, 1024]);
    output.resize([320, 180]);
    const repeat = await capture(0);
    first.forEach((data, j) => expect(data.every((v, i) => v === repeat[j][i])).toBe(true));
    scene.dispose();
  } finally {
    gpu.dispose();
  }
});
