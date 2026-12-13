import { it, expect, vi } from 'vitest';
import * as mock from 'vgpu/mock';
import { frame, init, target } from 'vgpu/node';
import { createOrbit } from './orbit';

it('bakes the atmosphere before drawing and only once', async () => {
  const gpu = await mock.init();
  try {
    const out = mock.target(gpu, { size: [64, 36], format: 'rgba8unorm' });
    const scene = await createOrbit(gpu);
    for (const count of [16, 1])
      mock.frame(gpu, (f) => {
        const calls = vi.spyOn(f, 'pass');
        scene.encode(f, out, { time: 1 });
        expect(calls).toHaveBeenCalledTimes(count);
        expect(calls.mock.calls.at(-1)?.[0]).toBe(out);
      });
    scene.dispose();
  } finally {
    gpu.dispose();
  }
});
it('renders finite and repeatable radiance across the terminator', async (ctx) => {
  const gpu = await init().catch(() => null);
  if (!gpu) return ctx.skip('No native adapter');
  try {
    const out = target(gpu, { size: [192, 108], format: 'rgba32float' });
    const scene = await createOrbit(gpu);
    const render = async (time: number, sun: number) => {
      frame(gpu, (f) => scene.encode(f, out, { time, sun }));
      const pixels = await out.color.readFloats({ mipLevel: 0, region: 'all' });
      expect(pixels.every(Number.isFinite)).toBe(true);
      return pixels;
    };
    const a = await render(0, -12);
    const b = await render(60, 15);
    expect(a.some((v, i) => Math.abs(v - b[i]!) > 0.2)).toBe(true);
    const c = await render(0, -12);
    expect(a.every((v, i) => v === c[i])).toBe(true);
    scene.dispose();
  } finally {
    gpu.dispose();
  }
}, 60000);
