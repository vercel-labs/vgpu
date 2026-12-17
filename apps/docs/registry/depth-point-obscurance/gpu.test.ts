/** Native mutation results (Apple M5 Max, 2026-12-17), each change applied alone and reverted:
 * Shader change                                    | Failing assertion
 * term: window loses its square                    | fixture mean error 0.019 instead of below 0.0001
 * term: bias added, not subtracted                 | fixture mean error 0.21
 * phase: every pixel uses turn 0                   | fixture mean error 0.0035
 * tap: angle step 2.5 instead of the golden angle  | fixture mean error 0.0012
 * tap: no radial shift                             | fixture mean error 0.00066
 * estimate: tap pixel without the half-pixel centre | fixture mean error 0.0010
 * normal: always the following neighbour           | fixture mean error 0.0016
 * estimate: sky taps counted at depth zero         | fixture mean error 0.0026
 * estimate: taps option ignored                    | checker mean error 0.032 instead of below 0.0001
 * blur: five equal weights                         | fixture mean error 0.00052
 * blur: depth differences ignored                  | fixture mean error 0.0025
 * Unchanged, the fixture's mean error is 3.4e-8 and its largest 1.8e-7.
 */
import { expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';
import { createDepthPointObscurance, depthPointObscuranceCpu } from './depth-point-obscurance';
import checker from './checker.wgsl';
import fixture from './fixture.wgsl';

const fixtureDepth = (x: number, y: number) => (y < 3 ? 0 : x < 17 && y > 21 ? 0.875 : x > 63 && y < 42 ? 1.125 : 1.25 + x / 512);

it('matches the reference on contacts, a tilted plane, silhouettes and sky', async (ctx) => {
  const gpu = await init().catch((err) => {
    if (process.env.VGPU_DOCKER_TEST) throw err;
    return ctx.skip(String(err));
  });
  try {
    const size = [97, 73] as const;
    const depth = target(gpu, { size, format: 'r32float' });
    const cast = effect(gpu, fixture);
    const ao = createDepthPointObscurance(gpu, { size });
    const original = ao.visibility;
    expect(() => ao.resize([0, 2])).toThrow('size');
    expect(ao.visibility).toBe(original);
    const data = Float64Array.from({ length: size[0] * size[1] }, (_, i) => fixtureDepth(i % size[0], Math.floor(i / size[0])));
    for (const radius of [0.49, 1.6]) {
      const options = { radius, bias: 0.0005, strength: 1.7, edge: 0.12 };
      ao.set(options);
      expect(() => ao.set({ strength: 0, bias: -1 })).toThrow('bias');
      frame(gpu, (f) => {
        f.pass(depth, cast);
        ao.encode(f, depth.color);
      });
      const result = await ao.visibility.color.readFloats({ mipLevel: 0, region: 'all' });
      const expected = depthPointObscuranceCpu(data, size, options);
      const errors = expected.map((value, i) => Math.abs(result[i * 2]! - value));
      const mean = errors.reduce((a, b) => a + b, 0) / errors.length;
      console.info({ radius, mean, max: Math.max(...errors), min: Math.min(...expected) });
      expect(Math.min(...expected)).toBeLessThan(0.8);
      expect(mean).toBeLessThan(0.0001);
      expect(Math.max(...errors)).toBeLessThan(0.02);
      for (let i = 0; i < size[0] * 3; i++) expect(result[i * 2]).toBe(1);
      // The second channel carries the depth the visibility belongs to.
      for (const i of [5 * size[0] + 40, 60 * size[0] + 5]) expect(result[i * 2 + 1]).toBeCloseTo(data[i]!, 6);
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

it('reads full-resolution depth for 32 taps more than 64 pixels away', async (ctx) => {
  const gpu = await init().catch((err) => {
    if (process.env.VGPU_DOCKER_TEST) throw err;
    return ctx.skip(String(err));
  });
  try {
    const size = [161, 145] as const;
    const depth = target(gpu, { size, format: 'r32float' });
    const cast = effect(gpu, checker);
    const options = { radius: 1.15, focal: 90, contrast: 1.4, strength: 1.3, taps: 32 };
    const ao = createDepthPointObscurance(gpu, { size, ...options });
    frame(gpu, (f) => {
      f.pass(depth, cast);
      ao.encode(f, depth.color);
    });
    const pixels = await ao.visibility.color.readFloats({ region: 'all', mipLevel: 0 });
    const expected = depthPointObscuranceCpu(
      Float64Array.from({ length: 161 * 145 }, (_, i) => ((Math.floor((i % 161) / 3) + Math.floor(i / 483)) % 2 ? 1 : 1.25)),
      size,
      options,
    );
    const mean = expected.reduce((sum, x, i) => sum + Math.abs(x - pixels[2 * i]!), 0) / expected.length;
    console.info('checker MAE', mean, Math.min(...expected));
    expect(Math.min(...expected)).toBeLessThan(0.7);
    expect(mean).toBeLessThan(0.0001);
    ao.dispose();
  } finally {
    gpu.dispose();
  }
});
