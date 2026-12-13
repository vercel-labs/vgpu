import { it, expect } from 'vitest';
import { effect, init, target } from 'vgpu/node';
import data from './atlas.json';
import { msdfLayout, msdfMeasure } from './msdf-text';
import { edgeCoverage, coverage } from './reference';
import { msdfAtlasTexture } from './atlas-texture';
import shader from './probe.wgsl';

it('advances, kerns and starts a fresh line without carrying the previous pair', () => {
  const [a, b, c] = msdfLayout(
    { ...data, kerning: [{ unicode1: 65, unicode2: 65, advance: -0.1 }] },
    'AA\n A',
  );
  expect(b.x - a.x).toBeCloseTo(16 * (0.718 - 0.1));
  expect(c.x - a.x).toBeCloseTo(16 * data.glyphs[0].advance);
  expect(c.y - a.y).toBeCloseTo(16 * 1.24);
  expect(() => msdfLayout(data, 'a')).toThrow(/unicode/);
  expect(() => msdfLayout(data, 'A', NaN)).toThrow(/size/);
  expect(() =>
    msdfLayout({ ...data, glyphs: [{ ...data.glyphs[33], atlasBounds: undefined }] }, 'A'),
  ).toThrow(/atlasBounds/);
});
it('measures CRLF lines with trailing spaces and reports unsupported origins', () => {
  expect(msdfMeasure(data, 'A \r\nA\r', 10)).toEqual([
    0.718 * 10 + data.glyphs[0].advance * 10,
    0.718 * 10,
    0,
  ]);
  expect(() => msdfLayout({ ...data, atlas: { ...data.atlas, yOrigin: 'bottom' } }, 'A')).toThrow(/yOrigin/);
});
it('matches straight and curved contours in a one-pixel edge band', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    ctx.skip(String(e));
  });
  if (!gpu) return;
  try {
    const resources = msdfAtlasTexture(gpu, data);
    const pass = effect(gpu, shader, { set: resources });
    for (const glyph of ['A', 'O'])
      for (const size of [8, 12, 16, 48, 128]) {
        const q = msdfLayout(data, glyph, size)[0];
        const output = target(gpu, { size: [size, size], format: 'rgba32float' });
        pass.set({
          params: {
            bounds: [q.x, q.y + size, q.width, q.height],
            uv: [q.u0, q.v0, q.u1, q.v1],
            span: data.atlas.distanceRange,
          },
        });
        pass.draw({ target: output });
        const f = await output.color.readFloats({ mipLevel: 0, region: 'all' });
        expect(f[2]).toBeCloseTo(coverage([0.8, 0.2, 0.6], 4), 5);
        expect(f[3]).toBeCloseTo(coverage([0.5, 0.1, 0.25], 2), 5);
        expect(f[1]).toBeCloseTo((size * 5) / 32, 3);
        const edges = edgeCoverage(glyph, size);
        expect(edges.size).toBeGreaterThan(size);
        const errors = Array.from(edges, ([index, alpha]) => Math.abs(alpha - f[4 * index]));
        const mae = errors.reduce((a, b) => a + b, 0) / errors.length,
          peak = Math.max(...errors);
        console.log(glyph, size, edges.size, mae, peak);
        expect.soft(mae).toBeLessThan(size < 16 ? 0.045 : 0.032);
        expect.soft(peak).toBeLessThan(glyph === 'A' ? 0.31 : 0.21);
      }
    // Compare a projective UV map against the exact local Jacobian. The finite
    // differences across a fragment quad deviate slightly from that derivative.
    const probe = target(gpu, { size: [32, 2], format: 'rgba32float' });
    pass.set({ params: { bounds: [0, 0, 1, 1], uv: [0, 0, 1, 1], span: 5 } });
    pass.draw({ target: probe });
    const spans = await probe.color.readFloats({ mipLevel: 0, region: 'all' });
    for (const x of [0, 10, 30]) {
      const z = 1 + 0.01 * (x + 0.5);
      const expected =
        2.5 *
        (1 / Math.hypot((0.6 - 0.004) / (z * z), 0.8 / z) +
          1 / Math.hypot((-0.8 - 0.003) / (z * z), 0.6 / z));
      expect(Math.abs(spans[4 * x] - expected)).toBeLessThan(0.08);
    }
    pass.dispose();
    resources.atlas.destroy();
  } finally {
    gpu.dispose();
  }
});
