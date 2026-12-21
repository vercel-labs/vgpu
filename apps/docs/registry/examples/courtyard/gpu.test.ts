import { it, expect } from 'vitest';
import { init, target, frame } from 'vgpu/node';
import { createCourtyard } from './courtyard';
import { initial, type View } from './camera';

it('renders repeatable finite frames and distinct shadow and ambient modes', async (ctx) => {
  const g = await init().catch((err) => {
    if (process.env.VGPU_DOCKER_TEST) throw err;
    return ctx.skip(String(err));
  });
  try {
    const output = target(g, { size: [256, 144], format: 'rgba16float' });
    const scene = await createCourtyard(g, output);
    async function render(changes: Partial<View>) {
      frame(g, (f) => scene.encode(f, output, { ...initial, ...changes }));
      const data = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      expect(data.every(Number.isFinite)).toBe(true);
      return data;
    }
    const a = await render({});
    const b = await render({});
    expect(a.every((v, i) => b[i] === v)).toBe(true);
    for (const changes of [{ moments: true }, { hour: 18 }, { ao: 'Off' }, { ao: 'Only' }] as const) {
      const next = await render(changes);
      expect(next.filter((v, i) => Math.abs(a[i]! - v) > 0.002).length).toBeGreaterThan(100);
    }
    // A moving camera must not carry stochastic history into the next frame.
    await render({ yaw: -0.42, pitch: 0.38, distance: 3 });
    const returned = await render({});
    expect(a.every((v, i) => returned[i] === v)).toBe(true);
    output.resize([95, 161]);
    expect((await render({})).length).toBe(95 * 161 * 4);
    scene.dispose();
  } finally {
    g.dispose();
  }
}, 90000);
