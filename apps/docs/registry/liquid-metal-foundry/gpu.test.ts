import { expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';
import { createFoundry, foundryPose } from './foundry';
import probe from './probe.wgsl';

it('pierces the drops, separates the neck and loops across resizes', async (context) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    context.skip(String(error));
  });
  if (!gpu) return;
  try {
    const output = target(gpu, { size: [1, 1], format: 'rgba32float' });
    const sample = effect(gpu, probe);
    sample.draw({ target: output });
    const read = () => output.color.readFloats({ mipLevel: 0, region: 'all' });
    const [solid, hole, joined, split] = await read();
    expect(solid).toBeCloseTo(-0.82, 4);
    expect(hole).toBeCloseTo(0.62 - 0.31, 4);
    expect(joined).toBeLessThan(0);
    expect(split).toBeGreaterThan(0);
    sample.dispose();

    const foundry = createFoundry(gpu);
    const render = async (time: number, width = 240, height = 144) => {
      output.resize([width, height]);
      frame(gpu, (f) => foundry.encode(f, output, foundryPose(time)));
      const pixels = await read();
      expect(pixels.every(Number.isFinite)).toBe(true);
      expect(pixels.some((v, i) => i % 4 !== 3 && v > 0.85)).toBe(true);
      return Buffer.from(pixels.slice().buffer);
    };
    const first = await render(0);
    expect(first.equals(await render(6))).toBe(false);
    await render(9, 96, 180);
    expect(first.equals(await render(16))).toBe(true);
    foundry.dispose();
  } finally {
    gpu.dispose();
  }
});
