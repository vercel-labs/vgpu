import { expect, it } from 'vitest';
import { frame, init, target } from 'vgpu/node';
import { createGarden, gardenCamera } from './garden';

it('produces finite, nonuniform and deterministic frames, including after a camera change', async (context) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    context.skip(String(error));
  });
  if (!gpu) return;
  try {
    const garden = await createGarden(gpu);
    const output = target(gpu, { size: [256, 144], format: 'rgba32float' });
    const render = async (yaw: number, season = 0) => {
      frame(gpu, (f) => garden.encode(f, output, { ...gardenCamera, yaw, season }));
      const pixels = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      expect(pixels.every(Number.isFinite)).toBe(true);
      expect(pixels.some((x) => x > 0.1 && x < 0.5)).toBe(true);
      return Buffer.from(pixels.slice().buffer);
    };
    const first = await render(gardenCamera.yaw);
    expect(first.equals(await render(1))).toBe(false);
    expect(first.equals(await render(gardenCamera.yaw))).toBe(true);
    const seasons = [first];
    for (const season of [1, 2, 3]) {
      const image = await render(gardenCamera.yaw, season);
      expect(seasons.some((other) => other.equals(image))).toBe(false);
      seasons.push(image);
    }
    expect(first.equals(await render(gardenCamera.yaw, 4))).toBe(true);
    garden.dispose();
  } finally {
    gpu.dispose();
  }
});
