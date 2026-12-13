import { expect, it } from 'vitest';
import { init, compute, storage } from 'vgpu/node';
import { rayCreate, type Vec3 } from '../ray-primitive-intersections/ray-primitive-intersections';
import { buildSahBvh, packSahBvhTriangles } from './sah-bvh';
import { exhaustive } from './reference';
import shader from './probe.wgsl';
import steps from './step-probe.wgsl';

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
    // On the high face of a parallel slab the finite inverse substitutes a zero exit
    // distance unless the box is padded. Integer vertices also exercise inclusive ties.
    const grid: number[] = [];
    const vertices = [];
    for (let y = 0; y <= 10; y++)
      for (let x = 0; x <= 10; x++) {
        vertices.push(rayCreate([x, y, 1], [0, 0, -1]));
        if (x < 10 && y < 10) grid.push(x, y, 0, x + 1, y, 0, x, y + 1, 0, x + 1, y, 0, x + 1, y + 1, 0, x, y + 1, 0);
      }
    for (const coordinates of [
      grid,
      [],
      Array(9).fill(0),
      [...tri, ...tri],
      ...[30, 80, 160].map((n) => Array.from({ length: n * 9 }, random)),
    ]) {
      const batch = coordinates === grid ? vertices : rays;
      const p = new Float32Array(coordinates);
      const indices = Uint32Array.from({ length: p.length / 3 }, (_, i) => i);
      const tree = buildSahBvh(p, indices);
      const nodes = upload(tree.nodes);
      const order = upload(tree.order.length ? tree.order : new Uint32Array(1));
      const inputs = upload(new Float32Array(batch.flatMap((r) => [...r.origin, r.tMin, ...r.direction, r.tMax])));
      const triangles = indices.length ? packSahBvhTriangles(p, indices) : new Float32Array(12);
      const results = storage(gpu, batch.length * 32, 'read-write');
      const kernel = compute(gpu, shader, {
        set: {
          nodes,
          order,
          triangles: upload(triangles),
          rays: inputs,
          results,
        },
      });
      kernel.dispatch(Math.ceil(batch.length / 64));
      const baseline = new Float32Array(await results.read());
      // Reverse vertex storage while preserving triangle order. A loop that mistakes
      // an index for a position or a leaf slot for an original ID must fail.
      const xyz = new Float32Array(Math.max(3, p.length));
      indices.forEach((i) => xyz.set(p.subarray(3 * i, 3 * i + 3), p.length - 3 * i - 3));
      const reversed = indices.map((i) => indices.length - 1 - i);
      const output = storage(gpu, batch.length * 32, 'read-write');
      const stepped = compute(gpu, steps, {
        set: {
          tree: nodes,
          ids: order,
          xyz: upload(xyz),
          indices: upload(reversed.length ? reversed : new Uint32Array(3)),
          rays: inputs,
          results: output,
        },
      });
      stepped.dispatch(Math.ceil(batch.length / 64));
      const actual = new Float32Array(await output.read());
      // Includes closest and first IDs, both node counts, and all hit coordinates.
      expect(actual).toEqual(baseline);
      stepped.dispose();
      batch.forEach((ray, i) => {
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
