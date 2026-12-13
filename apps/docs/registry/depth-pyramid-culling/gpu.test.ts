import { it, expect } from 'vitest';
import { init, effect, frame, storage, target } from 'vgpu/node';
import { depthPyramidVisibleCpu } from './reference';
import { createDepthPyramid } from './depth-pyramid-culling';
import projection from './projection.wgsl';
import fixture from './fixture.wgsl';

it('retains every visible rectangle and scatters survivors in input order', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    return ctx.skip(String(e));
  });
  try {
    const maxCount = 100000;
    const pass = await createDepthPyramid(gpu, { size: [1, 1], maxCount });
    const bounds = storage(gpu, maxCount * 32, 'read-write');
    const cast = effect(gpu, fixture);
    let seed = 1993;
    const random = (n: number) =>
      Math.floor(((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32) * n);
    for (const [w, h] of [
      [1, 1],
      [97, 71],
      [65, 133],
      [1280, 720],
    ] as const) {
      const wall = w === 1280;
      const count = wall ? maxCount : 4096;
      pass.resize([w, h]);
      expect(() => pass.resize([0, 1])).toThrow('size');
      expect(pass.levels).toBe(1 + Math.ceil(Math.log2(Math.max(w, h))));
      expect(pass.pyramid.size).toBeGreaterThanOrEqual(4 * w * h);
      const depth = target(gpu, { size: [w, h], format: 'r32float' });
      cast.set({ scene: [wall ? 1 : 0, random(1000), 0, 0] });
      frame(gpu, (f) => f.pass(depth, cast));
      const pixels = await depth.color.readFloats({ mipLevel: 0, region: 'all' });
      const records = new Float32Array(count * 8);
      const required = new Set<number>();
      for (let i = 0; i < count; i++) {
        const x = random(w),
          y = random(h),
          span = wall ? 0 : random(12);
        const rect = [x, y, Math.min(w - 1, x + span), Math.min(h - 1, y + (wall ? 0 : random(10)))];
        const z = wall ? 0.75 : i % 5 === 0 ? pixels[y * w + x]! : random(65) / 64;
        records.set([...rect, z], i * 8);
        if (depthPyramidVisibleCpu(pixels, w, rect, z)) required.add(i);
      }
      // An unclipped high edge must agree with the clipped viewport corner.
      if (wall) records.set([1279, 719, 1600, 870, 0.75], 8 * (count - 1));
      if (wall) required.add(count - 1);
      bounds.write(records);
      const run = () => frame(gpu, (f) => pass.encode(f, depth, bounds, count));
      run();
      const flags = new Uint32Array(await pass.flags.read()).slice(0, count);
      const total = new Uint32Array(await pass.total.read())[0]!;
      const ids = new Uint32Array(await pass.visible.read()).slice(0, total);
      const kept = Array.from(flags.keys()).filter((i) => flags[i]);
      expect(Array.from(ids)).toEqual(kept);
      expect([...required].filter((i) => !flags[i])).toEqual([]);
      console.info({ w, h, count, total, required: required.size });
      if (!wall) expect(total - required.size).toBeLessThanOrEqual(192);
      if (wall) {
        expect(total).toBe(required.size);
        expect(1 - total / count).toBeCloseTo(963 / 1280, 2);
        if (!process.env.VGPU_DOCKER_TEST) {
          const times = [];
          for (let i = 0; i < 35; i++) {
            const start = performance.now();
            run();
            await gpu.settled();
            if (i >= 5) times.push(performance.now() - start);
          }
          console.info('100k wall median ms', times.sort((a, b) => a - b)[15]);
        }
      }
      frame(gpu, (f) => {
        expect(() => pass.encode(f, depth, bounds, -1)).toThrow('count');
        pass.encode(f, depth, bounds, 0);
        expect(() => pass.encode(f, depth, bounds, 1)).toThrow('frame');
      });
      expect(new Uint32Array(await pass.total.read())[0]).toBe(0);
    }
    pass.dispose();
    pass.dispose();
    expect(() => pass.resize([1, 1])).toThrow('disposed');
  } finally {
    gpu.dispose();
  }
}, 30000);

it('projects clipped boxes and returns the full viewport at and behind the near plane', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    return ctx.skip(String(e));
  });
  try {
    const out = target(gpu, { size: [8, 2], format: 'rgba32float' });
    const draw = effect(gpu, projection);
    frame(gpu, (f) => f.pass(out, draw));
    const got = await out.color.readFloats({ mipLevel: 0, region: 'all' });
    const expected = [
      [0, 0, 99, 79],
      [0, 0, 99, 79],
      [0, 30, 25, 50],
      [75, 30, 99, 50],
      [37, 0, 63, 20],
      [37, 60, 63, 79],
      [0, 0, 99, 79],
      [37, 30, 63, 50],
    ];
    expected.forEach((r, i) => {
      expect([...got.slice(4 * i, 4 * i + 4)]).toEqual(r);
      expect(got[32 + 4 * i]).toBe(i < 2 ? 0 : 0.5);
    });
  } finally {
    gpu.dispose();
  }
});
