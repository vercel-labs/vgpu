/**
 * Every test of `ray-primitive-intersections.wgsl` against its CPU twin on the native adapter, through
 * `sample-probe.wgsl`:
 *   (a) the worked values of the contract,
 *   (b) 512 pseudo-random cases per test with a fixed seed (rays from a box of side 8 towards a box of
 *       side 1, shapes in a box of side 2), about half of them hits,
 *   (c) the edges: an edge or vertex of a triangle, a ray parallel to a triangle, a plane or a box face,
 *       axis-aligned rays with zero components, a ray starting inside a sphere or box, tMax cutting a hit.
 * Hit flags must agree, except where the decision is within 1e-4 of its boundary (a barycentric, the
 * range, the discriminant), where f32 and doubles may legitimately differ; those cases are counted and
 * printed. Distances and barycentrics pass when |gpu - cpu| <= 1e-5 + 1e-4 |cpu|. The CPU gets the
 * f32-rounded inputs. Skipped with a message when no native adapter can be acquired, failed instead in
 * the GPU job of CI. Each run prints the measured error.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { init } from 'vgpu/node';

import {
  rayAabbCpu,
  rayAtCpu,
  rayInverseDirectionCpu,
  rayPlaneCpu,
  raySphereCpu,
  rayTriangleCpu,
  type RayHit,
  type Vec3,
} from './ray-primitive-intersections';
import {
  MODE_AABB,
  MODE_AT,
  MODE_INVERSE,
  MODE_PLANE,
  MODE_SPHERE,
  MODE_TRIANGLE,
  roundedCase,
  runProbe,
  type NodeGpu,
  type ProbeCase,
} from './probe';

const ABSOLUTE = 1e-5;
const RELATIVE = 1e-4;
const BOUNDARY = 1e-4;

let gpu: NodeGpu | undefined;
let unavailable: string | undefined;

beforeAll(async () => {
  try {
    gpu = await init();
  } catch (error) {
    unavailable = error instanceof Error ? error.message : String(error);
  }
});

afterAll(() => {
  gpu?.dispose();
});

function gpuTest(name: string, body: (g: NodeGpu) => Promise<void>): void {
  it(name, async (context) => {
    if (!gpu && process.env.VGPU_DOCKER_TEST) {
      // The docker-gpu job of CI sets VGPU_DOCKER_TEST and has an adapter: a missing one is a failure there, not a skip.
      throw new Error(`native WebGPU adapter unavailable in the GPU job (${unavailable ?? 'init() failed'})`);
    }
    if (!gpu) {
      context.skip(`native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the GPU tests of ray-primitive-intersections were skipped, not run`);
      return;
    }
    await body(gpu);
  });
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const pack = (h: RayHit): number[] => [h.t, h.u, h.v, h.hit ? 1 : 0];

/** How far each case's hit decision is from flipping, in the units it is decided in. */
function margin(mode: number, c: ProbeCase): number {
  const { origin: o, direction: d, tMin, tMax } = c.ray;
  const range = (t: number) => Math.min(Math.abs(t - tMin), Math.abs(t - tMax)) / Math.max(1, Math.abs(t));
  if (mode === MODE_TRIANGLE) {
    const e1 = sub(c.b, c.a);
    const e2 = sub(c.c, c.a);
    const p = cross(d, e2);
    const det = dot(e1, p);
    if (det === 0) return Infinity;
    const s = sub(o, c.a);
    const u = dot(s, p) / det;
    const q = cross(s, e1);
    const v = dot(d, q) / det;
    return Math.min(Math.abs(u), Math.abs(v), Math.abs(1 - u - v), range(dot(e2, q) / det));
  }
  if (mode === MODE_AABB) {
    const [near, far] = rayAabbCpu(c.ray, c.a, c.b);
    return Math.abs(far - near) / Math.max(1, Math.abs(near));
  }
  if (mode === MODE_SPHERE) {
    const f = sub(o, c.a);
    const a = dot(d, d);
    const b = dot(f, d);
    const g = sub(f, [(b / a) * d[0], (b / a) * d[1], (b / a) * d[2]]);
    const disc = a * (c.radius * c.radius - dot(g, g));
    const hit = raySphereCpu(c.ray, c.a, c.radius);
    return Math.min(Math.abs(disc) / (a * c.radius * c.radius), hit.hit ? range(hit.t) : Infinity, Math.abs(dot(f, f) - c.radius * c.radius));
  }
  if (mode === MODE_PLANE) {
    const denom = dot(c.a, d);
    if (denom === 0) return Infinity;
    return range((c.offset - dot(c.a, o)) / denom);
  }
  return Infinity;
}

const TESTS = [
  { name: 'rayTriangle', mode: MODE_TRIANGLE, cpu: (c: ProbeCase) => pack(rayTriangleCpu(c.ray, c.a, c.b, c.c)) },
  {
    name: 'rayAabb',
    mode: MODE_AABB,
    cpu: (c: ProbeCase) => {
      const [near, far] = rayAabbCpu(c.ray, c.a, c.b);
      return [near, far, 0, near <= far ? 1 : 0];
    },
  },
  { name: 'raySphere', mode: MODE_SPHERE, cpu: (c: ProbeCase) => pack(raySphereCpu(c.ray, c.a, c.radius)) },
  { name: 'rayPlane', mode: MODE_PLANE, cpu: (c: ProbeCase) => pack(rayPlaneCpu(c.ray, c.a, c.offset)) },
  { name: 'rayAt', mode: MODE_AT, cpu: (c: ProbeCase) => [...rayAtCpu(c.ray, c.radius), 0] },
  { name: 'rayInverseDirection', mode: MODE_INVERSE, cpu: (c: ProbeCase) => [...rayInverseDirectionCpu(c.ray.direction), 0] },
] as const;

function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function randomCases(seed: number, mode: number): ProbeCase[] {
  const next = random(seed);
  const point = (scale: number): Vec3 => [(next() - 0.5) * scale, (next() - 0.5) * scale, (next() - 0.5) * scale];
  return Array.from({ length: 512 }, (): ProbeCase => {
    const origin = point(8);
    const direction = sub(point(1), origin);
    const tMin = next() < 0.2 ? next() * 0.5 : 0;
    const tMax = next() < 0.2 ? 0.5 + next() : 1e30;
    const a = point(2);
    const lo = point(2);
    return {
      ray: { origin, direction, tMin, tMax },
      a: mode === MODE_AABB ? lo : a,
      b: mode === MODE_AABB ? [lo[0] + 0.1 + next(), lo[1] + 0.1 + next(), lo[2] + 0.1 + next()] : point(2),
      c: point(2),
      radius: mode === MODE_AT ? next() * 4 - 1 : 0.2 + next(),
      offset: next() - 0.5,
    };
  });
}

const tri = { a: [-1, -1, 0] as Vec3, b: [1, -1, 0] as Vec3, c: [-1, 1, 0] as Vec3 };
const along = (origin: Vec3, direction: Vec3, tMax = 1e30) => ({ origin, direction, tMin: 0, tMax });
const EDGES: ProbeCase[] = [
  { ray: along([-0.5, -0.5, -1], [0, 0, 1]), ...tri, radius: 1, offset: 0 },
  { ray: along([0, 0, -1], [0, 0, 1]), ...tri, radius: 1, offset: 0 },
  { ray: along([-1, -1, -1], [0, 0, 1]), ...tri, radius: 1, offset: 0 },
  { ray: along([-0.5, -0.5, 0], [1, 0, 0]), ...tri, radius: 1, offset: 0 },
  { ray: along([-0.5, -0.5, -1], [0, 0, 1], 0.5), ...tri, radius: 1, offset: 0 },
  { ray: along([-3, 0.5, 0], [1, 0, 0]), a: [-1, -1, -1], b: [1, 1, 1], c: [0, 0, 0], radius: 1, offset: 0 },
  { ray: along([0, 0, 0], [0, 1, 0]), a: [-1, -1, -1], b: [1, 1, 1], c: [0, 0, 0], radius: 0.5, offset: 0 },
  { ray: along([0, 0, -3], [0, 0, 1]), a: [0, 0, 0], b: [1, 1, 1], c: [0, 0, 0], radius: 1, offset: 0 },
  { ray: along([0.6, 0, -3], [0, 0, 1]), a: [0, 0, 0], b: [1, 1, 1], c: [0, 0, 0], radius: 1, offset: 0 },
  { ray: along([0, 0, 0], [0, 0.7071068, 0.7071068]), a: [0, 1, 0], b: [1, 1, 1], c: [0, 0, 0], radius: 1, offset: 2 },
  { ray: along([0, 0, 0], [1, 0, 0]), a: [0, 1, 0], b: [1, 1, 1], c: [0, 0, 0], radius: 1, offset: 2 },
];

describe('ray-primitive-intersections on the GPU', () => {
  gpuTest('worked values against the hand-computed numbers', async (g) => {
    const [triangle] = await runProbe(g, [EDGES[0]!], MODE_TRIANGLE);
    const [box] = await runProbe(g, [EDGES[5]!], MODE_AABB);
    const [sphere, offCentre] = await runProbe(g, [EDGES[7]!, EDGES[8]!], MODE_SPHERE);
    const [plane] = await runProbe(g, [EDGES[9]!], MODE_PLANE);
    const near = (got: number, want: number) => expect(Math.abs(got - want), `${got} against ${want}`).toBeLessThanOrEqual(2e-6 * Math.max(1, Math.abs(want)));
    [1, 0.25, 0.25, 1].forEach((x, i) => near(triangle![i]!, x));
    [2, 4].forEach((x, i) => near(box![i]!, x));
    near(sphere![0], 2);
    near(offCentre![0], 2.2);
    near(plane![0], 2.8284271);
  });

  gpuTest('rayTriangle includes its edges exactly: u + v = 1, u = 0 and v = 0 in f32 are hits', async (g) => {
    // a = (0, 0, 0), b = (2, 0, 0), c = (0, 2, 0): every number below is exact in f32.
    const edge = { a: [0, 0, 0] as Vec3, b: [2, 0, 0] as Vec3, c: [0, 2, 0] as Vec3, radius: 1, offset: 0 };
    const cases: ProbeCase[] = [
      { ray: along([1, 1, -1], [0, 0, 1]), ...edge }, // on the edge bc: u = v = 0.5
      { ray: along([1, 0, -1], [0, 0, 1]), ...edge }, // on the edge ab: v = 0
      { ray: along([0, 1, -1], [0, 0, 1]), ...edge }, // on the edge ac: u = 0
      { ray: along([2, 0, 1], [0, 0, -1]), ...edge }, // the vertex b, from behind
    ];
    const results = await runProbe(g, cases, MODE_TRIANGLE);
    expect(results.map((r) => r[3])).toEqual([1, 1, 1, 1]);
    expect(results[0]!.slice(0, 3)).toEqual([1, 0.5, 0.5]);
    // And the CPU twin agrees.
    cases.forEach((c) => expect(rayTriangleCpu(c.ray, c.a, c.b, c.c).hit).toBe(true));
  });

  for (const test of TESTS) {
    gpuTest(`${test.name}: random cases and the edges match the CPU twin`, async (g) => {
      for (const [label, cases] of [
        ['random', randomCases(0x4a7 + test.mode, test.mode)],
        ['edges', EDGES],
      ] as const) {
        const results = await runProbe(g, cases, test.mode);
        let worst = 0;
        let use = 0;
        let hits = 0;
        let nearBoundary = 0;
        let flagMismatch = 0;
        cases.forEach((original, i) => {
          const c = roundedCase(original);
          const want = test.cpu(c);
          const got = results[i]!;
          const flagged = test.mode !== MODE_AT && test.mode !== MODE_INVERSE;
          if (flagged && got[3] !== want[3]) {
            if (margin(test.mode, c) < BOUNDARY) nearBoundary++;
            else flagMismatch++;
            return;
          }
          if (flagged && want[3] === 1) hits++;
          for (let k = 0; k < 3; k++) {
            const error = Math.abs(got[k]! - want[k]!);
            if (!Number.isFinite(error)) {
              flagMismatch++;
              continue;
            }
            worst = Math.max(worst, error);
            use = Math.max(use, error / (ABSOLUTE + RELATIVE * Math.abs(want[k]!)));
          }
        });
        console.info(
          `[ray-primitive-intersections gpu] ${test.name} ${label}: worst |gpu - cpu| = ${worst.toExponential(2)}, tolerance use = ${use.toFixed(3)}, hits ${hits} of ${cases.length}, flags differing near a boundary ${nearBoundary}`,
        );
        expect(flagMismatch, `${test.name} ${label}: hit flags differ away from any boundary`).toBe(0);
        expect(use, `${test.name} ${label}: worst error ${worst}`).toBeLessThanOrEqual(1);
        if (label === 'random' && test.mode !== MODE_AT && test.mode !== MODE_INVERSE) expect(hits, 'too few hits to prove anything').toBeGreaterThan(50);
      }
    });
  }
});
