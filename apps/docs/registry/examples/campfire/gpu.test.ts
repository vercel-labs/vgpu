import { frame, init, target } from 'vgpu/node';
import { expect, it } from 'vitest';
import { campfireModel } from './model';
import { createCampfire } from './scene';

it('rebuilds a closed model from the stored vertices', () => {
  const { vertices, indices, props } = campfireModel();
  const count = vertices.length / 16;
  expect(indices.length % 3).toBe(0);
  expect(Math.max(...Array.from({ length: 200 }, (_, i) => indices[Math.floor((i / 200) * indices.length)]!))).toBeLessThan(count);
  expect(props.logs).toHaveLength(8);
  expect(props.stoneCount).toBeGreaterThan(10);
  // Every edge of a closed surface borders two triangles, once in each direction.
  const edges = new Map<string, number>();
  for (let i = 0; i < indices.length; i += 3) for (let k = 0; k < 3; k++) {
    const key = `${indices[i + k]},${indices[i + ((k + 1) % 3)]}`;
    edges.set(key, (edges.get(key) ?? 0) + 1);
  }
  let single = 0;
  for (const key of edges.keys()) if (!edges.has(key.split(',').reverse().join(','))) single++;
  // Only the tiny rings that close each end of a log are open.
  expect(single / edges.size).toBeLessThan(0.02);
});

it('draws the fire in the same place at any size', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const output = target(gpu, { size: [161, 91], format: 'rgba8unorm' });
    const middle: number[] = [];
    for (const fireScale of [1, 0.4]) {
      const scene = await createCampfire(gpu, output, { cell: 0.04, fireScale });
      for (let i = 0; i < 36; i++) frame(gpu, (f) => { scene.step(f, 1 / 60); if (i === 35) scene.encode(f, output, 1); });
      const pixels = await output.color.read({ mipLevel: 0, region: 'all' });
      let weight = 0, sum = 0;
      for (let y = 0; y < 60; y++) for (let x = 0; x < 161; x++) {
        const w = Math.max(0, pixels[4 * (y * 161 + x)]! - 150);
        weight += w;
        sum += w * x;
      }
      expect(weight).toBeGreaterThan(5000);
      middle.push(sum / weight);
      scene.dispose();
    }
    expect(Math.abs(middle[0]! - middle[1]!)).toBeLessThan(2);
    expect(Math.abs(middle[0]! - 80)).toBeLessThan(12);
  } finally {
    gpu.dispose();
  }
}, 120_000);

it('burns, lights the ground around it and goes dark without fuel', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
  try {
    const output = target(gpu, { size: [160, 90], format: 'rgba8unorm' });
    const scene = await createCampfire(gpu, output, { cell: 0.04 });
    const picture = async (steps: number) => {
      for (let i = 0; i < steps; i++) frame(gpu, (f) => { scene.step(f, 1 / 60); if (i === steps - 1) scene.encode(f, output, i / 60); });
      const pixels = await output.color.read({ mipLevel: 0, region: 'all' });
      const mean = (x0: number, y0: number, x1: number, y1: number) => {
        const sum = [0, 0, 0];
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (const c of [0, 1, 2]) sum[c]! += pixels[4 * (y * 160 + x) + c]!;
        return sum.map((v) => v / ((x1 - x0) * (y1 - y0)));
      };
      return { flame: mean(68, 40, 90, 66), ground: mean(20, 66, 45, 80), sky: mean(4, 4, 30, 20) };
    };
    const lit = await picture(70);
    expect(lit.flame[0]).toBeGreaterThan(170);
    expect(lit.flame[0]).toBeGreaterThan(1.5 * lit.flame[2]!);
    expect(lit.ground[0]).toBeGreaterThan(2 * lit.ground[2]!);
    expect(lit.sky[2]).toBeGreaterThan(lit.sky[0]!);
    scene.set({ fuel: 0 });
    const dark = await picture(90);
    expect(dark.flame[0]).toBeLessThan(0.75 * lit.flame[0]!);
    expect(dark.ground[0]).toBeLessThan(0.4 * lit.ground[0]!);
    scene.dispose();
  } finally {
    gpu.dispose();
  }
}, 120_000);
