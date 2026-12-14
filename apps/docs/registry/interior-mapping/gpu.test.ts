import { meta } from './meta';
import { interiorMappingSlopeCpu as project, interiorMappingSampleCpu as sample } from './interior-mapping';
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
    // Four contiguous result planes. Tile each one so the full 7,803-ray
    // sweep fits adapters with a 4,096-pixel texture dimension limit.
    const width = 867,
      height = 9,
      count = width * height;
    const out = target(gpu, { size: [width, 4 * height], format: 'rgba32float' });
    const shader = effect(gpu, probe);
    frame(gpu, (f) => f.pass(out, shader));
    const data = await out.color.readFloats({ mipLevel: 0, region: 'all' });
    let error = 0;
    const faces = new Set<number>();
    for (let i = 0; i < count; i++) {
      const entry = [(i % 9) / 8, (Math.floor(i / 9) % 9) / 8] as const;
      const slope = [((i % 17) - 8) / 4, ((Math.floor(i / 17) % 17) - 8) / 4] as const;
      const depth = [0.5, 1, 2][Math.floor(i / 2601) % 3]!;
      const h = hit(entry, slope, depth),
        l = layer(entry, slope, depth * 0.5, depth);
      faces.add(h.face);
      const ray = [2, -1, (i % 7) - 3] as const;
      const slopeUV = project(ray, [0, 0, 1], [0, 1, 0], [-1, 0, 0], [2, 4]);
      const coord = sample([1, 0.5], [0.5, 0.125], [0.25, 0.5], i % 4);
      const rows = [[...h.position, h.face], [...h.uv, ...l.uv], [Number(l.visible)], [...slopeUV, ...coord]];
      rows.forEach((row, y) =>
        row.forEach((v, k) => (error = Math.max(error, Math.abs(data[(i + y * count) * 4 + k]! - v))))
      );
    }
    console.info({ error, faces: faces.size });
    expect(faces.size).toBe(5);
    expect(error).toBeLessThan(1e-5);
  } finally {
    gpu.dispose();
  }
});

it('records both facade claim distinctions', () => {
  const screen = meta.screening.patents.map((p) => p.searched + ' ' + p.result).join(' ');
  expect(screen).toMatch(/US10380790B2.*EP3238179B1.*cutout/);
  expect(screen).toMatch(/US12293452B2.*joining rooms/);
});
it('projects a rotated opening and straddles cell and wall boundaries', () => {
  expect(project([2, -1, 3], [0, 0, 1], [0, 1, 0], [-1, 0, 0], [2, 4])).toEqual([0.75, -0.125]);
  expect(() => project([0, 0, 1], [1, 0, 0], [0, 1, 0], [0, 0, 1], [2, 4])).toThrow('ray');
  const taps = [0, 1, 2, 3].map((i) => sample([1, 0.5], [0.25, 0], [0, 0.25], i));
  expect(taps.map(([x]) => Math.floor(x))).toEqual([0, 1, 1, 0]);
  expect(taps.map(([x, y]) => hit([x - 0.5, y], [0.5, 0]).face)).toEqual([0, 2, 2, 0]);
});
