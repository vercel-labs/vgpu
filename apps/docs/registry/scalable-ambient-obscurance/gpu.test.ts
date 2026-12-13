import checker from './checker.wgsl';
import reduce from './passes/reduce.wgsl';
import { it, expect } from 'vitest';
import { init, frame, target, effect } from 'vgpu/node';
import { scalableAmbientCpu, createScalableAmbientObscurance } from './scalable-ambient-obscurance';
import fixture from './fixture.wgsl';

it('matches reconstructed contacts, tilted plane, silhouettes and sky across odd pyramid levels', async (ctx) => {
  const gpu = await init().catch((err) => {
    if (process.env.VGPU_DOCKER_TEST) throw err;
    return ctx.skip(String(err));
  });
  try {
    const size = [97, 73] as const;
    const depth = target(gpu, { size, format: 'r32float' });
    const cast = effect(gpu, fixture);
    const ao = createScalableAmbientObscurance(gpu, { size });
    const original = ao.visibility;
    expect(() => ao.resize([0, 2])).toThrow('size');
    expect(ao.visibility).toBe(original);
    const data = Float64Array.from({ length: size[0] * size[1] }, (_, i) => {
      const x = i % size[0],
        y = Math.floor(i / size[0]);
      return y < 3 ? 0 : x < 17 && y > 21 ? 0.875 : x > 63 && y < 42 ? 1.125 : 1.25 + x / 512;
    });
    for (const radius of [0.49, 1.6]) {
      const options = { radius, bias: 0.0005, strength: 0.28, edge: 0.12 };
      ao.set(options);
      expect(() => ao.set({ strength: 0, bias: -1 })).toThrow('bias');
      frame(gpu, (f) => {
        f.pass(depth, cast);
        ao.encode(f, depth.color);
      });
      const result = await ao.visibility.color.readFloats({ mipLevel: 0, region: 'all' });
      const expected = scalableAmbientCpu(data, size, options);
      const errors = expected.map((value, i) => Math.abs(result[i * 2]! - value));
      const mean = errors.reduce((a, b) => a + b, 0) / errors.length;
      console.info({ radius, mean, max: Math.max(...errors), min: Math.min(...expected) });
      expect(Math.min(...expected)).toBeLessThan(0.95);
      expect(mean).toBeLessThan(0.0015);
      expect(Math.max(...errors)).toBeLessThan(0.02);
      for (let i = 0; i < size[0] * 3; i++) expect(result[i * 2]).toBe(1);
    }
    ao.resize([5, 7]);
    expect(ao.visibility.size).toEqual([5, 7]);
    expect(() => frame(gpu, (f) => ao.encode(f, depth.color))).toThrow('depth');
    ao.dispose();
    ao.dispose();
    expect(() => ao.set({})).toThrow('disposed');
  } finally {
    gpu.dispose();
  }
});

it('selects the rotated child rather than the diagonal on an odd grid', async (ctx) => {
  const gpu = await init().catch((err) => {
    if (process.env.VGPU_DOCKER_TEST) throw err;
    return ctx.skip(String(err));
  });
  try {
    const depth = target(gpu, { size: [13, 9], format: 'r32float' });
    const cast = effect(gpu, fixture);
    const reduced = target(gpu, { size: [7, 5], format: 'r32float' });
    const pass = effect(gpu, reduce, { set: { source: depth } });
    frame(gpu, (f) => {
      f.pass(depth, cast);
      f.pass(reduced, pass);
    });
    const pixels = await reduced.color.readFloats({ mipLevel: 0, region: 'all' });
    for (let i = 0; i < 35; i++) {
      const x = i % 7,
        y = Math.floor(i / 7);
      const childX = Math.min(12, 2 * x + 1 - (y % 2));
      const childY = 2 * y + 1 - (x % 2);
      expect(pixels[i]).toBe(childY < 3 ? 0 : 1.25 + childX / 512);
    }
  } finally {
    gpu.dispose();
  }
});

it('uses the depth pyramid for a checker with taps beyond 64 pixels', async (ctx) => {
  const gpu = await init().catch((err) => {
    if (process.env.VGPU_DOCKER_TEST) throw err;
    return ctx.skip(String(err));
  });
  try {
    const size = [161, 145] as const;
    const depth = target(gpu, { size, format: 'r32float' });
    const cast = effect(gpu, checker);
    const options = { radius: 1.15, focal: 90, contrast: 1.4, strength: 0.27 };
    const ao = createScalableAmbientObscurance(gpu, { size, ...options });
    frame(gpu, (f) => {
      f.pass(depth, cast);
      ao.encode(f, depth.color);
    });
    const pixels = await ao.visibility.color.readFloats({ region: 'all', mipLevel: 0 });
    const expected = scalableAmbientCpu(
      Float64Array.from({ length: 161 * 145 }, (_, i) =>
        (Math.floor((i % 161) / 3) + Math.floor(i / 483)) % 2 ? 1 : 1.25,
      ),
      size,
      options,
    );
    const mean = expected.reduce((sum, x, i) => sum + Math.abs(x - pixels[2 * i]!), 0) / expected.length;
    console.info('checker MAE', mean);
    expect(mean).toBeLessThan(0.0014);
    ao.dispose();
  } finally {
    gpu.dispose();
  }
});
