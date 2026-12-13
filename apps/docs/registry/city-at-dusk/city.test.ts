import { it, expect } from 'vitest';
import { init, frame, target, type Frame } from 'vgpu/mock';
import { createCity } from './city-at-dusk';
import { district, count, cameraFor, initial } from './district';
import { meta } from './meta';

it('keeps the shared indices, all lot transforms and camera axes finite', () => {
  const { kit, lots, indices, vertices } = district();
  expect(kit.length).toBe(12 * 32 * 4);
  expect(lots.length).toBe(count * 8);
  expect(indices.length).toBe(144);
  expect(indices.every((i) => i < vertices.length / 4)).toBe(true);
  for (const array of [kit, lots, vertices]) expect(array.every(Number.isFinite)).toBe(true);
  for (let i = 0; i < vertices.length; i += 4) expect(Math.hypot(...vertices.subarray(i + 1, i + 4))).toBe(1);
  for (const yaw of [-Math.PI, 0, Math.PI / 2])
    expect(
      Object.values(cameraFor([390, 844], { ...initial, yaw }).view)
        .flat()
        .every(Number.isFinite)
    ).toBe(true);
});
it('encodes culling before the indirect scene and leaves two same-size shadow maps on both paths', async () => {
  const gpu = await init({ requiredLimits: meta.thumb.requiredLimits });
  try {
    const out = target(gpu, { size: [320, 180], format: 'rgba8unorm' });
    const city = await createCity(gpu, out);
    function record(culling: boolean) {
      const list: string[] = [];
      frame(gpu, (f) => {
        const pass = f.pass.bind(f),
          compute = f.computePass.bind(f);
        f.pass = ((opts, body) => {
          const dest = 'target' in opts ? opts.target : opts;
          list.push(dest === out ? 'present' : dest.size.join('x'));
          return pass('target' in opts ? opts : { target: opts }, body);
        }) as Frame['pass'];
        f.computePass = ((opts, body) => {
          list.push(opts.label ?? 'compute');
          return compute(opts, body);
        }) as Frame['computePass'];
        city.encode(f, out, { ...initial, culling });
      });
      return list;
    }
    const a = record(true),
      b = record(false);
    for (const passes of [a, b]) {
      expect(passes.at(-1)).toBe('present');
      expect(passes.filter((p) => p === '1024x1024')).toHaveLength(6);
    }
    expect(a.indexOf('city-bounds')).toBeGreaterThan(0);
    expect(a.indexOf('city-count')).toBeGreaterThan(a.indexOf('depth-pyramid'));
    expect(a[a.indexOf('city-count') + 1]).toBe('320x180');
    expect(b).not.toContain('city-count');
    city.dispose();
  } finally {
    gpu.dispose();
  }
});
