import { it, expect } from 'vitest';
import { init, target } from 'vgpu/node';
import { loopBlinnClassify, loopBlinnTriangulate, type LoopBlinnSegment } from './loop-blinn-curves';
import { reference } from './reference';
import { createFill } from './fill';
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
      const fill = createFill(gpu, [[p]]);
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
