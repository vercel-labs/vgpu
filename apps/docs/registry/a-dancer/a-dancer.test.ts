import { expect, it } from 'vitest';
import { frame, init, target, type Target, type Frame } from 'vgpu/mock';
import { geometry, pose } from './pose';
import { createDancer } from './a-dancer';
it('decodes the rig and closes a moving clip without a boundary jump', () => {
  const { vertices, indices } = geometry();
  expect(indices.length).toBeGreaterThan(10000);
  expect(vertices.every(Number.isFinite)).toBe(true);
  expect(indices.every((i) => i < vertices.length / 16)).toBe(true);
  for (let i = 0; i < vertices.length; i += 16) {
    expect(vertices.subarray(i + 8, i + 12).every((x) => x >= 0 && x < 8)).toBe(true);
    expect(vertices.subarray(i + 12, i + 16).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
  }
  for (let t = 0; t <= 64; t++) expect(pose(t / 16).every(Number.isFinite)).toBe(true);
  expect(pose(0)).toEqual(pose(4));
  expect(pose(1)).not.toEqual(pose(0));
  expect(pose(3.99999).every((v, i) => Math.abs(v - pose(0)[i]) < 0.001)).toBe(true);
});
it('projects the silhouette, shades the figure, composites the floor, then overlays type without clearing', async () => {
  const gpu = await init();
  try {
    const output = target(gpu, { size: [128, 72] });
    const scene = createDancer(gpu, output.size);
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
    expect(passes).toHaveLength(4);
    [...scene.images, output, output].forEach((p, i) => expect(passes[i]).toBe(p));
    scene.dispose();
  } finally {
    gpu.dispose();
  }
});
