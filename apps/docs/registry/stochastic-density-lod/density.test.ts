import { expect, it } from 'vitest';
import { stochasticDensityKeepCpu } from './stochastic-density-lod';
import { columns, compact, count, near, far } from './demo/field';

it('keeps both endpoints exact, including a collapsed or reversed range', () => {
  for (const id of [0, 1, 0xffff_ffff]) {
    for (const far of [2, 4, 12]) {
      expect(stochasticDensityKeepCpu(id, 4, 4, far)).toBe(1);
      expect(stochasticDensityKeepCpu(id, Math.max(5, far), 4, far)).toBe(0);
    }
  }
});

it('thins approximately half the coverage at midpoint, monotonically and gradually per id', () => {
  let total = 0;
  for (let id = 0; id < 4096; id++) {
    total += stochasticDensityKeepCpu(id, 8, 4, 12);
    let previous = 1;
    for (let i = 1; i <= 64; i++) {
      const value = stochasticDensityKeepCpu(id, 4 + i / 8, 4, 12);
      if (value > previous || previous - value > 0.188) throw new Error(`jump at ${id}, ${i}`);
      previous = value;
    }
  }
  expect(total / 4096).toBeCloseTo(0.5, 1);
});

it('hard cuts at the midpoint of each fade and keeps stable IDs as the camera moves', () => {
  const data = new Float32Array(count);
  const draw = (camera: number, mode: 'Full' | 'Cut' | 'Fade') => {
    const n = compact(data, camera, mode);
    return new Set(data.subarray(0, n));
  };
  const full = draw(0, 'Full');
  const cut = draw(0, 'Cut');
  const fade = draw(0, 'Fade');
  expect(full.size).toBe(count);
  expect(cut.size).toBeGreaterThan(0);
  expect(cut.size).toBeLessThan(fade.size);
  expect(fade.size).toBeLessThan(count);
  for (const id of full) {
    const w = stochasticDensityKeepCpu(id, 2.5 + Math.floor(id / columns) * 0.4, near, far);
    if (cut.has(id) !== w > 0.5 || fade.has(id) !== w > 0) throw new Error(`wrong mode for ${id}`);
  }
  const closer = draw(8, 'Fade');
  expect([...closer].some((id) => !fade.has(id))).toBe(true);
  expect(closer.has(0)).toBe(false);
  expect(draw(0, 'Fade')).toEqual(fade);
});
