import { it, expect } from 'vitest';
import { init, target } from 'vgpu/node';
import { loopBlinnClassify, loopBlinnTriangulate, type LoopBlinnSegment } from './loop-blinn-curves';
import { reference } from './reference';
import { createLoopBlinnFill } from './fill';
const cases: Record<string, LoopBlinnSegment> = {
  serpentine: [
    [0.1, 0.5],
    [0.2, 0.05],
    [0.7, 0.95],
    [0.9, 0.5],
  ],
  loop: [
    [0.3, 0.8],
    [1.2, -0.1],
    [-0.2, -0.1],
    [0.7, 0.8],
  ],
  cusp: [
    [0.2, 0.8],
    [0.8, 0],
    [0.2, 0],
    [0.8, 0.8],
  ],
  quadratic: [
    [0.1, 0.8],
    [0.5, 0.1],
    [0.9, 0.8],
  ],
  line: [
    [0.1, 0.1],
    [0.5, 0.5],
    [0.2, 0.2],
    [0.8, 0.8],
  ],
  point: [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
  ],
};
it('classifies controls, handles degree reduction and rejects gaps', () => {
  for (const [kind, p] of Object.entries(cases)) expect(loopBlinnClassify(p), kind).toBe(kind);
  for (const p of [cases.line, cases.point]) expect(loopBlinnTriangulate([p])).toEqual([]);
  expect(
    loopBlinnClassify([
      [0, 0],
      [1, 1],
      [2, 1],
      [3, 0],
    ]),
  ).toBe('quadratic');
  expect(() => loopBlinnTriangulate([cases.cusp, cases.loop])).toThrow(/gap/);
  expect(() =>
    loopBlinnClassify([
      [0, 0],
      [NaN, 0],
    ]),
  ).toThrow(/segment/);
});
it('fills each class against an 8×8 parametric scan conversion', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    ctx.skip(String(e));
  });
  if (!gpu) return;
  const size = 128;
  try {
    const out = target(gpu, { size: [size, size], format: 'rgba16float' });
    for (const [kind, p] of Object.entries(cases)) {
      const fill = createLoopBlinnFill(gpu, [[p]]);
      fill.shape.draw(out);
      const f = await out.color.readFloats({ mipLevel: 0, region: 'all' });
      const ref = reference([p], size);
      const mae = ref.reduce((s, v, i) => s + Math.abs(f[i * 4] - v), 0) / ref.length;
      console.log({ kind, mae });
      if (kind === 'line' || kind === 'point') {
        expect(f.some((x, i) => i % 4 === 0 && x !== 0)).toBe(false);
      }
      expect.soft(mae, kind).toBeLessThan(0.006);
      fill.dispose();
    }
  } finally {
    gpu.dispose();
  }
});

// Extrapolate a closed cubic into an open one. Its two interior parameters
// corresponding to original t=0,1 must still meet at the known first point.
function extend(p: LoopBlinnSegment, lo: number, hi: number): LoopBlinnSegment {
  function blossom(a: number, b: number, c: number): readonly [number, number] {
    let row = p;
    for (const t of [a, b, c])
      row = row.slice(1).map(([x, y], i) => [row[i][0] * (1 - t) + t * x, row[i][1] * (1 - t) + t * y]);
    return row[0];
  }
  return [blossom(lo, lo, lo), blossom(lo, lo, hi), blossom(lo, hi, hi), blossom(hi, hi, hi)];
}
const closed: LoopBlinnSegment = [
  [0.5, 0.2],
  [1, 0.9],
  [0, 0.9],
  [0.5, 0.2],
];
const crossing = extend(closed, -0.074, 1.113);
const multi: LoopBlinnSegment[] = [[[0.08, 0.82], [0.1, 0.02], [0.95, 0.72], crossing[0]], crossing];
it('splits both branches at the double point even across a second cubic and the fan', () => {
  const vertices = loopBlinnTriangulate(multi);
  const meets = vertices.filter(
    (v) => Math.abs(v.mode) === 3 && Math.hypot(v.position[0] - 0.5, v.position[1] - 0.2) < 1e-8,
  );
  expect(meets.length).toBeGreaterThanOrEqual(3);
});

it('keeps the same filled side across scales for closed and interior loops', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    return ctx.skip(String(e));
  });
  const size = 128,
    scales = [1, 37, 1000, 0.001];
  let seed = 77;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  try {
    const out = target(gpu, { size: [size, size], format: 'rgba16float' });
    // Apply the coordinate scale before triangulation, undo it only on upload.
    async function error(path: LoopBlinnSegment[], ref: Float64Array, scale: number) {
      const scaled = path.map((seg) => seg.map(([x, y]) => [x * scale, y * scale] as const));
      const fill = createLoopBlinnFill(gpu, [scaled], scale);
      try {
        fill.shape.draw(out);
        const pixels = await out.color.readFloats({ mipLevel: 0, region: 'all' });
        let sum = 0;
        for (let i = 0; i < ref.length; i++) sum += Math.abs(ref[i] - pixels[i * 4]);
        return sum / ref.length;
      } finally {
        fill.dispose();
      }
    }
    for (const open of [false, true]) {
      let wrong = 0,
        worst = 0,
        count = 0;
      for (let i = 0; i < (open ? 162 : 200); i++) {
        const origin = [0.32 + random() * 0.36, 0.16 + random() * 0.2] as const;
        const base: LoopBlinnSegment =
          i === 0
            ? closed
            : [
                origin,
                [0.63 + 0.36 * random(), 0.45 + 0.54 * random()],
                [0.01 + 0.36 * random(), 0.45 + 0.54 * random()],
                origin,
              ];
        const path = [open ? extend(base, -0.01 - 0.085 * random(), 1.01 + 0.085 * random()) : base];
        const ref = reference(path, size);
        for (const scale of scales) {
          const mae = await error(path, ref, scale);
          worst = Math.max(worst, mae);
          count++;
          if (!(mae <= 0.01)) wrong++;
        }
      }
      console.log({ open, count, wrong, worst });
      expect.soft(wrong).toBe(0);
    }
    expect(await error(multi, reference(multi, size), 1)).toBeLessThan(0.01);
    const hole = closed.map(([x, y]) => [0.5 + (x - 0.5) * 0.35, 0.52 + (y - 0.52) * 0.35] as const);
    const ring = createLoopBlinnFill(gpu, [[closed], [hole]]);
    try {
      ring.shape.draw(out);
      const pixels = await out.color.readFloats({ mipLevel: 0, region: 'all' });
      const outer = reference([closed], size),
        inner = reference([hole], size);
      expect(
        outer.reduce((sum, value, i) => sum + Math.abs(value - inner[i] - pixels[4 * i]), 0) / outer.length,
      ).toBeLessThan(0.002);
    } finally {
      ring.dispose();
    }
  } finally {
    gpu.dispose();
  }
}, 120000);

it('cuts a convex subarc at the double parameter even if hull checks do not split it', () => {
  const origin = [0.117, 0.774] as const;
  const arc = extend([origin, [0.018, 0.49], [0.103, 0.121], origin], -0.376, 0.315);
  const triangles = loopBlinnTriangulate([[[0.61, 0.44], [0.23, 0.69], [0.7, 0.02], arc[0]], arc]);
  expect(
    triangles.some(
      (v) => v.mode !== 0 && Math.hypot(v.position[0] - origin[0], v.position[1] - origin[1]) < 1e-8,
    ),
  ).toBe(true);
});
