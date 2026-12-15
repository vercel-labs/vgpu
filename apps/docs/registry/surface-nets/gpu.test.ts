/** Native mutation checks (each failed the reference comparison before restoration):
 * | Mutation | Observed vs expected |
 * | --- | --- |
 * | Accept a solid cube | 1 vertex vs 0 |
 * | Skip the cell clamp | 3.5 vs 3.0 |
 * | Disable relaxation | 0.5 vs 0.99977 |
 * | Reverse the first edge | [3,2,0] vs [3,1,0] |
 */
import { expect, it } from 'vitest';
import { frame, init, storage, type StorageBuffer } from 'vgpu/node';
import { surfaceNetsCpu } from './reference';
import { createSurfaceNets } from './surface-nets';

it('one inside sample gives eight centres, six outward quads and a constrained first sweep', () => {
  const mask = new Uint32Array(27);
  mask[13] = 1;
  const cube = surfaceNetsCpu(mask, [3, 3, 3], 0);
  expect(cube.positions).toHaveLength(32);
  expect(cube.indices).toHaveLength(36);
  expect(cube.indices.slice(0, 6)).toEqual([3, 1, 0, 3, 0, 2]);
  expect(surfaceNetsCpu(mask, [3, 3, 3], 1).positions[0]).toBeCloseTo(5 / 6);
});

it('native positions, active counts and oriented triangles match the lattice reference', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    ctx.skip(String(error));
  });
  if (!gpu) return;
  try {
    await expect(createSurfaceNets(gpu, { size: [1, 2, 2] })).rejects.toThrow(/size/);
    for (const size of [
      [2, 2, 2],
      [3, 3, 3],
      [11, 8, 6],
    ] as const) {
      const n = size[0] * size[1] * size[2];
      const mask = storage(gpu, n * 4, 'read-write');
      const net = await createSurfaceNets(gpu, { size });
      try {
        expect(() => net.set({ iterations: -1 })).toThrow(/iterations/);
        expect(() => frame(gpu, (f) => net.encode(f, net.vertexCount))).toThrow(/mask/);
        let seed = 17;
        for (const pattern of ['centre', 'plane', 'random', 'checker', 'full', 'empty']) {
          const data = Uint32Array.from({ length: n }, (_, i) => {
            const x = i % size[0],
              y = Math.floor(i / size[0]) % size[1],
              z = Math.floor(i / (size[0] * size[1]));
            if (pattern === 'centre') return +(i === Math.floor(n / 2));
            if (pattern === 'plane') return x < 2 ? 9 : 0;
            if (pattern === 'random') return +((seed = (seed * 16807) % 2147483647) < 4e8);
            if (pattern === 'checker') return (x + y + z) % 2;
            return +(pattern === 'full');
          });
          mask.write(data);
          for (const iterations of [4, 0, 1]) {
            const expected = surfaceNetsCpu(data, size, iterations);
            net.set({ iterations });
            frame(gpu, (f) => net.encode(f, mask));
            await gpu.settled();
            expect(new Uint32Array(await net.vertexCount.read())[0]).toBe(expected.positions.length / 4);
            expect(new Uint32Array(await net.indexCount.read())[0]).toBe(expected.indices.length);
            const positions = new Float32Array(await net.positions.read());
            expected.positions.forEach((v, i) => expect(positions[i]).toBeCloseTo(v, 4));
            expect([...new Uint32Array(await net.indices.read()).slice(0, expected.indices.length)]).toEqual(
              expected.indices,
            );
          }
          expect(new Uint32Array(await mask.read())).toEqual(data);
        }
      } finally {
        net.dispose();
        net.dispose();
        (mask as StorageBuffer & { destroy?: () => void }).destroy?.();
      }
      expect(() => net.set({ iterations: 2 })).toThrow(/disposed/);
    }
  } finally {
    gpu.dispose();
  }
}, 30000);
