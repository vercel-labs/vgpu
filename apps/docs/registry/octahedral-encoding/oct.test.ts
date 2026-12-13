import { expect, it } from 'vitest';
import { octEncode, octEncodePrecise, octDecode, octWrap } from './octahedral-encoding';

it('matches the survey mean and peak angular errors in degrees', () => {
  const count = 200000;
  for (const [bits, mean, peak, preciseMean, precisePeak] of [
    [8, 0.33709, 0.94424, 0.31485, 0.63575],
    [12, 0.02091, 0.05874, 0.01953, 0.03928],
  ] as const) {
    const q = 2 ** (bits - 1) - 1;
    const stats = [{ sum: 0, max: 0 }, { sum: 0, max: 0 }];
    for (let i = 0; i < count; i++) {
      const z = (2 * i + 1) / count - 1;
      const r = Math.sqrt(1 - z * z);
      const a = i * Math.PI * (3 - Math.sqrt(5));
      const n = [r * Math.cos(a), r * Math.sin(a), z] as const;
      const [x, y] = octEncode(n);
      const fast = [Math.round(x * q) / q, Math.round(y * q) / q] as const;
      [fast, octEncodePrecise(n, bits)].forEach((p, j) => {
        const v = octDecode(p);
        const degrees = 360 / Math.PI * Math.asin(Math.hypot(n[0] - v[0], n[1] - v[1], z - v[2]) / 2);
        stats[j]!.max = Math.max(stats[j]!.max, degrees);
        stats[j]!.sum += degrees;
      });
    }
    stats.forEach(({ sum, max }, j) => {
      console.log({ bits, precise: !!j, mean: sum / count, max });
      expect(Math.abs(sum / count / (j ? preciseMean : mean) - 1)).toBeLessThan(0.01);
      expect(Math.abs(max / (j ? precisePeak : peak) - 1)).toBeLessThan(0.05);
    });
  }
});

it('joins every edge including corners and handles poles', () => {
  expect(octEncode([0, 0, -1])).toEqual([1, 1]);
  expect(octDecode(octEncode([0, 0, 0]))).toEqual([0, 0, 1]);
  expect(() => octEncodePrecise([1, 0, 0], 7)).toThrow(/bits/);
  expect(() => octWrap([Infinity, 0])).toThrow(/p/);
  for (const sign of [-1, 1]) for (const vertical of [true, false]) for (let i = -100; i <= 100; i++) {
    const at = (r: number) => octDecode(octWrap(vertical ? [r * sign, i / 100] : [i / 100, r * sign]));
    const b = at(1.000001);
    expect(Math.hypot(...at(0.999999).map((x, k) => x - b[k]!))).toBeLessThan(0.00001);
  }
});
