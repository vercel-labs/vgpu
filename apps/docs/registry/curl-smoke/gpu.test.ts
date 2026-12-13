import { expect, it } from 'vitest';
import { frame, init, target } from 'vgpu/node';
import { meta } from './meta';
import { createCurlSmoke } from './scene';

it('replays the same finite picture after reset and resize', async context => {
  const gpu = await init({ requiredLimits: meta.thumb.requiredLimits }).catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return context.skip(String(error));
  });
  try {
    const output = target(gpu, { size: [160, 96], format: 'rgba16float' });
    const scene = await createCurlSmoke(gpu, [32, 32]);
    scene.resize(output.size);
    async function render() {
      scene.reset();
      for (let i = 0; i < 3; i++) frame(gpu, f => scene.encode(f, output, 0.05));
      const region = { mipLevel: 0, region: 'all' } as const;
      const pixels = await output.color.readFloats(region);
      expect(pixels.every(Number.isFinite)).toBe(true);
      expect(pixels.some((x, i) => i % 4 !== 3 && x > 0.25)).toBe(true);
      expect((await scene.hdr.color.readFloats(region)).every(Number.isFinite)).toBe(true);
      return pixels.slice();
    }
    const first = await render();
    const second = await render();
    expect(second.every((x, i) => x === first[i])).toBe(true);
    scene.dispose();
  } finally {
    gpu.dispose();
  }
}, 30000);
