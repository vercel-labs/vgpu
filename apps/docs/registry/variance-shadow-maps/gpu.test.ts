import { expect, it } from 'vitest';
import { init, frame, target, effect } from 'vgpu/node';
import { createMomentShadowMap } from '../moment-shadow-mapping/moment-shadow-map';
import { varianceShadowCpu, varianceShadowEncodeCpu } from './reference';
import { createVarianceShadowMaps } from './variance-shadow-maps';
import fixture from './demo/casters.wgsl';
import probe from './probe.wgsl';

it('reproduces the two-layer bound, including leakage', () => {
  expect(varianceShadowEncodeCpu(0.25)).toEqual([0.25, 0.0625]);
  expect(varianceShadowCpu([0.5, 0.3125], 0.75)).toBeCloseTo(0.375, 12);
  expect(varianceShadowCpu([0.5, 0.3125], 0.5)).toBe(1);
  expect(varianceShadowCpu([0.25, 0.0625], 0.5, 0, 0)).toBe(0);
  expect(() => varianceShadowCpu([0.25, 0.0625], 0.5, 0, 1)).toThrow('bleed');
});

it('matches direct 2D integration at edges and across overlapping depths', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    return ctx.skip(String(e));
  });
  try {
    const n = 79;
    const map = createVarianceShadowMaps(gpu);
    const old = map.moments;
    expect(() => map.resize(0)).toThrow('size');
    expect(map.moments).toBe(old);
    map.resize(n);
    const depth = target(gpu, { size: [n, n], format: 'r32float' });
    const output = target(gpu, { size: [n, n], format: 'rg32float' });
    const cast = effect(gpu, fixture, { set: { side: n } });
    const read = effect(gpu, probe, { set: { image: map.moments } });
    frame(gpu, (f) => {
      f.pass(depth, cast);
      expect(() => map.encode(f, output.color)).toThrow('depth');
      map.encode(f, depth.color);
      f.pass(output, read);
    });
    const load = { mipLevel: 0, region: 'all' } as const;
    const z = await depth.color.readFloats(load),
      m = await map.moments.color.readFloats(load),
      v = await output.color.readFloats(load);
    let error = 0,
      soft = 0;
    const clamp = (a: number) => Math.max(0, Math.min(n - 1, a));
    const weights = [1, 4, 6, 4, 1];
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        let mean = 0,
          second = 0;
        weights.forEach((a, i) =>
          weights.forEach((b, j) => {
            const d = z[clamp(y + j - 2) * n + clamp(x + i - 2)]!;
            mean += (d * a * b) / 256;
            second += (d * d * a * b) / 256;
          })
        );
        const k = 2 * (y * n + x);
        const expected = varianceShadowCpu([mean, second], 0.875);
        if (expected > 0 && expected < 1) soft++;
        error = Math.max(
          error,
          Math.abs(m[k]! - mean),
          Math.abs(m[k + 1]! - second),
          Math.abs(v[k]! - expected),
          Math.abs(v[k + 1]! - varianceShadowCpu([mean, second], 0.51, 0.001, 0))
        );
      }
    console.info({ error, soft });
    expect(error).toBeLessThan(0.00005);
    expect(soft).toBeGreaterThan(100);
    if (!process.env.VGPU_DOCKER_TEST) {
      map.resize(512);
      depth.resize([512, 512]);
      cast.set({ side: 512 });
      frame(gpu, (f) => f.pass(depth, cast));
      const four = createMomentShadowMap(gpu);
      const times = [[], []] as number[][];
      for (let j = 0; j < 35; j++)
        for (const i of [j % 2, 1 - (j % 2)]) {
          const start = performance.now();
          frame(gpu, (f) => (i ? four : map).encode(f, depth.color));
          await gpu.settled();
          if (j >= 5) times[i]!.push(performance.now() - start);
        }
      console.info(
        'median ms variance, four moments',
        times.map((t) => t.sort((a, b) => a - b)[15])
      );
      four.dispose();
    }
    map.dispose();
    map.dispose();
    expect(() => map.resize(n)).toThrow('disposed');
  } finally {
    gpu.dispose();
  }
});
