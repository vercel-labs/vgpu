import { expect, it } from 'vitest';
import { sdfOperatorsSphere, sdfOperatorsBox, sdfOperatorsTorus, type SdfOperatorsPoint } from '../sdf-operators/sdf-operators';
import { sphereTracingCpu, sphereTracingNormalCpu } from './sphere-tracing';
const o = { near: 0, far: 8, epsilon: 1e-6, cone: 0, relaxation: 1, maxSteps: 256 };
const dir: SdfOperatorsPoint = [0, 0, -1];
const sphere = (p: SdfOperatorsPoint) => sdfOperatorsSphere(p, 1);
it('hits a sphere, slab and outer torus circle at the analytic entry', () => {
  for (const relaxation of [1, 1.45]) {
    let worst = 0,
      total = 0;
    for (let i = 0; i < 100; i++) {
      const x = i / 100;
      const check = (field: (p: SdfOperatorsPoint) => number, t: number) => {
        const h = sphereTracingCpu([x, 0, 3], dir, { ...o, relaxation }, field);
        expect(h.hit).toBe(true);
        total += h.steps;
        worst = Math.max(worst, Math.abs(t - h.t));
      };
      check(sphere, 3 - Math.sqrt(1 - x * x));
      check((p) => sdfOperatorsBox(p, [1, 1, 0.75]), 2.25);
      check((p) => sdfOperatorsTorus(p, 1, 0.25), 3 - Math.sqrt(1.5625 - x * x));
    }
    console.log({ relaxation, worst, total });
    expect(worst).toBeLessThan(8e-6);
  }
});
it('rolls back even if a speculative sample cleared the opposite face', () => {
  const slab = (p: SdfOperatorsPoint) => Math.abs(p[2]) - 0.01;
  expect(sphereTracingCpu([0, 0, 3], dir, { ...o, relaxation: 1.5 }, slab).t).toBeCloseTo(2.99, 6);
  expect(sphereTracingCpu([0, 0, 3], dir, { ...o, relaxation: 1.5 }, sphere)).toEqual({
    t: 2,
    steps: 3,
    hit: true,
  });
  expect(sphereTracingCpu([0, 0, 0], dir, o, sphere).t).toBe(1);
  expect(sphereTracingCpu([0, 0, 3], dir, { ...o, far: 1 }, sphere).hit).toBe(false);
  expect(sphereTracingCpu([0, 0, 3], dir, { ...o, maxSteps: 1 }, sphere).hit).toBe(false);
  expect(sphereTracingCpu([2, 0, 3], dir, o, sphere).hit).toBe(false);
});
it('reduces work on grazing rays and resolves a subpixel gap only with a footprint', () => {
  const march = (relaxation: number, cone = 0, x = 0.999) =>
    sphereTracingCpu([x, 0, 3], dir, { ...o, near: 2.5, relaxation, cone }, sphere);
  const a = march(1),
    b = march(1.25);
  expect(march(1.5).steps).toBe(a.steps + 1);
  console.log('grazing', a, b);
  expect(b.steps).toBeLessThan(a.steps);
  expect(b.hit).toBe(true);
  expect(march(1, 0, 1.002).hit).toBe(false);
  expect(march(1, 0.002, 1.002).hit).toBe(true);
  expect(sphereTracingNormalCpu([0, 0, 1], 0.001, sphere)[2]).toBeCloseTo(1);
  expect(() => march(2)).toThrow('relaxation');
});

it('keeps the smaller residual when the refinement ray recedes or approaches', () => {
  // At z=1.125 the first point is inside the tolerance. Moving out doubles
  // the distance to the surface, while moving in reaches the root exactly.
  const settings = { ...o, epsilon: 0.15, maxSteps: 2 };
  expect(sphereTracingCpu([0, 0, 1.125], [0, 0, 1], settings, sphere)).toEqual({ t: 0, steps: 2, hit: true });
  expect(sphereTracingCpu([0, 0, 1.125], dir, settings, sphere)).toEqual({ t: 0.125, steps: 2, hit: true });
});
