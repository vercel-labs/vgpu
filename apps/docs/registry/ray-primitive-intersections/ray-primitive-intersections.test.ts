/**
 * Tests of the CPU twins (`ray-primitive-intersections.ts`): the contract's worked values, and each test
 * against a second method written differently (the triangle against plane + edge functions, the box
 * against points on its faces, the sphere and plane against their equations). No GPU.
 */
import { describe, expect, it } from 'vitest';

import {
  rayAabbCpu,
  rayAtCpu,
  rayCreate,
  rayInverseDirectionCpu,
  rayPlaneCpu,
  raySphereCpu,
  rayTriangleCpu,
  type Vec3,
} from './ray-primitive-intersections';

function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

describe('worked values of the contract', () => {
  it('triangle: the ray from (-0.5, -0.5, -1) along +z hits at t = 1 with u = v = 0.25', () => {
    const hit = rayTriangleCpu(rayCreate([-0.5, -0.5, -1], [0, 0, 1]), [-1, -1, 0], [1, -1, 0], [-1, 1, 0]);
    expect(hit).toEqual({ hit: true, t: 1, u: 0.25, v: 0.25 });
  });

  it('triangle: two-sided, inclusive on an edge, misses outside and beyond tMax', () => {
    const tri: [Vec3, Vec3, Vec3] = [[-1, -1, 0], [1, -1, 0], [-1, 1, 0]];
    expect(rayTriangleCpu(rayCreate([-0.5, -0.5, 1], [0, 0, -1]), ...tri).hit).toBe(true);
    expect(rayTriangleCpu(rayCreate([0, 0, -1], [0, 0, 1]), ...tri)).toMatchObject({ hit: true, u: 0.5, v: 0.5 });
    expect(rayTriangleCpu(rayCreate([0.5, 0.5, -1], [0, 0, 1]), ...tri).hit).toBe(false);
    expect(rayTriangleCpu(rayCreate([-0.5, -0.5, -1], [0, 0, 1], 0, 0.5), ...tri).hit).toBe(false);
    expect(rayTriangleCpu(rayCreate([-0.5, -0.5, -1], [1, 0, 0]), ...tri).hit).toBe(false);
  });

  it('box [-1, 1]^3 from (-3, 0.5, 0) along +x: near 2, far 4; from inside: near = tMin', () => {
    expect(rayAabbCpu(rayCreate([-3, 0.5, 0], [1, 0, 0]), [-1, -1, -1], [1, 1, 1])).toEqual([2, 4]);
    expect(rayAabbCpu(rayCreate([0, 0, 0], [0, 1, 0]), [-1, -1, -1], [1, 1, 1])).toEqual([0, 1]);
    const [near, far] = rayAabbCpu(rayCreate([-3, 2, 0], [1, 0, 0]), [-1, -1, -1], [1, 1, 1]);
    expect(near).toBeGreaterThan(far);
  });

  it('sphere at 0, radius 1: from (0, 0, -3) along +z t = 2; from (0.6, 0, -3) t = 2.2; from inside the far side', () => {
    expect(raySphereCpu(rayCreate([0, 0, -3], [0, 0, 1]), [0, 0, 0], 1)).toEqual({ hit: true, t: 2, u: 0, v: 0 });
    expect(raySphereCpu(rayCreate([0.6, 0, -3], [0, 0, 1]), [0, 0, 0], 1).t).toBeCloseTo(2.2, 12);
    expect(raySphereCpu(rayCreate([0, 0, 0], [0, 0, 2]), [0, 0, 0], 1).t).toBeCloseTo(0.5, 12);
    expect(raySphereCpu(rayCreate([1.5, 0, -3], [0, 0, 1]), [0, 0, 0], 1).hit).toBe(false);
  });

  it('plane y = 2 from the origin along (0, 1, 1) / sqrt 2: t = 2 sqrt 2 = 2.8284271', () => {
    const s = Math.SQRT1_2;
    expect(rayPlaneCpu(rayCreate([0, 0, 0], [0, s, s]), [0, 1, 0], 2).t).toBeCloseTo(2.8284271, 7);
    expect(rayPlaneCpu(rayCreate([0, 0, 0], [1, 0, 0]), [0, 1, 0], 2).hit).toBe(false);
  });

  it('rayAt; the inverse direction keeps zeros finite', () => {
    expect(rayAtCpu(rayCreate([1, 2, 3], [0, 0, 2]), 1.5)).toEqual([1, 2, 6]);
    const inverse = rayInverseDirectionCpu([0, -0, 4]);
    expect(inverse[0] / 1e30).toBeCloseTo(1, 12);
    expect(inverse[1] / 1e30).toBeCloseTo(1, 12);
    expect(inverse[2]).toBe(0.25);
  });
});

describe('against a second method', () => {
  const next = random(2024);
  const point = (scale = 2): Vec3 => [(next() - 0.5) * scale, (next() - 0.5) * scale, (next() - 0.5) * scale];

  it('triangles: hit and t agree with a plane intersection plus edge functions, away from the edges', () => {
    let hits = 0;
    let compared = 0;
    for (let i = 0; i < 4000; i++) {
      const a = point();
      const b = point();
      const c = point();
      const origin = point(6);
      const direction = sub(point(1), origin);
      const n = cross(sub(b, a), sub(c, a));
      const denom = dot(n, direction);
      if (Math.abs(denom) < 1e-6) continue;
      const t = dot(n, sub(a, origin)) / denom;
      const p: Vec3 = [origin[0] + t * direction[0], origin[1] + t * direction[1], origin[2] + t * direction[2]];
      // Signed areas of the sub-triangles, relative to the whole.
      const area = dot(n, n);
      const wa = dot(cross(sub(b, p), sub(c, p)), n) / area;
      const wb = dot(cross(sub(c, p), sub(a, p)), n) / area;
      const wc = dot(cross(sub(a, p), sub(b, p)), n) / area;
      const margin = Math.min(wa, wb, wc);
      if (Math.abs(margin) < 1e-6 || Math.abs(t) < 1e-6) continue;
      compared++;
      const expectedHit = margin > 0 && t > 0;
      const got = rayTriangleCpu(rayCreate(origin, direction), a, b, c);
      expect(got.hit).toBe(expectedHit);
      if (expectedHit) {
        hits++;
        expect(got.t).toBeCloseTo(t, 6);
        expect(got.u).toBeCloseTo(wb, 6);
        expect(got.v).toBeCloseTo(wc, 6);
      }
    }
    expect(compared).toBeGreaterThan(3000);
    expect(hits).toBeGreaterThan(100);
  });

  it('boxes: the near point lies on a face and inside the box; a miss passes outside every slab', () => {
    let hits = 0;
    for (let i = 0; i < 4000; i++) {
      const lo = point();
      const hi: Vec3 = [lo[0] + next() + 0.1, lo[1] + next() + 0.1, lo[2] + next() + 0.1];
      const origin = point(8);
      const direction = sub(point(1), origin);
      const ray = rayCreate(origin, direction);
      const [near, far] = rayAabbCpu(ray, lo, hi);
      // A dense march along the ray: is any sample inside the box?
      let inside = false;
      for (let s = 0; s <= 4000 && !inside; s++) {
        const p = rayAtCpu(ray, (s / 4000) * 2);
        inside = p.every((x, k) => x >= lo[k]! && x <= hi[k]!);
      }
      if (near <= far) {
        hits++;
        const p = rayAtCpu(ray, near);
        p.forEach((x, k) => {
          expect(x).toBeGreaterThanOrEqual(lo[k]! - 1e-9);
          expect(x).toBeLessThanOrEqual(hi[k]! + 1e-9);
        });
        const onFace = p.some((x, k) => Math.abs(x - lo[k]!) < 1e-9 || Math.abs(x - hi[k]!) < 1e-9);
        expect(onFace || near === 0).toBe(true);
      } else {
        expect(inside).toBe(false);
      }
    }
    expect(hits).toBeGreaterThan(200);
  });

  it('spheres and planes: the hit point satisfies the equation, and the nearest root is returned', () => {
    for (let i = 0; i < 2000; i++) {
      const center = point();
      const radius = 0.2 + next();
      const origin = point(8);
      const direction = sub(point(1), origin);
      const ray = rayCreate(origin, direction);
      const hit = raySphereCpu(ray, center, radius);
      // Analytic roots of |o + t d - c|^2 = r^2 by the textbook formula, for comparison.
      const f = sub(origin, center);
      const A = dot(direction, direction);
      const B = 2 * dot(f, direction);
      const C = dot(f, f) - radius * radius;
      const D = B * B - 4 * A * C;
      const roots = D < 0 ? [] : [(-B - Math.sqrt(D)) / (2 * A), (-B + Math.sqrt(D)) / (2 * A)].filter((t) => t >= 0);
      expect(hit.hit).toBe(roots.length > 0);
      if (hit.hit) {
        expect(hit.t).toBeCloseTo(roots[0]!, 6);
        const p = rayAtCpu(ray, hit.t);
        expect(Math.hypot(...sub(p, center))).toBeCloseTo(radius, 6);
      }
      const n = point();
      const plane = rayPlaneCpu(ray, n, 0.3);
      if (plane.hit) expect(dot(n, rayAtCpu(ray, plane.t))).toBeCloseTo(0.3, 6);
    }
  });
});

describe('validation', () => {
  it('names the argument, and does not modify the ray', () => {
    const ray = rayCreate([0, 0, 0], [0, 0, 1]);
    expect(() => rayTriangleCpu(ray, [0, 0, 0], [1, 0] as unknown as Vec3, [0, 1, 0])).toThrow('rayTriangleCpu: b must be three finite numbers');
    expect(() => raySphereCpu(ray, [0, 0, 0], Number.NaN)).toThrow('raySphereCpu: radius must be a finite number, got NaN.');
    expect(() => rayCreate([0, 0, 0], [0, 0, 1], 2, 1)).toThrow('rayCreate: ray.tMin (2) must not be above ray.tMax (1).');
    expect(() => rayAabbCpu({ ...ray, origin: [0, Number.POSITIVE_INFINITY, 0] }, [0, 0, 0], [1, 1, 1])).toThrow('rayAabbCpu: ray.origin');
    expect(ray).toEqual({ origin: [0, 0, 0], direction: [0, 0, 1], tMin: 0, tMax: 1e30 });
  });
});
