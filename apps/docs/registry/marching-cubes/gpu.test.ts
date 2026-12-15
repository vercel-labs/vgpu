/** Native mutation results (2026-12-15), each change applied alone and reverted:
 * Shader change                 | Failing assertion
 * classify: >= becomes >        | top plane: 0 instead of 36 vertices
 * fraction: constant 0.5        | interpolated position absent from cell 1 crossings
 * emit: ignore scanned offsets  | missing crossing in cell 1 and wrong draw count
 */
import { expect, it } from 'vitest';
import { frame, init, storage } from 'vgpu/node';
import { marchingCubesCases } from './cases';
import { createMarchingCubes } from './marching-cubes';
import { marchingCubesReference } from './reference';

it('compacts all 256 cases across scan blocks, interpolates crossings and resets the draw', async context => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    context.skip(`WebGPU unavailable: ${error}`);
  });
  if (!gpu) return;
  try {
    // Adjacent pairs of x slices encode one mask each. Check the intervening cells too.
    const width = 512;
    const data = new Float32Array(width * 4);
    for (let i = 0; i < data.length; i++) {
      const mask = (i % width) >> 1;
      const bit = 2 * Math.floor(i / width) + i % 2;
      data[i] = mask & (1 << bit) ? 3 + bit : -1 - bit;
    }
    const field = storage(gpu, data.byteLength);
    field.write(data);
    const mesh = await createMarchingCubes(gpu, { size: [width, 2, 2] });
    frame(gpu, f => mesh.encode(f, field));
    const positions = new Float32Array(await mesh.vertices.read());
    let cursor = 0;
    for (let x = 0; x < width - 1; x++) {
      const samples = Array.from({ length: 8 }, (_, i) => data[x + (i & 1) + (i >> 1) * width]!);
      const { points, triangles } = marchingCubesReference(samples, 0);
      const seen = new Set<number>();
      for (let v = 0; v < triangles * 3; v++, cursor++) {
        const p = positions.subarray(cursor * 4, cursor * 4 + 4);
        const index = points.findIndex(q => q.every((c, j) => Math.abs(c + (j === 0 ? x : 0) - p[j]!) < 0.00005));
        expect(index, `cell ${x}, vertex ${v}`).toBeGreaterThanOrEqual(0);
        expect(p[3]).toBe(1);
        seen.add(index);
      }
      expect(seen.size).toBe(points.length);
    }
    expect([...new Uint32Array(await mesh.indirect.read())]).toEqual([cursor, 1, 0, 0]);
    mesh.set({ isoLevel: 20 });
    frame(gpu, f => mesh.encode(f, field));
    expect(new Uint32Array(await mesh.indirect.read())[0]).toBe(0);
    expect(new Float32Array(await field.read())).toEqual(data);
    expect(() => mesh.set({ isoLevel: Infinity })).toThrow(/isoLevel/);
    frame(gpu, f => {
      expect(() => mesh.encode(f, mesh.indirect)).toThrow(/alias/);
      expect(() => mesh.encode(f, storage(gpu, 4))).toThrow(/small/);
    });
    mesh.dispose();
    mesh.dispose();
    expect(() => mesh.set({ isoLevel: 0 })).toThrow(/dispose/);
    await expect(createMarchingCubes(gpu, { size: [1, 2, 3] })).rejects.toThrow(/size/);
  } finally {
    gpu.dispose();
  }
});

it('includes equality and winds a non-cubic plane toward lower density', async context => {
  const gpu = await init().catch(error => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    context.skip(`WebGPU unavailable: ${error}`);
  });
  if (!gpu) return;
  try {
    const mesh = await createMarchingCubes(gpu, { size: [3, 4, 5], isoLevel: 1 });
    const field = storage(gpu, 60 * 4);
    field.write(Float32Array.from({ length: 60 }, (_, i) => Math.floor(i / 12)));
    frame(gpu, f => mesh.encode(f, field));
    expect(new Uint32Array(await mesh.indirect.read())[0]).toBe(36);
    const p = new Float32Array(await mesh.vertices.read());
    for (let i = 0; i < 36 * 4; i += 12) {
      expect([p[i + 2], p[i + 6], p[i + 10]]).toEqual([1, 1, 1]);
      const dx = p[i + 4]! - p[i]!;
      const dy = p[i + 5]! - p[i + 1]!;
      expect(dx * (p[i + 9]! - p[i + 1]!) - dy * (p[i + 8]! - p[i]!)).toBe(-1);
    }
    mesh.set({ isoLevel: 4 });
    frame(gpu, f => mesh.encode(f, field));
    expect(new Uint32Array(await mesh.indirect.read())[0]).toBe(36);
    mesh.dispose();
  } finally {
    gpu.dispose();
  }
});

it('pairs internal diagonals and leaves a boundary segment on a cube face for every crossing', () => {
  const cases = marchingCubesCases();
  for (let mask = 0; mask < 256; mask++) {
    const row = mask * 13;
    const count = cases[row]!;
    const samples = Array.from({ length: 8 }, (_, i) => mask & (1 << i) ? 1 : -1);
    const expected = marchingCubesReference(samples, 0);
    expect(count).toBe(expected.triangles * 3);
    const boundary = new Map<number, number>();
    for (let i = 0; i < count; i++) {
      const a = cases[row + 1 + i]!;
      const b = cases[row + 1 + (i % 3 === 2 ? i - 2 : i + 1)]!;
      expect(a).not.toBe(b);
      expect(samples[a & 7]).not.toBe(samples[a >> 3]);
      if (!boundary.delete(b * 64 + a)) boundary.set(a * 64 + b, a);
    }
    expect(new Set(boundary.values()).size).toBe(expected.points.length);
    expect(boundary.size).toBe(expected.points.length);
    for (const [pair, a] of boundary) {
      const b = pair % 64;
      const corners = [a & 7, a >> 3, b & 7, b >> 3];
      expect([1, 2, 4].some(axis => corners.every(c => (c & axis) === (a & axis)))).toBe(true);
    }
  }
});
