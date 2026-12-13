import { it, expect } from 'vitest';
import { init, target, frame } from 'vgpu/node';
import { createGoldenHourValley, initial } from './golden-hour-valley';

it('renders finite, repeatable views and responds to sky, fog and camera', async (ctx) => {
  const g = await init().catch((err) => {
    if (process.env.VGPU_DOCKER_TEST) throw err;
    return ctx.skip(String(err));
  });
  try {
    const out = target(g, { size: [256, 144], format: 'rgba16float' });
    const scene = await createGoldenHourValley(g, out);
    frame(g, (f) => scene.prepare(f));
    async function render(changes: Partial<typeof initial>) {
      frame(g, (f) => scene.encode(f, out, { ...initial, ...changes }));
      const pixels = await out.color.readFloats({ mipLevel: 0, region: 'all' });
      expect(pixels.every(Number.isFinite)).toBe(true);
      return pixels;
    }
    const a = await render({}),
      b = await render({});
    expect(a.every((v, i) => v === b[i])).toBe(true);
    for (const change of [{ density: 0 }, { yaw: 0.21 }, { sky: 'Sky LUT' }]) {
      const next = await render(change);
      expect(next.filter((v, i) => Math.abs(v - a[i]!) > 0.002).length).toBeGreaterThan(100);
    }
    out.resize([95, 161]);
    expect((await render({})).length).toBe(95 * 161 * 4);
    scene.dispose();
  } finally {
    g.dispose();
  }
}, 90000);
