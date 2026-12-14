import { expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';
import { createWettingHistory, wettingHistoryCoverage } from './wetting-history';
import probe from './probe.wgsl';

it('matches the maximum over all past elevations and preserves sub-ULP drops', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const input = target(gpu, { size: [40, 1], format: 'rgba16float' });
    const output = target(gpu, { size: [40, 1], format: 'rgba32float' });
    const wet = await createWettingHistory(gpu, input.size, { channel: 1 });
    const draw = effect(gpu, probe);
    expect(() => wet.texture).toThrow(/encode/);
    const history: { height: number; time: number }[] = [];
    let now = 0;
    async function step(height: number, delta: number) {
      now += delta;
      history.push({ height, time: now });
      frame(gpu, f => {
        f.pass({ target: input, clear: [7, height, 0, 0] }, () => {});
        wet.encode(f, input, delta);
        draw.set({ marks: wet.texture });
        f.pass(output, draw);
      });
      const data = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      const peak = (rate: number) => Math.max(...history.map(h => h.height - (now - h.time) * rate));
      const marks = [peak(0.8), peak(0.08)] as const;
      let error = 0;
      // The low bit of the ten-bit half mantissa must survive on both signs.
      expect(data[0]).toBe(1 + 1 / 1024);
      expect(data[1]).toBe(-1 - 1 / 1024);
      expect(data[2]).toBeCloseTo(0.00123 - 1 / 1024, 6);
      expect(data[3]).toBeCloseTo(-0.00123 + 1 / 1024, 6);
      for (let i = 1; i < 40; i++) {
        const cov = wettingHistoryCoverage(marks, (i + 0.5) / 8 - 2, 0.16);
        [...marks, ...cov].forEach((v, c) => { error = Math.max(error, Math.abs(data[i * 4 + c]! - v)); });
      }
      expect(error).toBeLessThan(0.0001);
    }
    await step(-1, 0);
    await step(2, 1);
    const before = wet.texture;
    expect(() => wet.set({ channel: 2, stainRate: 3 })).toThrow(/stainRate/);
    expect(() => wet.resize([0, 2])).toThrow(/size/);
    expect(wet.texture).toBe(before);
    for (let i = 0; i < 16; i++) await step(0, 0.001);
    await step(-1, 0.5);
    await step(1.75, 0.1);
    wet.reset();
    history.length = 0;
    await step(-1.5, 0.2);
    wet.resize([8, 8]);
    expect(() => wet.texture).toThrow(/encode/);
    wet.dispose();
    wet.dispose();
    expect(() => wet.reset()).toThrow(/disposed/);
  } finally {
    gpu.dispose();
  }
});

it('accepts load-only float sources and forgets the old channel before sampling alpha', async ctx => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const wet = await createWettingHistory(gpu, [1, 1]);
    for (const format of ['r16float', 'rg16float', 'rgba16float', 'r32float', 'rg32float', 'rgba32float'] as const) {
      const source = target(gpu, { size: [1, 1], format });
      const value = format.includes('32') ? 1.00123 : 1.5;
      wet.set({ channel: 0 });
      wet.reset();
      const read = async (dt: number) => {
        frame(gpu, f => {
          f.pass({ target: source, clear: [value, 0.5, 0.25, -1.25] }, () => {});
          wet.encode(f, source, dt);
        });
        return wet.texture.color.readFloats({ mipLevel: 0, region: 'all' });
      };
      const data = await read(60);
      expect(data[0]! + data[2]!).toBeCloseTo(value, 5);
      if (format.startsWith('rgba')) {
        wet.set({ channel: 3 });
        expect(() => wet.texture).toThrow(/encode/);
        expect((await read(0))[0]).toBe(-1.25);
      }
      expect(() => frame(gpu, f => wet.encode(f, source, 61))).toThrow(/deltaSeconds/);
    }
    wet.dispose();
  } finally {
    gpu.dispose();
  }
});
