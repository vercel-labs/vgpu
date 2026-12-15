import { expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';
import { createFoundry, foundryPose } from './foundry';
import probe from './probe.wgsl';

it('opens the sphere, separates the strands and loops across resizes', async (context) => {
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
    const [solid, hole, strand, gap] = await read();
    expect(solid).toBeCloseTo(-1.01, 4);
    expect(hole).toBeCloseTo(1 - 0.48, 4);
    expect(strand).toBeLessThan(0);
    expect(gap).toBeGreaterThan(0);
    sample.dispose();

    const foundry = await createFoundry(gpu);
    const render = async (
      time: number,
      width = 240,
      height = 144,
      camera?: { yaw: number; pitch: number },
      heat?: number
    ) => {
      output.resize([width, height]);
      const pose = foundryPose(time);
      if (heat !== undefined) pose.heat = heat;
      frame(gpu, (f) => foundry.encode(f, output, pose, camera));
      const pixels = await read();
      expect(pixels.every(Number.isFinite)).toBe(true);
      expect(pixels.some((v, i) => i % 4 !== 3 && v > 0.85)).toBe(true);
      return Buffer.from(pixels.slice().buffer);
    };
    const first = await render(0);
    expect(first.equals(await render(0, 240, 144, { yaw: 0.7, pitch: 0 }))).toBe(false);
    expect(first.equals(await render(0, 240, 144, { yaw: 0, pitch: 0.4 }))).toBe(false);
    expect(first.equals(await render(6))).toBe(false);
    await render(4);
    // Hold shape and camera constant so only the thermal treatment can change.
    const cooled = await render(10, 96, 180);
    const hot = await render(10, 96, 180, undefined, 1);
    const warmth = (image: Buffer) => {
      const pixels = new Float32Array(image.buffer, image.byteOffset, image.length / 4);
      let sum = 0;
      for (let i = 0; i < pixels.length; i += 4) sum += pixels[i]! - pixels[i + 2]!;
      return sum / (pixels.length / 4);
    };
    expect(warmth(hot) - warmth(cooled)).toBeGreaterThan(0.05);
    await render(13);
    expect(first.equals(await render(16))).toBe(true);
    foundry.dispose();
  } finally {
    gpu.dispose();
  }
});
