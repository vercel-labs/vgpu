/**
 * `ltc-area-lights.wgsl` against the CPU twins on the native adapter, through `sample-probe.wgsl`:
 * 128 pseudo-random cases (fixed seed) and the edges per function (lights cut by the horizon, behind the
 * surface, seen from behind, two-sided, the view along the normal, 3 and 8 vertices). Pass when
 * |gpu - cpu| <= 2e-6 + 1e-4 |cpu| for the integrals (sums of acos over up to 9 edges) and
 * 1e-6 + 2e-5 |cpu| otherwise. The uploaded tables are read back and compared with the decoded half
 * floats (exact). The CPU gets the f32-rounded inputs the shader gets. Skipped with a message when no
 * native adapter can be acquired, failed instead in the GPU job of CI. Each run prints the measured
 * error.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { frame, init } from 'vgpu/node';

import {
  createLtcTables,
  ltcDecodeTable,
  ltcEdgeIntegralCpu,
  ltcFrameCpu,
  ltcInverseMatrixCpu,
  ltcPolygonLightCpu,
  ltcRectLightCpu,
  ltcSpecularScaleCpu,
  ltcTableUvCpu,
  type Mat3,
  type Vec3,
} from './ltc-area-lights';
import { LTC_AMPLITUDE_TABLE, LTC_MATRIX_TABLE } from './ltc-tables';
import {
  DEFAULT_CASE,
  MODE_EDGE,
  MODE_FRAME,
  MODE_INVERSE_MATRIX,
  MODE_POLYGON,
  MODE_RECT,
  MODE_SPECULAR_SCALE,
  MODE_TABLE_UV,
  roundedCase,
  runProbe,
  type NodeGpu,
  type ProbeCase,
} from './probe';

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
      context.skip(`native WebGPU adapter unavailable (${unavailable ?? 'init() failed'}): the GPU tests of ltc-area-lights were skipped, not run`);
      return;
    }
    await body(gpu);
  });
}

function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function unit(next: () => number): Vec3 {
  const z = next() * 2 - 1;
  const phi = next() * 2 * Math.PI;
  const r = Math.sqrt(1 - z * z);
  return [r * Math.cos(phi), r * Math.sin(phi), z];
}

const apply = (m: Mat3, v: Vec3): Vec3 => [0, 1, 2].map((r) => m[0][r]! * v[0] + m[1][r]! * v[1] + m[2][r]! * v[2]) as Vec3;

/** A convex polygon of `count` vertices: a regular polygon around `centre` in the plane of u and w. */
function polygon(centre: Vec3, u: Vec3, w: Vec3, count: number, radius: number, flip: boolean): Vec3[] {
  return Array.from({ length: count }, (_, i) => {
    const a = ((flip ? -i : i) * 2 * Math.PI) / count;
    return [0, 1, 2].map((k) => centre[k]! + radius * (Math.cos(a) * u[k]! + Math.sin(a) * w[k]!)) as Vec3;
  });
}

function cases(seed: number): ProbeCase[] {
  const next = random(seed);
  const list = Array.from({ length: 128 }, (): ProbeCase => {
    let normal = unit(next);
    if (normal[1] < 0) normal = [normal[0], -normal[1], normal[2]];
    let view = unit(next);
    if (view[0] * normal[0] + view[1] * normal[1] + view[2] * normal[2] < 0.05) view = normal;
    const centre: Vec3 = [next() * 4 - 2, next() * 3 - 0.5, next() * 4 - 2];
    const u = unit(next);
    const helper = unit(next);
    const w0: Vec3 = [u[1] * helper[2] - u[2] * helper[1], u[2] * helper[0] - u[0] * helper[2], u[0] * helper[1] - u[1] * helper[0]];
    const wl = Math.hypot(...w0);
    const w = w0.map((x) => x / wl) as Vec3;
    const count = 3 + Math.floor(next() * 6);
    return {
      ...DEFAULT_CASE,
      normal,
      view,
      roughness: next() * 1.2 - 0.1,
      nv: next() * 1.2 - 0.1,
      position: [next() - 0.5, 0, next() - 0.5],
      a: unit(next),
      b: unit(next),
      t1: [0.2 + next(), next() * 0.6 - 0.3, next() * 0.6 - 0.3, 0.2 + next()],
      t2: [next(), next() * 0.3, 0, next()],
      twoSided: next() < 0.3 ? 1 : 0,
      count,
      vertices: polygon(centre, u, w, count, 0.3 + next(), next() < 0.5),
    };
  });
  const square: Vec3[] = [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]];
  return [
    ...list,
    { ...DEFAULT_CASE, vertices: square, count: 4 },
    { ...DEFAULT_CASE, vertices: [...square].reverse(), count: 4 },
    { ...DEFAULT_CASE, vertices: [...square].reverse(), count: 4, twoSided: 1 },
    { ...DEFAULT_CASE, vertices: [[-1, 0.5, -1], [1, -0.5, -1], [1, -0.5, 1], [-1, 0.5, 1]], count: 4 },
    { ...DEFAULT_CASE, vertices: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]], count: 4 },
    { ...DEFAULT_CASE, view: [0, 1, 0], vertices: square, count: 4 },
    { ...DEFAULT_CASE, vertices: polygon([0, 1, 0], [1, 0, 0], [0, 0, 1], 8, 0.7, false), count: 8 },
    { ...DEFAULT_CASE, vertices: [[0, 1, -1], [1, 1, 1], [-1, 1, 1]], count: 3, a: [0.3, 0.5, 0.8], b: [0.3, 0.5, 0.8] },
  ];
}

/** Rect cases use vertices[0..2] as centre, halfX, halfY. */
function rect(c: ProbeCase) {
  return ltcRectLightCpu(c.normal, c.view, c.position, ltcInverseMatrixCpu(c.t1), c.vertices[0]!, c.vertices[1]!, c.vertices[2]!, c.twoSided === 1);
}

const one = (x: number): [number, number, number] => [x, 0, 0];

const FUNCTIONS = [
  { name: 'ltcTableUv', mode: MODE_TABLE_UV, channels: 2, absolute: 1e-6, relative: 2e-5, cpu: (c: ProbeCase) => [...ltcTableUvCpu(c.roughness, c.nv), 0] },
  { name: 'ltcInverseMatrix', mode: MODE_INVERSE_MATRIX, channels: 3, absolute: 1e-6, relative: 2e-5, cpu: (c: ProbeCase) => apply(ltcInverseMatrixCpu(c.t1), c.a) },
  { name: 'ltcFrame', mode: MODE_FRAME, channels: 3, absolute: 1e-6, relative: 2e-5, cpu: (c: ProbeCase) => apply(ltcFrameCpu(c.normal, c.view), c.a) },
  {
    name: 'ltcEdgeIntegral',
    mode: MODE_EDGE,
    channels: 3,
    absolute: 2e-6,
    relative: 1e-4,
    cpu: (c: ProbeCase) => {
      const n = (v: Vec3) => v.map((x) => x / Math.hypot(...v)) as Vec3;
      return ltcEdgeIntegralCpu(n(c.a), n(c.b));
    },
  },
  {
    name: 'ltcPolygonLight',
    mode: MODE_POLYGON,
    channels: 1,
    absolute: 2e-6,
    relative: 1e-4,
    cpu: (c: ProbeCase) => one(ltcPolygonLightCpu(c.normal, c.view, c.position, ltcInverseMatrixCpu(c.t1), c.vertices.slice(0, c.count), c.twoSided === 1)),
  },
  { name: 'ltcRectLight', mode: MODE_RECT, channels: 1, absolute: 2e-6, relative: 1e-4, cpu: (c: ProbeCase) => one(rect(c)) },
  { name: 'ltcSpecularScale', mode: MODE_SPECULAR_SCALE, channels: 3, absolute: 1e-6, relative: 2e-5, cpu: (c: ProbeCase) => ltcSpecularScaleCpu(c.t2, c.a) },
] as const;

describe('ltc-area-lights on the GPU', () => {
  for (const fn of FUNCTIONS) {
    gpuTest(`${fn.name}: random inputs and the edges match the CPU twin`, async (g) => {
      // Rect cases: centre, halfX, halfY from the polygon's first vertex and two perpendicular half extents.
      const list = cases(0x9a1 + fn.mode).map((c, i) =>
        fn.mode === MODE_RECT
          ? { ...c, vertices: [c.vertices[0]!, [0.4 + (i % 5) * 0.2, 0, 0] as Vec3, [0, (i % 3) * 0.3 - 0.3, 0.5] as Vec3] }
          : c,
      );
      const results = await runProbe(g, list, fn.mode);
      let worst = 0;
      let use = 0;
      let largest = 0;
      list.forEach((original, i) => {
        const want = fn.cpu(roundedCase(original));
        for (let k = 0; k < fn.channels; k++) {
          const got = results[i]![k]!;
          expect(Number.isFinite(got), `${fn.name} case ${i}`).toBe(true);
          const error = Math.abs(got - want[k]!);
          worst = Math.max(worst, error);
          use = Math.max(use, error / (fn.absolute + fn.relative * Math.abs(want[k]!)));
          largest = Math.max(largest, Math.abs(want[k]!));
        }
      });
      console.info(`[ltc-area-lights gpu] ${fn.name}: worst |gpu - cpu| = ${worst.toExponential(2)}, tolerance use = ${use.toFixed(3)} (${list.length} cases)`);
      expect(use, `${fn.name}: worst error ${worst}`).toBeLessThanOrEqual(1);
      expect(largest, 'a comparison against zeros only proves nothing').toBeGreaterThan(0);
    });
  }

  gpuTest('the uploaded tables equal the decoded half floats', async (g) => {
    const tables = createLtcTables(g);
    try {
      frame(g, () => {});
      for (const [name, texture, base64] of [
        ['matrix', tables.matrix, LTC_MATRIX_TABLE],
        ['amplitude', tables.amplitude, LTC_AMPLITUDE_TABLE],
      ] as const) {
        const got = await texture.readFloats({ mipLevel: 0, region: 'all' });
        const want = ltcDecodeTable(base64);
        let differ = 0;
        want.forEach((x, i) => {
          if (got[i] !== Math.fround(x)) differ++;
        });
        console.info(`[ltc-area-lights gpu] ${name} table: ${differ} of ${want.length} values differ`);
        expect(differ).toBe(0);
      }
    } finally {
      tables.dispose();
    }
  });
});
