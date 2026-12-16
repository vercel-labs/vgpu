import { expect, it } from 'vitest';
import { effect, frame, init, target } from 'vgpu/node';
import { buildTonalArtMap, tonalArtMapWeightsCpu, tonalArtMapBlendCpu } from './hatching';
import shader from './probe.wgsl';

// Bracket the light value in a seven-stop palette, including bare paper.
const palette = [0, 0.1, 0.35, 0.4, 0.6, 0.72, 0.96];
function reference(tone: number) {
  const x = Math.min(6, Math.max(0, tone * 6));
  const left = Math.min(5, Math.floor(x));
  const f = x - left;
  const weights = Array<number>(7).fill(0);
  weights[left] = 1 - f;
  weights[left + 1] = f;
  return [...weights.slice(1), 1 - ((1 - f) * palette[left]! + f * palette[left + 1]!)];
}

// Native mutation checks (each failed this comparison):
// 6 → 5 stops: wrong ramp; i+1 → i: ink on white; -= → +=: brightness above one.

it('brackets all six tones and implicit white, including the clamped ends, on CPU and GPU', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    return ctx.skip(String(e));
  });
  try {
    const out = target(gpu, { size: [121, 2], format: 'rgba32float' });
    const probe = effect(gpu, shader);
    frame(gpu, (f) => f.pass(out, probe));
    const data = await out.color.readFloats({ mipLevel: 0, region: 'all' });
    for (let i = 0; i < 121; i++) {
      const tone = (i - 12) / 96;
      const w = tonalArtMapWeightsCpu(tone);
      const cpu = [...w, tonalArtMapBlendCpu(w, palette.slice(1))];
      reference(tone).forEach((value, k) => {
        expect(cpu[k]).toBeCloseTo(value, 6);
        expect(data[4 * (i + 121 * Math.floor(k / 4)) + (k % 4)]).toBeCloseTo(value, 6);
      });
    }
  } finally {
    gpu.dispose();
  }
});

it('keeps every mark in darker layers and its centreline at finer resolutions', () => {
  const map = buildTonalArtMap();
  expect(map.map((m) => m.size)).toEqual([256, 128, 64, 32]);
  map.forEach(({ size, layers }, level) => {
    expect(layers).toHaveLength(6);
    layers.forEach((ink, t) => {
      expect(ink).toHaveLength(size * size);
      expect(ink.reduce((a, b) => a + b, 0) / (255 * ink.length)).toBeCloseTo(0.14 * (t + 1), 1);
      if (t) expect(ink.every((v, i) => v >= layers[t - 1]![i]!)).toBe(true);
      if (!level) return;
      const fine = map[level - 1]!.layers[t]!;
      // An opaque core must still cross the same footprint; edges can narrow.
      expect(
        ink.every((v, i) => {
          if (v < 220) return true;
          const j = 4 * size * Math.floor(i / size) + 2 * (i % size);
          return Math.max(fine[j]!, fine[j + 1]!, fine[j + 2 * size]!, fine[j + 2 * size + 1]!) > 90;
        }),
      ).toBe(true);
    });
  });
});
it('repeats a custom build and rejects impossible counts', () => {
  const options = { tones: 2, levels: 1, strokes: 3 };
  const map = buildTonalArtMap(options);
  expect(map).toHaveLength(1);
  expect(map[0]!.layers).toHaveLength(2);
  expect(map).toEqual(buildTonalArtMap(options));
  for (const bad of [{ levels: 0 }, { tones: 7 }, { strokes: 1.5 }])
    expect(() => buildTonalArtMap(bad)).toThrow(RangeError);
});
