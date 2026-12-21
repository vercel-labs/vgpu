import { it, expect } from 'vitest';
import { init, frame, target, type Frame } from 'vgpu/mock';
import { createCity } from './city-at-dusk';
import { district, count, cameraFor, initial } from './district';
import { meta } from './meta';

it('keeps the shared indices, all lot transforms and camera axes finite', () => {
  const { commands, lots, indices, vertices, instances } = district();
  expect(commands.length).toBe(56 * 5);
  expect(lots.length).toBe(instances * 12);
  expect(indices.length).toBe(44520 * 3);
  expect(indices.every((i) => i < vertices.length / 8)).toBe(true);
  for (const array of [lots, vertices]) expect(array.every(Number.isFinite)).toBe(true);
  for (let i = 0; i < vertices.length; i += 8) {
    if (Math.abs(Math.hypot(...vertices.subarray(i + 4, i + 7)) - 1) > 1e-5) throw Error('invalid face normal');
  }
  for (let i = 0; i < 12; i++) {
    expect(commands[i * 5]!).toBeGreaterThan(commands[(i + 12) * 5]!);
    expect(commands[(i + 12) * 5]!).toBeGreaterThan(commands[(i + 24) * 5]!);
  }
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
    function record(culling: boolean, distance = 0, yaw = initial.yaw) {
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
        city.encode(f, out, { ...initial, culling, distance, yaw });
      });
      return list;
    }
    const a = record(true),
      b = record(false);
    for (const passes of [a, b]) {
      expect(passes.at(-1)).toBe('present');
      expect(passes.filter((p) => p === '768x768')).toHaveLength(6);
    }
    expect(a.indexOf('city-bounds')).toBeGreaterThan(0);
    expect(a.indexOf('city-count')).toBeGreaterThan(a.indexOf('depth-pyramid'));
    expect(a[a.indexOf('city-count') + 1]).toBe('320x180');
    expect(b).not.toContain('city-bounds');
    expect(b).not.toContain('depth-pyramid');
    expect(record(true, 1.99)).not.toContain('city-bounds');
    expect(record(true, 2.01)).toContain('city-bounds');
    expect(record(true, 2.01, 0.1)).toContain('city-bounds');
    city.dispose();
  } finally {
    gpu.dispose();
  }
});
