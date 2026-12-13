import { init, frame, storage, type Gpu } from 'vgpu/node';
import { expect, it } from 'vitest';
import { buildSahBvh, packSahBvhTriangles } from '../sah-bvh/sah-bvh';
import {
  sobolOwenHashCombineCpu as combine,
  sobolOwen2dCpu,
  sobolOwen4dCpu,
} from '../owen-scrambled-sobol/owen-scrambled-sobol';
import { misMaterialRecord } from './materials';
import { createMisPathTracer, type MisPathTracer } from './mis-path-tracer';
import { power } from './reference';

type V = [number, number, number];
const white: V = [1, 1, 1];
const front: V = [0, 0, 1];
const tilted: V = [0.6, 0, 0.8];
const lamp = misMaterialRecord(white, 0, front, front, front, white);
function scene(gpu: Gpu, xyz: number[], records: Float32Array[], lights: number) {
  const p = new Float32Array(xyz),
    indices = Uint32Array.from({ length: p.length / 3 }, (_, i) => i);
  const { nodes, order } = buildSahBvh(p, indices);
  function upload(a: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>) {
    const b = storage(gpu, a.byteLength, 'read');
    b.write(a);
    return b;
  }
  return {
    nodes: upload(nodes),
    order: upload(order),
    triangles: upload(packSahBvhTriangles(p, indices)),
    materials: upload(new Float32Array(records.flatMap((a) => [...a]))),
    lights,
  };
}
async function render(gpu: Gpu, tr: MisPathTracer, count: number) {
  for (let i = 0; i < count; i++) frame(gpu, (f) => tr.encode(f));
  return new Float32Array(await tr.output.read()).filter((_, i) => i % 4 === 0);
}
function native(name: string, test: (gpu: Gpu) => Promise<void>) {
  it(name, async (ctx) => {
    const gpu = await init().catch((error) => {
      if (process.env.VGPU_DOCKER_TEST) throw error;
      ctx.skip(String(error));
    });
    if (!gpu) return;
    try {
      await test(gpu);
    } finally {
      gpu.dispose();
    }
  });
}

it('packs a padded material and rejects invalid surface data', () => {
  expect([...lamp]).toEqual([1, 1, 1, 0, 1, 1, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0]);
  expect(() => misMaterialRecord(white, 0.01, front)).toThrow(/roughness/);
  expect(() => misMaterialRecord(white, 0, [0, 0, 0])).toThrow(/normal a/);
  expect(() => misMaterialRecord([2, 0, 0], 0, front)).toThrow(/colour/);
  expect(() => misMaterialRecord(white, 0, front, front, front, [NaN, 0, 0])).toThrow(/emission/);
});

// Look down -Z from z=1 onto a tilted-normal receiver at z=0. The lamp is behind
// the eye at z=2. A matching opaque triangle at z=1.5 hides it from the receiver.
function receiver(gpu: Gpu, blocked: boolean) {
  const xyz = [-2, -2, 2, 2, -2, 2, 0, 2, 2, -3, -3, 0, 3, -3, 0, 0, 3, 0];
  const records = [lamp, misMaterialRecord(white, 0, front, tilted, tilted)];
  if (blocked) {
    xyz.push(-4, -4, 1.5, 4, -4, 1.5, 0, 4, 1.5);
    records.push(misMaterialRecord([0, 0, 0], 0, front));
  }
  return createMisPathTracer(gpu, { ...scene(gpu, xyz, records, 1), size: [8, 8], eye: [0, 0, 1], bounces: 1 });
}
native('a fully occluded emitter contributes zero even with explicit light sampling', async (gpu) => {
  const tr = await receiver(gpu, true);
  tr.set({ mode: 'light' });
  expect((await render(gpu, tr, 4)).every((x) => x === 0)).toBe(true);
});

// Closed-form one-scatter reference. Solve the receiver and emitter planes directly,
// not via a triangle test, a BVH, or the shader's BRDF and sampling functions.
function reference(i: number) {
  const seed = combine(0, i);
  const [dx, dy] = sobolOwen2dCpu(0, seed);
  const scale = Math.tan(Math.PI / 8) / 4;
  const x = ((i % 8) + dx - 4) * scale,
    y = (4 - Math.floor(i / 8) - dy) * scale;
  const a = (3 - y) / 12 - x / 6; // weight of (-3,-3,0)
  const len = Math.hypot((1 - a) * 0.6, 0.8 + 0.2 * a);
  const nx = ((1 - a) * 0.6) / len,
    nz = (0.8 + 0.2 * a) / len;
  const h = 2 - 0.0001;
  const [, s, t] = sobolOwen4dCpu(0, combine(seed, 1));
  const lx = -2 + Math.sqrt(s) * (4 - 2 * t) - x,
    ly = -2 + 4 * Math.sqrt(s) * t - y;
  const d = Math.hypot(lx, ly, h);
  const p = d ** 3 / (8 * h),
    q = Math.max(0, lx * nx + h * nz) / (Math.PI * d);
  const direct = (power(p, q) * q) / p;
  const [r, u] = sobolOwen2dCpu(0, combine(seed, 2));
  const tx = Math.sqrt(r) * Math.cos(2 * Math.PI * u),
    ty = Math.sqrt(r) * Math.sin(2 * Math.PI * u),
    tz = Math.sqrt(1 - r);
  const z = tz * nz - tx * nx;
  if (z <= 0) return direct;
  const px = x + ((tx * nz + tz * nx) * h) / z,
    py = y + (ty * h) / z;
  if (py < -2 || 2 * Math.abs(px) + py > 2) return direct;
  return direct + power(tz / Math.PI, (h * h) / (8 * z ** 3));
}
native('interpolated normals and both power weights match independent planar integration', async (gpu) => {
  const values = await render(gpu, await receiver(gpu, false), 1);
  values.forEach((value, i) => expect(value, `pixel ${i}`).toBeCloseTo(reference(i), 4));
});

native('eight diffuse scatters agree with roulette disabled in a closed box', async (gpu) => {
  const xyz: number[] = [],
    records: Float32Array[] = [];
  function square(axis: number, offset: number, extent: number, material: Float32Array) {
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      const p = [0, 0, 0];
      p[axis] = offset;
      p[(axis + 1) % 3] = extent * a;
      p[(axis + 2) % 3] = extent * b;
      xyz.push(...p);
    }
    records.push(material, material);
  }
  square(1, 0.99, 0.45, lamp);
  for (const axis of [0, 1, 2])
    for (const sign of [-1, 1]) {
      const normal: V = [0, 0, 0];
      normal[axis] = 1;
      square(axis, sign, 1, misMaterialRecord([0.8, 0.8, 0.8], 0, normal));
    }
  const tr = await createMisPathTracer(gpu, {
    ...scene(gpu, xyz, records, 2),
    eye: [0, 0, 0],
    look: [0, 0, -1],
    size: [32, 32],
    bounces: 8,
  });
  const mean = async (roulette: boolean, bounces: number) => {
    tr.set({ roulette, bounces });
    const values = await render(gpu, tr, 64);
    return values.reduce((a, b) => a + b) / values.length;
  };
  const direct = await mean(false, 1),
    full = await mean(false, 8),
    rr = await mean(true, 8);
  process.stdout.write(JSON.stringify({ direct, full, rr }) + '\n');
  expect(full).toBeGreaterThan(2 * direct);
  expect(Math.abs(rr - full)).toBeLessThan(0.02 * full);
});
