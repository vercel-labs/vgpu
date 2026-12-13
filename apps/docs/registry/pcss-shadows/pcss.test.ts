import { expect, it } from 'vitest';
import { pcfShadowCpu, pcssRadiusCpu, pcssShadowCpu, pcssUniform } from './pcss';
const options = pcssUniform({ near: 2, width: 8, lightRadius: 0.5, bias: 0 });
it('converts parallel-plane radii to UV and counts only lit comparisons', () => {
  expect(pcssRadiusCpu(6, 2, options)).toBe(0.125);
  expect(pcssRadiusCpu(6, 3, options)).toBe(0.0625);
  let n = 0;
  expect(pcfShadowCpu(() => (n++ < 8 ? 3 : 4), [0.5, 0.5], 4, 0.125)).toBe(0.75);
  expect(pcssShadowCpu(() => 4, [0, 0], 4, options)).toBe(1);
});
it('rejects invalid fields without mutating the input', () => {
  for (const [key, value] of Object.entries({ near: 0, width: Infinity, bias: -1, lightRadius: NaN })) {
    const input = Object.freeze({ [key]: value });
    expect(() => pcssUniform(input)).toThrow(key);
  }
});

it('keeps a 12.003 m receiver lit when its half-float map rounded down to 12', () => {
  const options = pcssUniform();
  expect(pcssShadowCpu(() => 12, [0.5, 0.5], 12.003, options)).toBe(1);
  expect(pcssShadowCpu(() => 11.98, [0.5, 0.5], 12.003, options)).toBe(0);
});
