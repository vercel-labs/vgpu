import { expect, it } from 'vitest';
import { frame, init, target } from 'vgpu/node';
import { createMisView } from './view';

it('draws to a display larger than the device can trace, and keeps its shape', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    ctx.skip(String(error));
  });
  if (!gpu) return;
  try {
    // A lamp over the lower half of the view.
    const model = { meshes: [], parts: [], eye: [0, 1, 6], aim: [0, 1, 0], fov: 40 };
    const panels = [
      { center: [0, 0, 0], halfSize: [4, 4], color: [0.8, 0.5, 0.3] },
      { center: [0, 3.2, 0], halfSize: [1.5, 1.5], rotation: [Math.PI, 0, 0], emission: [6, 6, 6] },
    ] as const;
    const shoot = async (size: [number, number], resized = false) => {
      const view = await createMisView(gpu, model, panels as never, resized ? [32, 18] : size);
      const out = target(gpu, { size, format: 'rgba8unorm' });
      for (let i = 0; i < 12; i++) frame(gpu, (f) => view.encode(f, out, 1));
      const pixels = new Uint8Array(await out.color.read({ mipLevel: 0, region: 'all' }));
      view.dispose();
      return pixels;
    };
    const size: [number, number] = [320, 180];
    const whole = await shoot(size);
    // Pretend that a storage buffer holds no more than a quarter of these pixels.
    const { limits } = gpu.gpu;
    Object.defineProperty(gpu.gpu, 'limits', {
      configurable: true,
      value: new Proxy(limits, {
        get: (all, name) => (name === 'maxStorageBufferBindingSize' ? 160 * 90 * 16 : Reflect.get(all, name, all)),
      }),
    });
    for (const resized of [false, true]) {
      const scaled = await shoot(size, resized);
      let sum = 0;
      whole.forEach((v, i) => (sum += Math.abs(v - scaled[i]!)));
      expect(sum / whole.length, resized ? 'after a resize' : 'from the start').toBeLessThan(4);
    }
  } finally {
    gpu.dispose();
  }
}, 120_000);
