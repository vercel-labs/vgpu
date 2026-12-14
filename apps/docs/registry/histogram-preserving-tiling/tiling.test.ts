import { expect, it } from 'vitest';
import { tilingPrepare, tilingSample } from './histogram-preserving-tiling';

it('round trips constant heights and rejects invalid shapes without writes', () => {
  const bytes = new Uint8Array(8).fill(73);
  const t = tilingPrepare(bytes, 2, 4);
  expect(t.gaussian.every(g => g === 128)).toBe(true);
  expect(tilingSample(t, 2, [-2.3, 1])).toBeCloseTo(73 / 255, 10);
  expect(() => tilingPrepare(bytes, 0, 4)).toThrow(/width/);
  expect(() => tilingPrepare(bytes, 2, 2)).toThrow(/input/);
  expect(() => tilingSample(t, 2, [Infinity, 0])).toThrow(/uv/);
  expect(bytes.every(g => g === 73)).toBe(true);
});
