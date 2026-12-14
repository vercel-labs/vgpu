import { expect, it } from 'vitest';
import { frame, init, target, type Target, type Frame } from 'vgpu/mock';
import { geometry, pose } from './pose';
import { createUndertow } from './undertow';
it('decodes the rig and closes a moving clip without a boundary jump', () => {
  const { vertices, indices } = geometry();
  expect(indices.length).toBeGreaterThan(10000);
  expect(vertices.every(Number.isFinite)).toBe(true);
  expect(indices.every((i) => i < vertices.length / 16)).toBe(true);
  for (let i = 0; i < vertices.length; i += 16) {
    expect(vertices.subarray(i + 8, i + 12).every((x) => x >= 0 && x < 42)).toBe(true);
    expect(vertices.subarray(i + 12, i + 16).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
  }
  for (let t = 0; t <= 96; t++) expect(pose(t / 16).every(Number.isFinite)).toBe(true);
  expect(pose(0)).toEqual(pose(6));
  expect(pose(1)).not.toEqual(pose(0));
  expect(pose(5.99999).every((v, i) => Math.abs(v - pose(0)[i]) < 0.001)).toBe(true);
});
it('draws light depth, reef and water in order after warming the sky tables', async () => {
  const gpu = await init();
  try {
    const output = target(gpu, { size: [128, 72] });
    const scene = await createUndertow(gpu, output.size);
    frame(gpu, (f) => scene.encode(f, output, 0));
    const passes: Target[] = [];
    frame(gpu, (f) => {
      const pass = f.pass.bind(f);
      f.pass = ((input: Target | { target: Target; clear?: boolean }, body: Parameters<Frame['pass']>[1]) => {
        if ('target' in input) {
          expect(input.clear).toBe(false);
          passes.push(input.target);
        } else passes.push(input);
        pass(input as Target, body);
      }) as Frame['pass'];
      scene.encode(f, output, 0);
    });
    expect(passes).toHaveLength(3);
    [...scene.images, output].forEach((p, i) => expect(passes[i]).toBe(p));
    scene.dispose();
  } finally {
    gpu.dispose();
  }
});
