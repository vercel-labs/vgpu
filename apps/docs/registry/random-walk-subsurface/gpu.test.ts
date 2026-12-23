import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compute, init, storage, type Gpu } from 'vgpu/node';
import { subsurfaceMedium, subsurfaceReflectance } from './random-walk-subsurface';
import { slabPhotons } from './reference';
import probe from './probe.wgsl';

describe('the colour mapping', () => {
  it('agrees with photons counted one by one', () => {
    for (const albedo of [0.3, 0.8, 0.95]) {
      const { back, through } = slabPhotons(albedo, 40, 200_000);
      expect(through).toBeLessThan(1e-3);
      expect(Math.abs(subsurfaceReflectance(albedo) - back)).toBeLessThan(0.005);
    }
  });
  it('is black at 0, white at 1 and inverts exactly', () => {
    expect(subsurfaceReflectance(0)).toBeCloseTo(0, 6);
    expect(subsurfaceReflectance(1)).toBeCloseTo(1, 6);
    const colour = [0.05, 0.5, 0.95] as const;
    const medium = subsurfaceMedium({ colour, radius: [1, 2, 4] });
    medium.albedo.forEach((a, i) => expect(subsurfaceReflectance(a)).toBeCloseTo(colour[i]!, 5));
    expect(medium.extinction).toEqual([1, 0.5, 0.25]);
  });
  it('rejects colours and distances it cannot make', () => {
    const radius = [1, 1, 1] as const;
    expect(() => subsurfaceMedium({ colour: [1, 0, 0], radius })).toThrow('colour');
    expect(() => subsurfaceMedium({ colour: [NaN, 0, 0], radius })).toThrow('colour');
    expect(() => subsurfaceMedium({ colour: [0.5, 0.5, 0.5], radius: [1, 0, 1] })).toThrow('radius');
  });
});

describe('the walk on a GPU', () => {
  let gpu: Gpu | undefined;
  beforeAll(async () => {
    gpu = await init().catch(() => undefined);
  });
  afterAll(() => gpu?.dispose());
  const threads = 2048;
  async function walks(extinction: number[], albedo: number[], half: number[], each = 256, anisotropy = 0) {
    const tallies = storage(gpu!, 48 * threads);
    const kernel = compute(gpu!, probe, {
      set: { tallies, probe: { extinction, albedo, half, walks: each, salt: 5, anisotropy } },
    });
    kernel.dispatch(threads / 64);
    const data = new Float32Array(await tallies.read());
    kernel.dispose();
    const mean = new Array<number>(12).fill(0);
    data.forEach((v, i) => (mean[i % 12]! += v / (threads * each)));
    return { near: mean.slice(0, 3), far: mean.slice(4, 7), side: mean.slice(8, 11) };
  }
  it('sends back the exact share of light, with a different distance per channel', async (ctx) => {
    if (!gpu) return ctx.skip('No native adapter');
    for (const albedo of [
      [0.3, 0.6, 0.8],
      [0.9, 0.98, 0.995],
    ]) {
      const { near } = await walks([0.5, 1.5, 4], albedo, [900, 900, 400]);
      near.forEach((v, c) => expect(Math.abs(v - subsurfaceReflectance(albedo[c]!))).toBeLessThan(0.006));
    }
  });
  it('lets the right share through thin and thick slabs', async (ctx) => {
    if (!gpu) return ctx.skip('No native adapter');
    const albedo = [0.8, 0.95, 0.99];
    for (const depth of [0.5, 2, 8]) {
      const { near, far } = await walks([1, 1, 1], albedo, [2000, 2000, depth / 2]);
      albedo.forEach((a, c) => {
        const photons = slabPhotons(a, depth, 300_000);
        expect(Math.abs(near[c]! - photons.back)).toBeLessThan(0.006);
        expect(Math.abs(far[c]! - photons.through)).toBeLessThan(0.006);
      });
    }
  });
  it('turns light by the angle asked for, and keeps the colour close', async (ctx) => {
    if (!gpu) return ctx.skip('No native adapter');
    for (const g of [-0.5, 0.4, 0.8]) {
      const albedo = [0.8, 0.95, 0.99];
      const { near, far } = await walks([1, 1, 1], albedo, [2000, 2000, 1.5], 256, g);
      albedo.forEach((a, c) => {
        const photons = slabPhotons(a, 3, 200_000, g);
        expect(Math.abs(near[c]! - photons.back)).toBeLessThan(0.008);
        expect(Math.abs(far[c]! - photons.through)).toBeLessThan(0.008);
      });
      const colour = [0.3, 0.6, 0.85] as const;
      const medium = subsurfaceMedium({ colour, radius: [1, 1, 1], anisotropy: g });
      const thick = await walks([1, 1, 1], medium.albedo, [4000, 4000, 2000], 256, g);
      colour.forEach((v, c) => expect(Math.abs(thick.near[c]! - v)).toBeLessThan(0.03));
    }
  });
  it('loses no light when nothing absorbs it', async (ctx) => {
    if (!gpu) return ctx.skip('No native adapter');
    const { near, far, side } = await walks([1, 2, 5], [1, 1, 1], [3, 2, 1]);
    near.forEach((v, c) => expect(Math.abs(v + far[c]! + side[c]! - 1)).toBeLessThan(0.01));
  });
});
