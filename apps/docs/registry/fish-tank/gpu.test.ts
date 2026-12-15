import { expect, it } from 'vitest';
import { frame, init, target } from 'vgpu/node';
import { meta } from './meta';
import { createFishTank } from './scene';

it('draws a moving school and inlet, freezes, and restores the opening frame after resize', async context => {
  const gpu = await init({ requiredLimits: meta.thumb.requiredLimits }).catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return context.skip(String(error));
  });
  try {
    const output = target(gpu, { size: [32, 32], format: 'rgba16float' });
    const scene = await createFishTank(gpu, output);
    output.resize([256, 144]);
    async function render(dt: number) {
      frame(gpu, f => scene.encode(f, output, dt));
      const pixels = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      expect(pixels.every(Number.isFinite)).toBe(true);
      return pixels.slice();
    }
    const first = await render(0);
    const moving = await render(1 / 30);
    for (const left of [true, false]) {
      const changes = moving.filter((v, i) => i % 4 === 0 && (i % 1024 < 420) === left && Math.abs(v - first[i]!) > 0.15);
      expect(changes.length).toBeGreaterThan(10);
    }
    expect((await render(0)).every((v, i) => v === moving[i])).toBe(true);
    scene.reset();
    expect((await render(0)).every((v, i) => v === first[i])).toBe(true);
    scene.dispose();
  } finally {
    gpu.dispose();
  }
}, 30000);
