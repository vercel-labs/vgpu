import { expect, it } from 'vitest';
import { frame, init, target, type Frame } from 'vgpu/mock';
import { studioMesh } from './mesh';
import { createStudioTurntable, initial } from './studio-turntable';

it('keeps indices in range, normals unit length and materials flat across triangles', () => {
  const { vertices, indices } = studioMesh();
  expect(vertices.every(Number.isFinite)).toBe(true);
  expect(indices.length % 3).toBe(0);
  expect(indices.every((i) => i < vertices.length / 7)).toBe(true);
  const parts = new Set<number>();
  for (let i = 0; i < vertices.length; i += 7) {
    parts.add(vertices[i + 6]!);
    expect(Math.hypot(...vertices.subarray(i + 3, i + 6))).toBeCloseTo(1, 4);
  }
  expect(parts.size).toBe(5);
  const part = (i: number) => vertices[indices[i]! * 7 + 6];
  expect(indices.every((_, i) => part(i) === part(i - (i % 3)))).toBe(true);
});

it('bakes the room once and then draws only the object and finish passes', async () => {
  const g = await init();
  try {
    const out = target(g, { size: [64, 36] });
    const scene = await createStudioTurntable(g, out);
    function record(encode: (f: Frame) => void) {
      const steps: string[] = [];
      frame(g, (f) => {
        const pass = f.pass.bind(f),
          compute = f.computePass.bind(f);
        f.pass = ((opts, body) => {
          const t = 'target' in opts ? opts.target : opts;
          steps.push(t === out ? 'present' : t.format);
          return pass('target' in opts ? opts : { target: opts }, body);
        }) as Frame['pass'];
        f.computePass = ((opts, body) => {
          steps.push('compute');
          return compute(opts, body);
        }) as Frame['computePass'];
        encode(f);
      });
      return steps;
    }
    expect(record(scene.prepare)).toEqual(['rgba16float', 'compute', 'compute']);
    expect(record((f) => scene.encode(f, out, initial))).toEqual(['rgba16float', 'present']);
    scene.dispose();
  } finally {
    g.dispose();
  }
});
