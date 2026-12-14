import { it, expect } from 'vitest';
import { init, target, frame } from 'vgpu/node';
import { createCity } from './city-at-dusk';
import { count, initial, viewpoints } from './district';
import { meta } from './meta';
it('keeps every visible surface and repeats finite dusk frames', async (ctx) => {
  const gpu = await init({ requiredLimits: meta.thumb.requiredLimits }).catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    return ctx.skip(String(e));
  });
  try {
    const out = target(gpu, { size: [320, 180], format: 'rgba16float' });
    const city = await createCity(gpu, out);
    async function render(changes: Partial<typeof initial> = {}) {
      frame(gpu, (f) => city.encode(f, out, { ...initial, ...changes }));
      const data = await out.color.readFloats({ mipLevel: 0, region: 'all' });
      expect(data.every(Number.isFinite)).toBe(true);
      return data;
    }
    const a = await render(),
      b = await render();
    const drawn = await city.visibleCount();
    console.info({ drawn, count });
    expect(drawn).toBeGreaterThan(10);
    expect(drawn).toBeLessThan(count);
    expect(a.every((v, i) => v === b[i])).toBe(true);
    const full = await render({ culling: false });
    expect(a.filter((v, i) => Math.abs(v - full[i]!) > 0.002).length).toBe(0);
    const map = await render({ inspect: true });
    expect(a.filter((v, i) => Math.abs(v - map[i]!) > 0.01).length).toBeGreaterThan(1000);
    for (const state of [
      { ...initial, distance: 1.99 },
      { ...initial, distance: 2.01 },
      viewpoints.Avenue,
      viewpoints.Facade,
      { ...initial, yaw: 3.1, distance: 420, time: 2.5 },
    ]) {
      const compact = await render(state);
      const reference = await render({ ...state, culling: false });
      expect(compact.filter((v, i) => Math.abs(v - reference[i]!) > 0.002).length).toBe(0);
    }
    const sky = await render({ ...viewpoints.Sky, speed: 0 });
    const later = await render({ ...viewpoints.Sky, speed: 0, time: 12 });
    expect(sky.filter((v, i) => Math.abs(v - later[i]!) > 0.05).length).toBeGreaterThan(100);
    // Only the hard solar core approaches white in the blue channel. A disc
    // would fill just 79% of its bounding box; allow for tilted pixel edges.
    const xs: number[] = [],
      ys: number[] = [];
    for (let i = 0; i < sky.length / 4; i++)
      if (sky[i * 4 + 2]! > 0.9) {
        xs.push(i % 320);
        ys.push(Math.floor(i / 320));
      }
    expect(xs.length).toBeGreaterThan(80);
    const width = Math.max(...xs) - Math.min(...xs) + 1;
    const height = Math.max(...ys) - Math.min(...ys) + 1;
    expect(Math.abs(width - height)).toBeLessThanOrEqual(1);
    expect(xs.length / (width * height)).toBeGreaterThan(0.86);
    out.resize([117, 253]);
    await render({ speed: 180, distance: 340 });
    city.dispose();
  } finally {
    gpu.dispose();
  }
}, 90000);
