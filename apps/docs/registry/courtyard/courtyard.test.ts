import { expect, it } from 'vitest';
import { frame, init, target, type Frame } from 'vgpu/mock';
import { initial, cameraFor } from './camera';
import { patioMesh } from './mesh';
import { createCourtyard } from './courtyard';

it('decodes complete triangles, floor contacts and finite camera parameters', () => {
  const { vertices, indices } = patioMesh();
  expect(vertices.every(Number.isFinite)).toBe(true);
  expect(indices.length % 3).toBe(0);
  expect(indices.every((i) => i < vertices.length / 4)).toBe(true);
  // Compatibility mode can choose any provoking vertex for the flat surface ID.
  const material = (corner: number) => vertices[indices[corner]! * 4 + 3];
  for (let i = 0; i < indices.length; i += 3) {
    if (material(i) !== material(i + 1) || material(i) !== material(i + 2)) {
      throw new Error(`Mixed materials in triangle ${i / 3}`);
    }
  }
  for (const id of [2, 9])
    expect(vertices.some((x, i) => i % 4 === 3 && x === id && vertices[i - 2] === 0)).toBe(true);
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
          list.push(t === out ? 'present' : (t.color.label ?? t.format));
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
    expect(direct).toHaveLength(3);
    expect(direct.at(-1)).toBe('present');
    const full = record(true, 'Only');
    expect(full[0]).toBe(direct[0]);
    expect(full.slice(1, 13)).toEqual(Array(12).fill('compute'));
    expect(full[13]).toBe(direct[1]);
    expect(full).toHaveLength(21);
    expect(full.at(-1)).toBe('present');
    scene.dispose();
  } finally {
    g.dispose();
  }
});
