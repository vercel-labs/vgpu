import { it, expect } from 'vitest';
import { momentShadowCpu, momentShadowEncodeCpu } from './reference';
it('distinguishes two layers from a single surface at their mean', () => {
  const mixed = [0.5, 0.5, 0.5, 0.5] as const;
  expect(momentShadowEncodeCpu(0.5)).toEqual([0.5, 0.25, 0.125, 0.0625]);
  expect(momentShadowCpu(mixed, 1)).toBe(0.5);
  expect(momentShadowCpu(mixed, 0)).toBe(1);
  expect(momentShadowCpu(momentShadowEncodeCpu(0.5), 1)).toBeLessThan(0.0001);
  expect(() => momentShadowEncodeCpu(Infinity)).toThrow('z');
  expect(() => momentShadowCpu(mixed, NaN)).toThrow('receiver');
});
