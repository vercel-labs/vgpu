import { expect, it } from 'vitest';
import { frame, init, target } from 'vgpu/node';
import { createAfterRain } from './after-rain';

it('repeats every finite HDR pass after a change of focus', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const output = target(gpu, { size: [160,90], format: 'rgba16float' });
    const scene = await createAfterRain(gpu,output.size);
    async function capture(time: number) {
      frame(gpu, f => scene.encode(f, output, time));
      return Promise.all([...scene.images,output].map(t => t.color.readFloats({ mipLevel: 0, region: 'all' })));
    }
    const near = await capture(0);
    const far = await capture(5);
    const again = await capture(0);
    for (const data of [...near,...far]) expect(data.every(Number.isFinite)).toBe(true);
    near.forEach((data,i) => expect(data.every((x,j) => x === again[i]![j])).toBe(true));
    expect(near.at(-1)!.some((x,i) => Math.abs(x - far.at(-1)![i]!) > 0.1)).toBe(true);
    scene.dispose();
  } finally { gpu.dispose(); }
});
