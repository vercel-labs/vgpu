import { expect, it } from 'vitest';
import { parallaxTrace, parallaxVisibility } from './parallax-occlusion-mapping';

it('solves a tilted plane exactly between samples, counts valley reads and bounds grazing rays', () => {
  const view = [0.6, 0, 0.8] as const;
  for (const steps of [16, 32]) {
    const hit = parallaxTrace(view, 0.1, steps, steps, ([x]) => 0.6 + x);
    expect(hit.depth).toBeCloseTo(0.4 / 0.925, 12);
    expect(parallaxTrace(view, 0.1, steps, steps, () => 0).samples).toBe(steps + 1);
    expect(parallaxTrace(view, 0.1, steps, steps, () => 0.6).offset[0]).toBeCloseTo(-0.03, 12);
  }
  expect(parallaxTrace([1, 0, 0.001], 0.1, 4, 32, () => 0).offset[0]).toBe(-2);
  expect(parallaxVisibility(view, 0.6, 0.1, 2, () => 0.95)).toBeCloseTo(0.5);
  expect(parallaxVisibility([0, 0, -1], 0.6, 0.1, 2, () => 0)).toBe(0);
  expect(() => parallaxTrace(view, 1, 1, 1, () => NaN)).toThrow(/height/);
});

// Find the first root independently on a dense mesh, then bisect its bracket.
function firstDepth(u: number, v: number, slope: number) {
  const gap = (t: number) => 0.5 - t - 0.35 * Math.sin((u - slope * t) * 21) * Math.cos(v * 14);
  let lo = 0;
  let hi = 1 / 4096;
  while (gap(hi) > 0) {
    lo = hi;
    hi += 1 / 4096;
  }
  for (let i = 0; i < 36; i++) {
    const mid = (lo + hi) / 2;
    if (gap(mid) > 0) lo = mid;
    else hi = mid;
  }
  return hi;
}

it('bounds missed crossings against dense bracketing and bisection, including grazing views', () => {
  for (const z of [0.36, 0.15, 0.06]) {
    const x = Math.sqrt(1 - z * z);
    const counts = [8, 16, 32, 64];
    const misses = counts.map(() => 0);
    const peaks = counts.map(() => 0);
    for (let i = 0; i < 4096; i++) {
      const u = (i % 64 + 0.5) / 64;
      const v = (Math.floor(i / 64) + 0.5) / 64;
      const exact = firstDepth(u, v, 0.1 * x / z);
      counts.forEach((n, j) => {
        const hit = parallaxTrace([x, 0, z], 0.1, n, n, ([s]) => 0.5 + 0.35 * Math.sin((u + s) * 21) * Math.cos(v * 14));
        const error = Math.abs(hit.depth - exact);
        if (error > 0.05) misses[j]!++;
        peaks[j] = Math.max(peaks[j]!, error);
      });
    }
    process.stdout.write(JSON.stringify({ z, counts, misses, peaks }) + '\n');
    const limits = z === 0.36 ? [0.005, 0.001, 0.0001, 0.0001] : z === 0.15 ? [0.09, 0.02, 0.006, 0.003] : [0.56, 0.23, 0.065, 0.016];
    if (z === 0.36) expect(peaks[2]).toBeLessThan(0.02);
    misses.forEach((count, i) => expect(count / 4096).toBeLessThan(limits[i]!));
  }
});
