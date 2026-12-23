import { init, frame } from 'vgpu/node';
import { it, expect } from 'vitest';
import { createMisPathTracer } from './mis-path-tracer';
import { plates } from './demo/plates';
it('white furnace reflects emitted radiance, reset repeats and resize replaces history', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    ctx.skip(String(e));
  });
  if (!gpu) return;
  try {
    const scene = plates(gpu, true);
    const tracer = await createMisPathTracer(gpu, {
      ...scene,
      size: [16, 16],
      eye: [0, 0, 0],
      look: [0, 0, -1],
      mode: 'bsdf',
      bounces: 1,
    });
    const render = async (n: number) => {
      for (let i = 0; i < n; i++) frame(gpu, (f) => tracer.encode(f));
      return new Float32Array(await tracer.output.read());
    };
    const first = await render(1);
    expect(first.every((x, i) => Math.abs(x - (i % 4 === 3 ? 1 : 2)) < 0.0001)).toBe(true);
    tracer.set({ mode: 'both' });
    const sample = await render(1);
    tracer.reset();
    expect(await render(1)).toEqual(sample);
    const values = await render(63);
    const average = values.filter((_, i) => i % 4 === 0).reduce((a, b) => a + b) / 256;
    expect(average).toBeCloseTo(2, 1);
    expect(() => tracer.set({ eye: [1, 2, 3], bounces: 17 })).toThrow(/bounces/);
    expect(() => tracer.resize([0, 2])).toThrow(/size/);
    expect(tracer.samples).toBe(64);
    tracer.resize([7, 9]);
    expect(tracer.samples).toBe(0);
    expect((await render(1)).length).toBe(7 * 9 * 4);
    tracer.dispose();
    scene.dispose();
  } catch (e: any) {
    throw Error(e.cause?.message ?? e.message, { cause: e });
  } finally {
    gpu.dispose();
  }
});
import { compute, storage } from 'vgpu/node';
import { bounce, power, areaPdf, roulette } from './reference';
import probe from './probe.wgsl';
import { camera } from './demo/picture';
it('matches double precision bounce, pdf, power and survival', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    ctx.skip(String(e));
  });
  if (!gpu) return;
  try {
    const data = storage(gpu, 64 * 64);
    const kernel = compute(gpu, probe, { set: { data } });
    kernel.dispatch(1);
    const values = new Float32Array(await data.read());
    for (let i = 0; i < 64; i++) {
      const u: [number, number] = [(i + 0.5) / 64, (((i * 31) % 64) + 0.5) / 64];
      const b = bounce([0.6, 0, 0.8], [0.7, 0.3, 0.1], i >= 32 ? 0.65 : 0, u);
      const expected = [
        ...b.direction,
        b.pdf,
        ...b.weight,
        power(...u),
        ...roulette([0.4, 0.2, 0.1], u[0]),
        areaPdf(4, 1, 2, 1),
      ];
      expected.forEach((value, j) => expect(values[16 * i + j]).toBeCloseTo(value, 4));
      // A normal stays at right angles to the surface that a stretch and a shear moved.
      const [mirror, stretch] = [i % 2 ? -1 : 1, 1 + 3 * u[0]];
      const move = ([x, y, z]: readonly number[]) => [mirror * stretch * x! + u[1] * y!, y!, z!];
      const normal = values.subarray(16 * i + 12, 16 * i + 15);
      const along = (v: number[]) => v.reduce((sum, value, k) => sum + value * normal[k]!, 0);
      expect(Math.hypot(...normal)).toBeCloseTo(1, 5);
      expect(along(move([0, 1, 0]))).toBeCloseTo(0, 5);
      expect(along(move([0.8, 0, -0.6]))).toBeCloseTo(0, 5);
      expect(along(move([0.6, 0, 0.8]))).toBeGreaterThan(0);
    }
    kernel.dispose();
  } finally {
    gpu.dispose();
  }
});
it('compares four lights at equal proposal counts across independent scrambles', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    ctx.skip(String(e));
  });
  if (!gpu) return;
  try {
    const scene = plates(gpu);
    const width = 96,
      height = 54;
    const tr = await createMisPathTracer(gpu, { ...scene, ...camera, size: [width, height], bounces: 1 });
    const stats = [];
    for (const mode of ['light', 'bsdf', 'both'] as const) {
      const runs = [];
      for (let seed = 0; seed < 24; seed++) {
        tr.set({ seed, mode });
        for (let i = 0; i < (mode === 'both' ? 8 : 16); i++) frame(gpu, (f) => tr.encode(f));
        const image = new Float32Array(await tr.output.read());
        expect(image.every(Number.isFinite)).toBe(true);
        runs.push(image);
      }
      let variance = 0,
        mean = 0,
        count = 0;
      const means = runs.map(() => 0);
      for (let y = 20; y < 48; y++)
        for (let x = 9; x < 87; x++) {
          const j = 4 * (y * width + x);
          const l = runs.map((a) => 0.2126 * a[j]! + 0.7152 * a[j + 1]! + 0.0722 * a[j + 2]!);
          l.forEach((v, k) => (means[k] = means[k]! + v));
          const avg = l.reduce((a, b) => a + b) / l.length;
          variance += l.reduce((a, b) => a + (b - avg) ** 2, 0) / (l.length - 1);
          mean += avg;
          count++;
        }
      const se = Math.sqrt(
        means.reduce((s, m) => s + ((m - mean) / count) ** 2, 0) / (runs.length * (runs.length - 1)),
      );
      stats.push({ mode, variance: variance / count, mean: mean / count, se });
    }
    process.stdout.write(JSON.stringify(stats) + '\n');
    expect(stats[2]!.variance).toBeLessThan(stats[1]!.variance);
    expect(stats[2]!.variance).toBeLessThan(stats[0]!.variance);
    expect(stats[2]!.mean).toBeGreaterThan(0);
    for (const a of stats)
      for (const b of stats) expect(Math.abs(a.mean - b.mean)).toBeLessThan(4 * Math.hypot(a.se, b.se));
    tr.dispose();
    scene.dispose();
  } finally {
    gpu.dispose();
  }
});

import accumulation from './passes/accumulate.wgsl';
it('overwrites stale history then averages exactly two samples', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    ctx.skip(String(e));
  });
  if (!gpu) return;
  try {
    const samples = storage(gpu, 16);
    const mean = storage(gpu, 16);
    const kernel = compute(gpu, accumulation, { set: { samples, mean } });
    mean.write(new Float32Array([9, 9, 9, 9]));
    for (const index of [0, 1]) {
      samples.write(new Float32Array([1 + 4 * index, 2, 3, 1]));
      kernel.set({ history: { size: [1, 1], index } });
      kernel.dispatch(1);
      expect([...new Float32Array(await mean.read())]).toEqual([1 + 2 * index, 2, 3, 1]);
    }
    kernel.dispose();
  } finally {
    gpu.dispose();
  }
});
