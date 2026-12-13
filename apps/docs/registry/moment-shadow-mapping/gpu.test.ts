import { it, expect } from 'vitest';
import { init, frame, effect, target } from 'vgpu/node';
import {
  createMomentShadowMap,
  momentShadowCpu,
  momentShadowEncodeCpu,
  type MomentShadowVector,
} from './moment-shadow-map';
import lookup from './lookup.wgsl';
import fixture from './fixture.wgsl';
import probe from './probe.wgsl';

function filtered(x: number, y: number): MomentShadowVector {
  const w = [1, 4, 6, 4, 1];
  const result: [number, number, number, number] = [0, 0, 0, 0];
  w.forEach((a, i) =>
    w.forEach((b, j) => {
      const z = x + i >= 17 || y + j >= 17 ? 0.25 : x + i - 2 < 6 ? 0.125 : y + j - 2 < 9 ? 0.5 : 0.875;
      momentShadowEncodeCpu(z).forEach((value, k) => (result[k] = result[k]! + (a * b * value) / 256));
    }),
  );
  return result;
}

it('filters powers across both axes, preserves all mip means and resolves visibility', async (ctx) => {
  const gpu = await init().catch((err) => {
    if (process.env.VGPU_DOCKER_TEST) throw err;
    return ctx.skip(String(err));
  });
  try {
    const input = target(gpu, { size: [16, 16], format: 'rgba16float' });
    const output = target(gpu, { size: [16, 16], format: 'rgba32float' });
    const map = createMomentShadowMap(gpu, { size: 16 });
    const cast = effect(gpu, fixture),
      resolve = effect(gpu, probe, { set: { image: map.moments } });
    frame(gpu, (f) => {
      f.pass(input, cast);
      map.encode(f, input.color);
      f.pass(output, resolve);
    });
    const pixels = await output.color.readFloats({ region: 'all', mipLevel: 0 });
    let worst = 0;
    for (let level = 0; level <= 4; level++) {
      const data = await map.moments.readFloats({ region: 'all', mipLevel: level });
      const scale = 1 << level,
        side = 16 / scale;
      for (let i = 0; i < side * side; i++) {
        const x = (i % side) * scale,
          y = Math.floor(i / side) * scale;
        const values = [0, 0, 0, 0];
        for (let dy = 0; dy < scale; dy++)
          for (let dx = 0; dx < scale; dx++)
            filtered(x + dx, y + dy).forEach((v, k) => (values[k] = values[k]! + v / (scale * scale)));
        values.forEach((v, k) =>
          expect(data[4 * i + k], `mip ${level}, ${x},${y} channel ${k}`).toBeCloseTo(v, 6),
        );
        if (level === 0)
          [0.0625, 0.375, 0.75, 0.9375].forEach((z, k) => {
            const expected = momentShadowCpu(filtered(x, y), z);
            const error = Math.abs(pixels[i * 4 + k]! - expected);
            worst = Math.max(worst, error);
          });
      }
    }
    expect(worst).toBeLessThan(0.002);
    const sample = effect(gpu, lookup, { set: { image: map.moments } });
    frame(gpu, (f) => f.pass(output, sample));
    const result = await output.color.readFloats({ region: 'all', mipLevel: 0 });
    // Lower-left border, half-texel blend at the depth step, and clamped coarsest level.
    const last = await map.moments.readFloats({ region: 'all', mipLevel: 4 });
    for (let k = 0; k < 4; k++) {
      expect(result[k]).toBeCloseTo(filtered(0, 15)[k]!, 6);
      expect(result[4 + k]).toBeCloseTo((filtered(5, 5)[k]! + filtered(6, 5)[k]!) / 2, 6);
      expect(result[8 + k]).toBeCloseTo(last[k]!, 6);
      expect(result[16 + k]).toBeCloseTo(filtered(15, 15)[k]!, 6);
    }
    expect(result[12]).toBeCloseTo(0.5, 6);
    expect(result[13]).toBeCloseTo(0.000001, 7);
    expect(result[14]).toBe(1);
    const original = map.moments;
    expect(() => map.resize(3)).toThrow('size');
    expect(map.moments).toBe(original);
    map.resize(8);
    expect(map.moments.size).toEqual([8, 8]);
    expect(() => frame(gpu, (f) => map.encode(f, input.color))).toThrow('depth');
    map.dispose();
    map.dispose();
    expect(() => map.resize(4)).toThrow('disposed');
  } finally {
    gpu.dispose();
  }
});
