import { expect, it } from 'vitest';
import { frame, init, target, type Frame } from 'vgpu/mock';
import { initial, cameraFor } from './camera';
import { patioMesh } from './mesh';
import { createCourtyard } from './courtyard';

it('decodes complete triangles, floor contacts and finite camera parameters', () => {
  const { vertices, indices } = patioMesh();
  const floats = new Float32Array(vertices);
  const bytes = new Int8Array(vertices);
  const materials = new Set<number>();
  for (let i = 0; i < floats.length; i += 5) {
    if (!floats.subarray(i, i + 4).every(Number.isFinite)) throw new Error('Invalid position or material');
    const id = floats[i + 3]!;
    materials.add(id);

    const normal = bytes.subarray(i * 4 + 16, i * 4 + 19);
    if (Math.abs(Math.hypot(...normal) / 127 - 1) > 0.01) throw new Error('Invalid vertex normal');
  }
  expect(materials.size).toBeGreaterThanOrEqual(20);
  expect(indices.length % 3).toBe(0);
  expect(indices.every((i) => i < vertices.byteLength / 20)).toBe(true);
  // Compatibility mode can choose any provoking vertex for the flat surface ID.
  const material = (corner: number) => floats[indices[corner]! * 5 + 3];
  for (let i = 0; i < indices.length; i += 3) {
    if (material(i) !== material(i + 1) || material(i) !== material(i + 2)) {
      throw new Error(`Mixed materials in triangle ${i / 3}`);
    }
  }
  // Planters and pedestal sit flush; the splayed chair feet intersect the floor slightly.
  for (const id of [2, 4])
    expect(floats.some((x, i) => i % 5 === 3 && x === id && floats[i - 2] === 0)).toBe(true);
  const feet: [number, number][] = [];
  for (let i = 0; i < floats.length; i += 5) {
    if (floats[i + 3] !== 3 || floats[i + 1]! >= -0.001) continue;
    expect(floats[i + 1]).toBeGreaterThan(-0.01);
    const x = floats[i]!;
    const z = floats[i + 2]!;
    if (!feet.some(([a, b]) => Math.hypot(x - a, z - b) < 0.15)) feet.push([x, z]);
  }
  expect(feet).toHaveLength(8);
  for (const hour of [12, 18])
    expect(
      Object.values(cameraFor([390, 844], { ...initial, hour }))
        .flat()
        .every(Number.isFinite),
    ).toBe(true);
});
it('orders light, geometry and visibility before presentation and skips optional passes', async () => {
  const g = await init();
  try {
    const out = target(g, { size: [64, 36], format: 'rgba8unorm' });
    const scene = await createCourtyard(g, out);
    function record(moments: boolean, ao: 'Off' | 'Only') {
      const list: string[] = [];
      frame(g, (f) => {
        const pass = f.pass.bind(f);
        const compute = f.computePass.bind(f);
        f.pass = ((opts, body) => {
          const t = 'target' in opts ? opts.target : opts;
          list.push(t === out ? 'present' : t.size.join('x'));
          return pass('target' in opts ? opts : { target: opts }, body);
        }) as Frame['pass'];
        f.computePass = ((opts, body) => {
          list.push('compute');
          return compute(opts, body);
        }) as Frame['computePass'];
        scene.encode(f, out, { ...initial, moments, ao });
      });
      return list;
    }
    record(false, 'Off');
    const direct = record(false, 'Off');
    expect(direct).toEqual(['2048x2048', '128x72', '128x72', '128x72', 'present']);
    expect(direct.at(-1)).toBe('present');
    const full = record(true, 'Only');
    expect(direct[0]).toBe('2048x2048');
    expect(full[0]).toBe('1024x1024');
    expect(full.slice(1, 13)).toEqual(Array(12).fill('compute'));
    expect(full[13]).toBe(direct[1]);
    expect(full).toHaveLength(24);
    expect(full.at(-1)).toBe('present');
    scene.dispose();
  } finally {
    g.dispose();
  }
});
