import { expect, it } from 'vitest';
import { frame, init, target } from 'vgpu/node';
import { createPicture } from './demo/picture';

it('stops in calm air and shows both the gust and the effect of restoring length', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST || process.env.VGPU_VALIDATE === 'require') throw error;
    return ctx.skip(String(error));
  });
  try {
    const out = target(gpu, { size: [256, 144], format: 'rgba8unorm' });
    const picture = await createPicture(gpu, out);
    const render = async (time: number) => {
      frame(gpu, (f) => picture.encode(f, out, time));
      return new Uint8Array(await out.color.read({ mipLevel: 0, region: 'all' }));
    };
    const difference = (a: Uint8Array, b: Uint8Array) =>
      a.reduce((sum, x, i) => sum + Number(Math.abs(x - b[i]!) > 8), 0);
    picture.settings.strength = 0;
    // Warm the pipelines before comparing resolved MSAA edges.
    await render(0);
    expect(difference(await render(0), await render(1.2))).toBe(0);
    picture.settings.strength = 1.7;
    const gust = await render(1.2);
    expect(difference(gust, await render(0))).toBeGreaterThan(1000);
    picture.settings.preserve = false;
    expect(difference(gust, await render(1.2))).toBeGreaterThan(300);
    picture.dispose();
  } finally {
    gpu.dispose();
  }
}, 30000);
