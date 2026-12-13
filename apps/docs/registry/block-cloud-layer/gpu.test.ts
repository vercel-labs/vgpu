import { it, expect } from 'vitest';
import { frame, init, target, storage, effect } from 'vgpu/node';
import {
  blockCloudLayerCluster as cluster,
  blockCloudLayerPack as pack,
  blockCloudLayerTraceCpu as trace,
  blockCloudLayerLightCpu as light,
} from './block-cloud-layer';
import probe from './probe.wgsl';
const box = { center: [0, 0, -5], halfSize: [2, 1, 1], velocity: [1, 0, 0] } as const;
it('packs three aligned vectors, rejects invalid sizes and keeps parallel boundary hits', () => {
  expect(pack([box])).toEqual(new Float32Array([0, 0, -5, 0, 2, 1, 1, 0, 1, 0, 0, 0]));
  expect(pack(cluster([0, 4, 0])).length).toBe(36);
  expect(trace([box], [0, 0, 0], [0, 0, -1], 2)).toEqual({ hit: true, distance: 4, normal: [0, 0, 1] });
  expect(trace([box], [0, 0, 0], [0, 0, -1], 3).hit).toBe(false);
  expect(() => pack([{ ...box, halfSize: [0, 1, 1] }])).toThrow('halfSize');
  expect(() => cluster([1, 2, 3], [1, -1, 2])).toThrow('size');
  expect(() => trace([box], [1, 2, 3], [0, 0, 0])).toThrow('direction');
});
it('resolves moving overlapping slabs from all six sides, including edges and clipped rays', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    return ctx.skip(String(e));
  });
  try {
    const boxes = [box, { center: [0.5, 0.25, -3], halfSize: [0.5, 0.5, 0.5], velocity: [0, 0.5, 0] }] as const;
    const data = pack(boxes),
      buf = storage(gpu, data.byteLength, 'read');
    buf.write(data);
    const out = target(gpu, { size: [1024, 12], format: 'rgba32float' });
    const view = effect(gpu, probe, { set: { boxes: buf } });
    frame(gpu, (f) => f.pass(out, view));
    const pixels = await out.color.readFloats({ mipLevel: 0, region: 'all' });
    const axes = new Set<string>();
    let error = 0,
      hits = 0;
    for (let face = 0; face < 6; face++)
      for (let i = 0; i < 1024; i++) {
        const axis = face % 3,
          sign = face < 3 ? 1 : -1;
        const o: [number, number, number] = [0, 0, -5],
          d: [number, number, number] = [0, 0, 0];
        o[axis] += sign * 8;
        d[axis] = -sign;
        o[(axis + 1) % 3]! += ((i % 17) - 8) * 0.25;
        o[(axis + 2) % 3]! += ((Math.floor(i / 17) % 13) - 6) * 0.25;
        d[(axis + 1) % 3] = ((i % 3) - 1) * 0.125;
        const h = trace(boxes, o, d, Math.floor(i / 221), i % 5 === 0 ? 5 : 20);
        if (h.hit) {
          axes.add(String(h.normal));
          hits++;
        }
        const tint = h.hit ? light(h.normal, [0, 0.8, 0.6], [0.125, 0.25, 0.5], [1, 1, 0.75]) : [0, 0, 0];
        const expected = [...h.normal, h.distance, ...tint, Number(h.hit)];
        expected.forEach(
          (v, k) =>
            (error = Math.max(
              error,
              Math.abs(v - pixels[4 * (face * 1024 + i) + (k >= 4 ? 4096 * 6 : 0) + (k % 4)]!)
            ))
        );
      }
    console.info({ hits, error, axes: axes.size });
    expect(axes.size).toBe(6);
    expect(error).toBeLessThan(0.00001);
  } finally {
    gpu.dispose();
  }
});
