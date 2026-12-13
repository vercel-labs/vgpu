import { expect, it } from 'vitest';
import { tmaDirectionalSpreading, tmaParams, tmaSpectrum } from './reference';

it('recovers the peak density, the shallow taper and directional unit integral', () => {
  const omega = 1.0081736733065412;
  for (const [x, phi] of [[1, 0.5], [1.5, 0.875], [4, 1]] as const) {
    const depth = 9.81 * (x / omega) ** 2;
    const p = tmaParams({ depth });
    // Solve k tanh(kh) = omega²/g independently by bracketing the root.
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (mid * Math.tanh(mid * depth) * 9.81 < omega ** 2) lo = mid;
      else hi = mid;
    }
    const w = (k: number) => Math.sqrt(9.81 * k * Math.tanh(k * depth));
    const derivative = (w(hi + 1e-6) - w(hi - 1e-6)) / 2e-6;
    const density = tmaSpectrum([hi, 0], p) * hi / (derivative * tmaDirectionalSpreading(omega, 0, p));
    expect(density).toBeCloseTo(0.8789284065108055 * phi, 7);
  }
  for (const swell of [0, 0.5, 1]) {
    const p = tmaParams({ swell, direction: 1 });
    let integral = 0;
    for (let i = 0; i < 512; i++) integral += tmaDirectionalSpreading(omega, i * Math.PI / 256, p) * Math.PI / 256;
    expect(integral).toBeCloseTo(1, 7);
  }
  expect(tmaSpectrum([0, 0], tmaParams())).toBe(0);
  expect(() => tmaParams({ fetch: NaN })).toThrow(/fetch/);
});

it('recovers the two asymmetric sides of JONSWAP without relying on the reference width', () => {
  const params = tmaParams({ depth: 5000 });
  // In deep water Phi = 1, k = w²/g and dω/dk = g/(2ω). Undo the Jacobian and spreading.
  for (const [ratio, expected] of [[0.9, 0.36022646044], [1.1, 0.46800267019]] as const) {
    const omega = ratio * 1.0081736733065412;
    const k = omega ** 2 / 9.81;
    const j = tmaSpectrum([k, 0], params) * k * 2 * omega / (9.81 * tmaDirectionalSpreading(omega, 0, params));
    expect(j).toBeCloseTo(expected, 8);
  }
});
