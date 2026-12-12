import { expect, it } from 'vitest';
import { init, compute, storage } from 'vgpu/node';
import { rayCreate, type Vec3 } from '../ray-primitive-intersections/ray-primitive-intersections';
import { buildSahBvh } from './sah-bvh';
import { exhaustive } from './reference';
import shader from './probe.wgsl';

it('closest and any agree with exhaustive rays, including flat, empty and degenerate scenes', async (context) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    context.skip(String(error));
  });
  if (!gpu) return;
  let seed = 172;
  const random = () => Math.fround((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 31 - 1);
  const point = (): Vec3 => [random(), random(), random()];
  const rays = [
    rayCreate([0.25, 0.25, 2], [0, 0, -1], 2, 2),
    rayCreate([0.25, 0.25, 2], [0, 0, -1], 0, 2),
    rayCreate([0.25, 0.25, 2], [0, 0, -1], 0, 1),
    rayCreate([0, 0, 2], [0, 0, -1]),
    rayCreate([1, 1, 1], [0, 1, 0]),
    ...Array.from({ length: 512 }, () => rayCreate(point(), point())),
  ];
  const upload = (data: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>) => {
    const buffer = storage(gpu, data.byteLength, 'read');
    buffer.write(data);
    return buffer;
  };
  try {
    const tri = [0, 0, 0, 1, 0, 0, 0, 1, 0];
    for (const coordinates of [
      [],
      Array(9).fill(0),
      [...tri, ...tri],
      ...[30, 80, 160].map((n) => Array.from({ length: n * 9 }, random)),
    ]) {
      const p = new Float32Array(coordinates);
      const indices = Uint32Array.from({ length: p.length / 3 }, (_, i) => i);
      const tree = buildSahBvh(p, indices);
      const triangles = new Float32Array(Math.max(12, indices.length * 4));
      indices.forEach((i) => triangles.set(p.subarray(i * 3, i * 3 + 3), i * 4));
      const results = storage(gpu, rays.length * 32, 'read-write');
      const kernel = compute(gpu, shader, {
        set: {
          nodes: upload(tree.nodes),
          order: upload(tree.order.length ? tree.order : new Uint32Array(1)),
          triangles: upload(triangles),
          rays: upload(new Float32Array(rays.flatMap((r) => [...r.origin, r.tMin, ...r.direction, r.tMax]))),
          results,
        },
      });
      kernel.dispatch(Math.ceil(rays.length / 64));
      const actual = new Float32Array(await results.read());
      rays.forEach((ray, i) => {
        const expected = exhaustive(ray, p, indices);
        expect(actual[8 * i + 3]).toBe(expected.id + 1);
        expect(actual[8 * i + 4]).toBe(Number(expected.id >= 0));
        if (expected.id >= 0)
          [expected.t, expected.u, expected.v].forEach((v, k) =>
            expect(Math.abs(actual[8 * i + k]! - v)).toBeLessThan(1e-5 + Math.abs(v) * 1e-4),
          );
      });
      kernel.dispose();
    }
  } finally {
    gpu.dispose();
  }
});
