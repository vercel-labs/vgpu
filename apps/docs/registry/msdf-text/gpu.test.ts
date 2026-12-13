import { it, expect } from 'vitest';
import { effect, init, target } from 'vgpu/node';
import data from './atlas.json';
import { msdfLayout } from './msdf-text';
import { supersample, coverage } from './reference';
import { createAtlas } from './demo-texture';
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
it('matches unhinted outline coverage at three scales', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    ctx.skip(String(e));
  });
  if (!gpu) return;
  try {
    const resources = createAtlas(gpu);
    const pass = effect(gpu, shader, { set: resources });
    for (const size of [16, 48, 128]) {
      const q = msdfLayout(data, 'A', size)[0];
      const output = target(gpu, { size: [size, size], format: 'rgba32float' });
      pass.set({
        params: {
          bounds: [q.x, q.y + size, q.width, q.height],
          uv: [q.u0, q.v0, q.u1, q.v1],
          span: (size * 5) / 32,
        },
      });
      pass.draw({ target: output });
      const f = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      expect(f[2]).toBeCloseTo(coverage([0.8, 0.2, 0.6], 4), 5);
      expect(f[3]).toBeCloseTo(coverage([0.5, 0.1, 0.25], 2), 5);
      let error = 0;
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) error += Math.abs(supersample(x, y, size) - f[(y * size + x) * 4]);
      const mae = error / (size * size);
      console.log({ size, mae });
      expect(mae).toBeLessThan(0.02);
    }
    pass.dispose();
    resources.atlas.destroy();
  } finally {
    gpu.dispose();
  }
});
