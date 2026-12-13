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
for (const orders of [1, 2, 3, 4])
  it(`integrates ${orders} orders`, async (ctx) => {
    const gpu = await init().catch(() => null);
    if (!gpu) return ctx.skip('No native adapter');
    try {
      const a = await createBrunetonAtmosphere(gpu, { orders });
      const { molecular, aerosol, multiple, transmittance, irradiance } = a;
      const probe = effect(gpu, shader, {
        set: { air: a.uniform, molecular, aerosol, multiple, transmittance, irradiance, samp: a.sampler },
      });
      const out = target(gpu, { size: [20, 1], format: 'rgba32float' });
      const start = performance.now();
      frame(gpu, (f) => a.encode(f));
      await gpu.settled();
      console.log('bake ms', performance.now() - start);
      frame(gpu, (f) => f.pass(out, probe));
      const pixels = await out.color.readFloats({ mipLevel: 0, region: 'all' });
      const rgb = (i: number) => Array.from(pixels.slice(i * 4, i * 4 + 3));
      console.log(Array.from({ length: 20 }, (_, i) => rgb(i).map((n) => +n.toFixed(6))));
      expect(Array.from(pixels).every(Number.isFinite)).toBe(true);
      expect(rgb(7)).toEqual([0, 0, 0]);
      expect(pixels[31]).toBe(1);
      const relative = (index: number, expected: number[], tolerance: number) => {
        for (const [k, x] of rgb(index).entries())
          expect(Math.abs(x / expected[k]! - 1), `probe ${index}, channel ${k}`).toBeLessThan(tolerance);
      };
      // The actual shader, not just its CPU twin: perpendicular and forward phase.
      expect(pixels[56]).toBeCloseTo(3 / (16 * Math.PI), 6);
      expect(pixels[59]).toBeCloseTo(brunetonPhase(1)[1], 4);
      for (const [k, x] of [20.5, 60.5, 5, 8].entries()) expect(pixels[60 + k]).toBeCloseTo(x, 2);
      relative(16, rgb(17), 0.002);
      expect(Array.from(pixels.slice(72, 76))).toEqual([0, 0, 0, 60]);
      expect(rgb(19)).toEqual([39.5, 40.5, 0]);
      expect(pixels[67]).toBe(0);
      expect(pixels[71]).toBe(0);
      if (orders === 1) {
        expect(Math.max(...rgb(13))).toBeLessThan(1e-6);
        for (const [index, degrees] of [30, 150].entries()) {
          const phi = (degrees * Math.PI) / 180;
          const ref = brunetonReference(
            [0, 6360.002, 0],
            [Math.sqrt(0.91) * Math.cos(phi), 0.3, Math.sqrt(0.91) * Math.sin(phi)],
            [Math.sqrt(1 - 0.287 ** 2), 0.287, 0],
            1,
          );
          relative(11 + index, ref, 0.04);
        }
      }
      // Independent null-collision integral: brunetonZenithIntegral(2_000_000).
      if (orders === 3) relative(0, [0.004318967, 0.009440979, 0.021987124], 0.015);
      if (orders === 4) {
        // Independent review's 2M-path integral, counting a Lambertian return as an event.
        // The long tangent chord has larger quadrature error than the other views.
        relative(0, [0.004336, 0.009484, 0.02256], 0.012);
        relative(1, [0.006041, 0.01334, 0.03132], 0.015);
        relative(2, [0.04997, 0.06158, 0.0667], 0.05);
        relative(8, [0.004235, 0.009229, 0.02285], 0.015);
        relative(4, [0.02745, 0.0538, 0.1134], 0.01);
      }
      relative(3, [0.5417, 0.4739, 0.3822], 0.002);
      // Vertical optical depth as in the authors’ 2017 transmission test, with Earth coefficients.
      for (const [k, beta] of [0.005802, 0.013558, 0.0331].entries()) {
        const column = (H: number, end: number) => H * (Math.exp(-0.002 / H) - Math.exp(-end / H));
        const tau = (h: number) => beta * column(8, h) + 0.00444 * column(1.2, h);
        expect(rgb(5)[k]).toBeCloseTo(Math.exp(-tau(60) - 15 * [0.00065, 0.001881, 0.000085][k]!), 2);
        expect(rgb(9)[k]).toBeCloseTo(Math.exp(-tau(5)), 2);
        expect(rgb(6)[k]).toBeCloseTo(rgb(0)[k]!, 5);
        expect(rgb(10)[k]).toBeGreaterThan(0);
        expect(rgb(10)[k]).toBeLessThan(rgb(0)[k]!);
        expect(rgb(4)[k]).toBeGreaterThan(rgb(0)[k]!);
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
