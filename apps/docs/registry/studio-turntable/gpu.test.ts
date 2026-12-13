import { it, expect } from 'vitest';
import { init, target, frame } from 'vgpu/node';
import { createStudioTurntable, initial } from './studio-turntable';

it('renders finite, repeatable views and responds to coating, angle and output curve', async (ctx) => {
  const g = await init().catch((err) => {
    if (process.env.VGPU_DOCKER_TEST) throw err;
    return ctx.skip(String(err));
  });
  try {
    const out = target(g, { size: [256, 144], format: 'rgba16float' });
    const scene = await createStudioTurntable(g, out);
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
    for (const change of [{ film: 0 }, { angle: 1.3 }, { curve: 'Reinhard' }]) {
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
