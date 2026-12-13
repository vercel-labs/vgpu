import { it, expect } from 'vitest';
import { frame, init, target, effect } from 'vgpu/node';
import { interiorMappingHitCpu as hit, interiorMappingLayerCpu as layer } from './interior-mapping';
import probe from './probe.wgsl';

it('uses back then x at ties and clips a layer on the first wall', () => {
  expect(hit([0.25, 0.5], [0.5, 0]).position).toEqual([0.75, 0.5, 1]);
  expect(hit([0.25, 0.5], [-0.5, 0])).toEqual({ face: 1, position: [0, 0.5, 0.5], uv: [0.5, 0.5] });
  expect(layer([0.25, 0.5], [-0.5, 0], 0.25)).toEqual({ uv: [0.125, 0.5], visible: true });
  expect(layer([0.25, 0.5], [-0.5, 0], 0.5).visible).toBe(false);
  expect(hit([0.5, 0.5], [0.5, 0.5]).face).toBe(0);
  expect(hit([0.5, 0.5], [1, 1]).face).toBe(2);
  expect(hit([1, 1], [0, 0]).face).toBe(0);
  expect(() => hit([0.2, 2], [0, 0])).toThrow('entry');
  expect(() => hit([0, 0], [NaN, 1])).toThrow('slope');
  expect(() => hit([0, 0], [1, 1], 0)).toThrow('depth');
  expect(() => layer([0, 0], [0, 1], 2)).toThrow('layer');
});

it('matches every wall, texture coordinate and clipped layer on the native adapter', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    return ctx.skip(String(e));
  });
  try {
    const width = 4096;
    const out = target(gpu, { size: [width, 3], format: 'rgba32float' });
    const shader = effect(gpu, probe);
    frame(gpu, (f) => f.pass(out, shader));
    const data = await out.color.readFloats({ mipLevel: 0, region: 'all' });
    let error = 0;
    const faces = new Set<number>();
    for (let i = 0; i < width; i++) {
      const entry = [(i % 9) / 8, (Math.floor(i / 9) % 9) / 8] as const;
      const slope = [((i % 17) - 8) / 4, ((Math.floor(i / 17) % 17) - 8) / 4] as const;
      const depth = [0.5, 1, 2][i % 3]!;
      const h = hit(entry, slope, depth),
        l = layer(entry, slope, depth * 0.5, depth);
      faces.add(h.face);
      const rows = [[...h.position, h.face], [...h.uv, ...l.uv], [Number(l.visible)]];
      rows.forEach((row, y) =>
        row.forEach((v, k) => (error = Math.max(error, Math.abs(data[(i + y * width) * 4 + k]! - v))))
      );
    }
    console.info({ error, faces: faces.size });
    expect(faces.size).toBe(5);
    expect(error).toBeLessThan(1e-5);
  } finally {
    gpu.dispose();
  }
});
