import { expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';
import { createBrunetonAtmosphere } from './bruneton';
import { brunetonPhase, brunetonReference } from './reference';
import shader from './probe.wgsl';

it('checks phase and rejects bad fields before allocating', async () => {
  expect(brunetonPhase(0)[0]).toBeCloseTo(0.0596831, 7);
  for (const [key, value] of Object.entries({ orders: 1.5, g: 1, mieExtinction: 0, height: NaN, ozone: [0, -1, 0] }))
    await expect(createBrunetonAtmosphere(null as never, { [key]: value })).rejects.toThrow(key);
});
for (const orders of [1, 2, 4])
  it(`integrates ${orders} orders`, async (ctx) => {
    const gpu = await init().catch(() => null);
    if (!gpu) return ctx.skip('No native adapter');
    try {
      const a = await createBrunetonAtmosphere(gpu, { orders });
      const { molecular, aerosol, multiple, transmittance, irradiance } = a;
      const probe = effect(gpu, shader, {
        set: { air: a.uniform, molecular, aerosol, multiple, transmittance, irradiance, samp: a.sampler },
      });
      const out = target(gpu, { size: [11, 1], format: 'rgba32float' });
      const start = performance.now();
      frame(gpu, (f) => a.encode(f));
      await gpu.settled();
      console.log('bake ms', performance.now() - start);
      frame(gpu, (f) => f.pass(out, probe));
      const pixels = await out.color.readFloats({ mipLevel: 0, region: 'all' });
      const rgb = (i: number) => Array.from(pixels.slice(i * 4, i * 4 + 3));
      console.log(Array.from({ length: 11 }, (_, i) => rgb(i).map((n) => +n.toFixed(6))));
      expect(Array.from(pixels).every(Number.isFinite)).toBe(true);
      expect(rgb(7)).toEqual([0, 0, 0]);
      expect(pixels[31]).toBe(1);
      // Vertical optical depth as in the authors’ 2017 transmission test, with Earth coefficients.
      for (const [k, beta] of [0.005802, 0.013558, 0.0331].entries()) {
        const column = (H: number, end: number) => H * (Math.exp(-0.002 / H) - Math.exp(-end / H));
        const tau = (h: number) => beta * column(8, h) + 0.00444 * column(1.2, h);
        expect(rgb(5)[k]).toBeCloseTo(Math.exp(-tau(60) - 15 * [0.00065, 0.001881, 0.000085][k]!), 2);
        expect(rgb(9)[k]).toBeCloseTo(Math.exp(-tau(5)), 2);
        expect(rgb(6)[k]).toBeCloseTo(rgb(0)[k]!, 5);
        expect(rgb(10)[k]).toBeGreaterThan(0);
        expect(rgb(10)[k]).toBeLessThan(rgb(0)[k]!);
        expect(rgb(3)[k]).toBeCloseTo([0.542, 0.474, 0.382][k]!, 2);
        expect(rgb(4)[k]).toBeGreaterThan(rgb(0)[k]!);
        if (orders === 4) expect(rgb(4)[k]).toBeCloseTo([0.02745, 0.0538, 0.1134][k]!, 2);
      }
      if (orders <= 2) {
        const orbit = brunetonReference([0, 6800, 0], [0, -1, 0], [0, 0.6, 0.8], orders);
        console.log('orbit reference', orbit);
        for (const [k, x] of rgb(8).entries()) expect(Math.abs(x / orbit[k]! - 1)).toBeLessThan(0.06);
      }
      const views: [number, number, number][] = [
        [0, 1, 0],
        [0.8, 0.6, 0],
        [1, 0, 0],
      ];
      if (orders <= 2)
        for (const [i, v] of views.entries()) {
          const ref = brunetonReference([0, 6360.002, 0], v, [0, 0.6, 0.8], orders);
          for (const [k, x] of rgb(i).entries()) expect(Math.abs(x / ref[k]! - 1)).toBeLessThan(0.04);
        }
      probe.dispose();
      out.color.destroy();
      a.dispose();
      a.dispose();
      expect(() => frame(gpu, (f) => a.encode(f))).toThrow('dispose');
    } finally {
      gpu.dispose();
    }
  }, 60000);
