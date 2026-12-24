import { environmentSums } from './environment';
import { createMisInstancedPathTracer, misDecodeMesh } from './instances';
import { composeMatrix } from 'vgpu/scene';
import { init, frame, storage, texture, type Gpu } from 'vgpu/node';
import { expect, it } from 'vitest';
import { buildSahBvh, packSahBvhTriangles } from '../sah-bvh/sah-bvh';
import { ggxAlphaFromRoughness, ggxSpecularCpu } from '../ggx-microfacet-brdf/ggx-microfacet-brdf';
import {
  sobolOwenHashCombineCpu as combine,
  sobolOwen2dCpu,
  sobolOwenGroupCpu,
} from '../owen-scrambled-sobol/owen-scrambled-sobol';
import { misMaterialRecord } from './materials';
import { createMisPathTracer, type MisPathTracer } from './mis-path-tracer';
import { createMisTextures, fillMisTextures } from './textures';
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
    // A software renderer is slow, and shares its cores with other test files.
  }, 120_000);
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
  const [, s, t] = sobolOwenGroupCpu(0, 1, seed);
  const lx = -2 + Math.sqrt(s) * (4 - 2 * t) - x,
    ly = -2 + 4 * Math.sqrt(s) * t - y;
  const d = Math.hypot(lx, ly, h);
  const p = d ** 3 / (8 * h),
    q = Math.max(0, lx * nx + h * nz) / (Math.PI * d);
  const direct = (power(p, q) * q) / p;
  const [r, u] = sobolOwenGroupCpu(0, 2, seed);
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

const panel = {
  positions: new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]),
  normals: new Float32Array([...front, ...front, ...front, ...front]),
  indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
};
const place = (x: number, z: number, scale = 1) => composeMatrix({ position: [x, 0, z], scale }, new Float32Array(16));
const paint = { mesh: 0, color: white, roughness: 0.3, metal: 0 };
native('a moving instance changes both the visible light and picked ID, without stale samples', async (gpu) => {
  const tr = await createMisInstancedPathTracer(gpu, {
    size: [5, 5],
    fov: 10,
    meshes: [panel],
    parts: [
      { ...paint, world: place(0, 0), emission: [2, 0, 0] },
      { ...paint, world: place(0, 1), emission: [0, 1, 0] },
    ],
  });
  const rays = storage(gpu, 32, 'read');
  const hits = storage(gpu, 24);
  rays.write(new Float32Array([0, 0, 4, 0, 0, 0, -1, 10]));
  async function verify(id: number, rgb: number[]) {
    frame(gpu, (f) => {
      tr.query(f, { rays, hits, count: 1 });
      tr.encode(f);
    });
    expect(new Uint32Array(await hits.read())[3]).toBe(id);
    expect([...new Float32Array(await tr.output.read())]).toEqual(
      Array(25)
        .fill([...rgb, 1])
        .flat(),
    );
  }
  await verify(1, [0, 1, 0]);
  expect(() =>
    tr.setTransforms({
      transforms: [
        { instanceId: 1, world: place(4, 1) },
        { instanceId: 2, world: place(0, 2) },
      ],
    }),
  ).toThrow(/instanceId/);
  expect(tr.samples).toBe(1);
  await verify(1, [0, 1, 0]);
  tr.setTransforms({ transforms: [{ instanceId: 1, world: place(4, 1) }] });
  expect(tr.samples).toBe(0);
  await verify(0, [2, 0, 0]);
  tr.dispose();
  expect(() => tr.reset()).toThrow(/disposed/);
});

native('explicit light sampling follows a scaled emitter behind and in front of a receiver', async (gpu) => {
  const tr = await createMisInstancedPathTracer(gpu, {
    size: [8, 8],
    fov: 5,
    mode: 'light',
    bounces: 1,
    meshes: [panel],
    parts: [
      { ...paint, world: place(0, 0) },
      { ...paint, world: place(1.2, 1, 0.45), emission: [10, 10, 10] },
    ],
  });
  const first = await render(gpu, tr, 4);
  expect(first.every((v) => Number.isFinite(v) && v > 0)).toBe(true);
  tr.setTransforms({ transforms: [{ instanceId: 1, world: place(1.2, -1, 0.45) }] });
  expect((await render(gpu, tr, 4)).every((v) => v === 0)).toBe(true);
  tr.dispose();
});

// The first sample of an instanced tracer, solved the same way as reference(i). All pixels
// share one key per dimension and add a fixed step per column and per row to it: the
// fractional parts of square roots of consecutive primes. It weighs matte paint and the
// clear reflection above it together.
function firstSample(i: number) {
  const primes = [5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43];
  const step = (n: number) => BigInt(Math.floor((Math.sqrt(primes[n]!) % 1) * 2 ** 32));
  const [dx, dy, s, t] = [0, 1, 4, 5].map((d) => {
    const sum = BigInt(combine(0, d)) + BigInt(i % 8) * step(2 * d) + BigInt(i >> 3) * step(2 * d + 1);
    return Number(BigInt.asUintN(32, sum) >> 8n) / 2 ** 24;
  }) as [number, number, number, number];
  const scale = Math.tan(Math.PI / 8) / 4;
  const x = ((i % 8) + dx - 4) * scale,
    y = (4 - Math.floor(i / 8) - dy) * scale;
  const a = (3 - y) / 12 - x / 6;
  const len = Math.hypot((1 - a) * 0.6, 0.8 + 0.2 * a);
  const normal: V = [((1 - a) * 0.6) / len, 0, (0.8 + 0.2 * a) / len];
  const h = 2 - 0.0001;
  const lx = -2 + Math.sqrt(s) * (4 - 2 * t) - x,
    ly = -2 + 4 * Math.sqrt(s) * t - y;
  const d = Math.hypot(lx, ly, h);
  const light: V = [lx / d, ly / d, h / d];
  const eye = Math.hypot(x, y, 1);
  const cosine = Math.max(0, light[0] * normal[0] + light[2] * normal[2]);
  const view: V = [-x / eye, -y / eye, 1 / eye];
  const mirror = ggxSpecularCpu(normal, view, light, ggxAlphaFromRoughness(0.3), [0.04, 0.04, 0.04])[0];
  const half = view.map((v, k) => v + light[k]!);
  const angle = half.reduce((sum, v, k) => sum + v * view[k]!, 0) / Math.hypot(...half);
  const reflected = 0.04 + 0.96 * (1 - angle) ** 5;
  return (((1 - reflected) / Math.PI + mirror) * cosine * 8 * h) / d ** 3;
}

// Same lit triangle as reference(i), but the stored emitter is half as wide and
// the receiver normals must go through the inverse transpose of an X scale.
native('nonuniformly scaled instances agree with the independent one-bounce plane solution', async (gpu) => {
  const face = new Uint32Array([0, 1, 2]);
  const localTilt = [0.375, 0, 1];
  const tr = await createMisInstancedPathTracer(gpu, {
    size: [8, 8],
    eye: [0, 0, 1],
    bounces: 1,
    meshes: [
      {
        positions: new Float32Array([-6, -3, 0, 6, -3, 0, 0, 3, 0]),
        normals: new Float32Array([...front, ...localTilt, ...localTilt]),
        indices: face,
      },
      {
        positions: new Float32Array([-1, -2, 0, 1, -2, 0, 0, 2, 0]),
        normals: new Float32Array([...front, ...front, ...front]),
        indices: face,
      },
    ],
    parts: [
      { ...paint, world: composeMatrix({ scale: [0.5, 1, 1] }, new Float32Array(16)) },
      {
        ...paint,
        mesh: 1,
        world: composeMatrix({ position: [0, 0, 2], scale: [2, 1, 1] }, new Float32Array(16)),
        emission: white,
      },
    ],
  });
  const values = await render(gpu, tr, 1);
  values.forEach((value, i) => expect(value, `pixel ${i}`).toBeCloseTo(firstSample(i), 4));
  tr.dispose();
});

it('decodes the Blender interleaved position and normal stream without changing triangle order', () => {
  const bytes = new Float32Array([1, 2, 3, 0, 1, 0, 4, 5, 6, 0, 0, 1, 7, 7, 8, 1, 0, 0]);
  const mesh = { vertices: Buffer.from(bytes.buffer).toString('base64'), indices: 'AgAAAAEA' };
  const result = misDecodeMesh(mesh);
  expect([...result.positions]).toEqual([1, 2, 3, 4, 5, 6, 7, 7, 8]);
  expect([...result.normals]).toEqual([0, 1, 0, 0, 0, 1, 1, 0, 0]);
  expect([...result.indices]).toEqual([2, 0, 1]);
  expect(() => misDecodeMesh({ ...mesh, vertices: 'AAAAAA==' })).toThrow(/stride/);
});

// Check the area density on both explicit and BSDF hits. Regrouping the
// same triangles changes the instance count, but not the solid angle.
native('the same rectangle gives the same energy as one part or two luminous pieces', async (gpu) => {
  const emit = { ...paint, world: place(0, 2, 1.6), emission: white };
  const floor = { ...paint, world: place(0, 0) };
  const meshes = [
    panel,
    { ...panel, indices: panel.indices.slice(0, 3) },
    { ...panel, indices: panel.indices.slice(3) },
  ];
  const scene = { size: [16, 16] as [number, number], eye: [0, 0, 1] as V, bounces: 1, meshes };
  const integral = async (parts: (typeof emit)[]) => {
    const tr = await createMisInstancedPathTracer(gpu, { ...scene, parts: [floor, ...parts] });
    const pixels = await render(gpu, tr, 32);
    tr.dispose();
    return pixels.reduce((a, b) => a + b, 0) / pixels.length;
  };
  const whole = await integral([emit]);
  const split = await integral([
    { ...emit, mesh: 1 },
    { ...emit, mesh: 2 },
  ]);
  expect(whole).toBeGreaterThan(0.3);
  expect(Math.abs(whole - split)).toBeLessThan(0.01);
});

native(
  'surface grain follows a translated part, vanishes below pixel scale and leaves smooth parts alone',
  async (gpu) => {
    async function image(offset: number, size: number, slope: number) {
      const tr = await createMisInstancedPathTracer(gpu, {
        size: [32, 32],
        eye: [offset, 0, 1],
        look: [offset, 0, 0],
        bounces: 1,
        mode: 'light',
        meshes: [panel],
        parts: [
          { ...paint, color: [0.5, 0.1, 0.05], world: place(offset, 0), grain: { size, slope } },
          { ...paint, world: place(offset + 1, 1.5, 0.48), emission: [8, 8, 8] },
        ],
      });
      try {
        return await render(gpu, tr, 8);
      } finally {
        tr.dispose();
      }
    }
    const plain = await image(0, 0.137, 0);
    const grain = await image(0, 0.137, 0.05);
    const moved = await image(0.5, 0.137, 0.05);
    const fine = await image(0, 0.0001, 0.05);
    function delta(a: Float32Array, b: Float32Array) {
      return a.reduce((total, v, i) => total + Math.abs(v - b[i]!), 0) / a.length;
    }
    expect(delta(grain, plain)).toBeGreaterThan(0.001);
    expect(delta(grain, moved)).toBeLessThan(0.00001);
    expect(delta(fine, plain)).toBeLessThan(0.00001);
    await expect(image(0, 0, 0.1)).rejects.toThrow(/grain size/);
    await expect(image(0, 0.1, NaN)).rejects.toThrow(/grain slope/);
  },
);

const twoLamps = {
  size: [73, 41] as [number, number],
  fov: 12,
  bounces: 1,
  meshes: [panel],
  parts: [
    { ...paint, world: place(0, 0, 3) },
    { ...paint, world: place(-1.1, 1, 0.45), emission: [8, 4, 1] },
    { ...paint, world: place(1.2, 1, 0.45), emission: [2, 4, 6] },
  ],
};
async function preview(gpu: Gpu, tr: Awaited<ReturnType<typeof createMisInstancedPathTracer>>) {
  let picture!: ReturnType<typeof tr.encodePreview>;
  frame(gpu, (f) => {
    picture = tr.encodePreview(f);
  });
  return picture.readFloats({ mipLevel: 0, region: 'all' });
}
const plain = async (tr: { output: { read(): Promise<ArrayBuffer> } }) => new Float32Array(await tr.output.read());

native('one moving frame is closer to the settled picture than one plain sample, and leaves the average alone', async (gpu) => {
  const tr = await createMisInstancedPathTracer(gpu, { ...twoLamps, motion: true });
  const moving = await preview(gpu, tr);
  expect(moving.every((x) => Number.isFinite(x) && x >= 0)).toBe(true);
  expect(tr.samples).toBe(0);
  await render(gpu, tr, 1);
  const raw = await plain(tr);
  await render(gpu, tr, 1023);
  const settled = await plain(tr);
  const error = (data: Float32Array) => data.reduce((a, x, i) => a + Math.abs(x - settled[i]!), 0);
  // Two bars: softening must help, and the sample it starts from must already be close.
  // Judging only the ratio would reward a noisier tracer.
  const light = settled.reduce((a, x, i) => (i % 4 === 3 ? a : a + x), 0);
  expect(error(raw)).toBeLessThan(0.55 * light);
  expect(error(moving)).toBeLessThan(0.45 * error(raw));
  tr.resize([11, 9]);
  expect(await preview(gpu, tr)).toHaveLength(11 * 9 * 4);
  expect(() => tr.resize([0, 9])).toThrow(/size/);
  expect(() => tr.resize([9, 9], 0.1)).toThrow(/resolution/);
  tr.dispose();
  expect(() => frame(gpu, (f) => void tr.encodePreview(f))).toThrow(/disposed/);
});

native('at rest the exact average builds up in bands and replaces the preview', async (gpu) => {
  const options = { ...twoLamps, size: [36, 40] as [number, number] };
  const reference = await createMisInstancedPathTracer(gpu, options);
  expect(() => frame(gpu, (f) => void reference.encodePreview(f))).toThrow(/motion/);
  // A moving picture with a quarter of the pixels allows half the rows per resting frame.
  const tr = await createMisInstancedPathTracer(gpu, { ...options, motion: true, resolution: 0.5 });
  let frames = 0;
  while (tr.samples < 8) {
    frame(gpu, (f) => void tr.encodePreview(f));
    frames++;
  }
  expect(frames).toBe(24 + 2 * 8 - (40 % 8 ? 1 : 0));
  await render(gpu, reference, 8);
  expect(await plain(tr)).toEqual(await plain(reference));
  while (tr.samples < 128) {
    frame(gpu, (f) => void tr.encodePreview(f));
    if (++frames % 64 === 0) await gpu.settled();
  }
  await render(gpu, reference, 120);
  const [shown, exact] = [await preview(gpu, tr), await plain(reference)];
  // The picture holds half floats.
  exact.forEach((v, i) => expect(Math.abs(shown[i]! - v)).toBeLessThanOrEqual(0.001 * v + 1e-6));
  tr.set({ eye: [0.02, 0, 4] });
  expect(tr.samples).toBe(0);
  for (const t of [tr, reference]) t.dispose();
});

native('shows plain samples at once when nothing was drawn before, also at a low resolution', async (gpu) => {
  const tr = await createMisInstancedPathTracer(gpu, { ...twoLamps, size: [36, 40], motion: true, resolution: 0.5 });
  await render(gpu, tr, 4);
  // Half the rows get a fifth sample in this frame. All of them must show.
  const shown = await preview(gpu, tr);
  const mean = await plain(tr);
  expect(tr.samples).toBe(4);
  expect(mean.reduce((a, v) => a + v, 0)).toBeGreaterThan(0);
  mean.forEach((v, i) => expect(Math.abs(shown[i]! - v)).toBeLessThanOrEqual(0.001 * v + 1e-6));
  tr.dispose();
});

native('a preview in between does not disturb the plain average', async (gpu) => {
  const options = { ...twoLamps, size: [36, 40] as [number, number] };
  const reference = await createMisInstancedPathTracer(gpu, options);
  const tr = await createMisInstancedPathTracer(gpu, { ...options, motion: true, resolution: 0.5 });
  await render(gpu, tr, 4);
  // This adds the fifth sample to some rows only. The next call has to finish it.
  await preview(gpu, tr);
  await render(gpu, tr, 1);
  expect(tr.samples).toBe(5);
  await render(gpu, reference, 5);
  expect(await plain(tr)).toEqual(await plain(reference));
  for (const t of [tr, reference]) t.dispose();
});

native('edges of a moving picture fall on its pixels and follow a moved part', async (gpu) => {
  const tr = await createMisInstancedPathTracer(gpu, {
    size: [64, 32],
    eye: [0, 0, 1],
    fov: 40,
    meshes: [panel],
    parts: [
      { ...paint, world: place(-1, 0), emission: [3, 0, 0] },
      { ...paint, world: place(1, 0), emission: [0, 2, 0] },
    ],
    motion: true,
  });
  for (const moved of [false, true]) {
    if (moved) tr.setTransforms({ transforms: [{ instanceId: 0, world: place(-4, 0) }] });
    const data = await preview(gpu, tr);
    data.forEach((v, i) => {
      const x = Math.floor(i / 4) % 64;
      const [red, green] = [x < 32 && !moved ? 3 : 0, x < 32 ? 0 : 2];
      // The pixel beside the edge may still hold a little of its neighbour from before.
      if (moved && x === 31) return;
      expect(Math.abs(v - [red, green, 0, 1][i % 4]!), `pixel ${x}`).toBeLessThan(0.02);
    });
  }
  // Smaller while it moves, and the same edges then fall on fewer pixels.
  tr.resize([64, 32], 0.5);
  const half = await preview(gpu, tr);
  expect(half).toHaveLength(32 * 16 * 4);
  expect(half[4 * 20 + 1]).toBeCloseTo(2, 1);
  tr.dispose();
});

// A moving frame takes shortcuts: it draws the first hit, weighs all lights there, may skip
// the last bounce and softens the result. None of that may change how bright it is.
native('moving frames average to the same light as a settled picture', async (gpu) => {
  const tr = await createMisInstancedPathTracer(gpu, {
    // Softening reaches 15 pixels. Keep the borders out of the comparison.
    size: [192, 128],
    eye: [0, 0.4, 3],
    fov: 40,
    bounces: 1,
    meshes: [panel],
    parts: [
      { ...paint, world: place(0, 0, 2), color: [0.6, 0.3, 0.2] },
      { ...paint, world: place(-1.4, 3.6, 0.4), emission: [9, 9, 9] },
      { ...paint, world: place(1.3, 3.4, 0.7), emission: [2, 2, 2] },
    ],
    motion: true,
  });
  const settled = await render(gpu, tr, 256);
  const mean = new Float64Array(settled.length);
  const frames = 64;
  for (let i = 0; i < frames; i++) {
    // Forget the last frame each time, so that every one stands for itself.
    tr.reset();
    (await preview(gpu, tr)).forEach((v, k) => {
      if (k % 4 === 0) mean[k / 4] = mean[k / 4]! + v / frames;
    });
  }
  let moving = 0,
    still = 0;
  settled.forEach((v, i) => {
    const [x, y] = [i % 192, Math.floor(i / 192)];
    if (x < 24 || x > 167 || y < 24 || y > 103) return;
    moving += mean[i]!;
    still += v;
  });
  expect(still).toBeGreaterThan(10);
  expect(Math.abs(moving / still - 1)).toBeLessThan(0.01);
  tr.dispose();
});

// Light adds up. Rendering the lights a few at a time takes the plain route through
// the picker; all at once takes the tree. Both must give the same picture.
native('forty lights through the tree add up to the same lights rendered four at a time', async (gpu) => {
  const lights = Array.from({ length: 40 }, (_, i) => ({
    ...paint,
    world: place(-1.4 + 0.31 * (i % 10), 0.25 + 0.6 * (i % 4), 0.05 + 0.02 * (i % 3)),
    emission: [2 + (i % 5), 3, 1 + (i % 7)],
  }));
  const surface = [
    { ...paint, world: place(0, 0, 3), color: [0.7, 0.7, 0.7], roughness: 0.6 },
    { ...paint, world: place(0.4, 0.3, 0.35), color: [0.8, 0.6, 0.3], roughness: 0.2, metal: 1 },
  ];
  const picture = async (parts: (typeof lights)[number][], samples: number) => {
    const tr = await createMisInstancedPathTracer(gpu, {
      size: [16, 12],
      eye: [0, 0.6, 5],
      fov: 30,
      bounces: 2,
      meshes: [panel],
      // The others stay as dark shapes, so shadows are the same every time.
      parts: [...surface, ...lights.map((l) => (parts.includes(l) ? l : { ...paint, world: l.world, color: [0, 0, 0] }))],
    });
    const values = await render(gpu, tr, samples);
    tr.dispose();
    return values;
  };
  const together = await picture(lights, 3072);
  const sum = new Float64Array(together.length);
  for (let k = 0; k < 40; k += 4) (await picture(lights.slice(k, k + 4), 768)).forEach((v, i) => (sum[i] = sum[i]! + v));
  const total = (a: ArrayLike<number>) => Array.from(a).reduce((x, y) => x + y, 0);
  expect(total(together)).toBeGreaterThan(1);
  // Black paint still reflects a little, and an unlit light does not. That is the 2%.
  expect(Math.abs(total(together) / total(sum) - 1)).toBeLessThan(0.02);
});

function sky(gpu: Gpu, paintSky: (x: number, y: number) => number[]) {
  const size: [number, number] = [64, 32];
  const map = texture(gpu, { kind: '2d', size, format: 'rgba16float', usage: ['texture_binding', 'copy_src', 'copy_dst'] });
  const half = new Uint16Array(size[0] * size[1] * 4);
  const view = new DataView(new ArrayBuffer(4));
  // Positive normal half floats are the top bits of a float with another exponent bias.
  const pack = (v: number) => {
    if (v < 2 ** -14) return 0;
    view.setFloat32(0, v);
    return (view.getUint32(0) - (112 << 23)) >>> 13;
  };
  for (let y = 0; y < size[1]; y++)
    for (let x = 0; x < size[0]; x++) half.set([...paintSky(x, y), 1].map(pack), 4 * (y * size[0] + x));
  gpu.gpu.queue.writeTexture({ texture: map.gpu }, half, { bytesPerRow: size[0] * 8 }, size);
  return map;
}

native('an even sky lights a white surface to just under its own brightness', async (gpu) => {
  const map = sky(gpu, () => [1, 1, 1]);
  const tr = await createMisInstancedPathTracer(gpu, {
    size: [8, 8],
    eye: [0, 0, 2],
    fov: 20,
    bounces: 1,
    meshes: [panel],
    parts: [{ ...paint, roughness: 1, world: place(0, 0) }],
    environment: { map, intensity: 2 },
  });
  const values = await render(gpu, tr, 512);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  // Rough single-scatter reflection loses a few percent. It must never gain any.
  expect(mean).toBeLessThan(2.005);
  expect(mean).toBeGreaterThan(1.88);
  tr.dispose();
  map.destroy();
});

native('light, surface and combined sampling agree under a sky with a small sun', async (gpu) => {
  const map = sky(gpu, (x, y) => (Math.hypot(x - 40, y - 9) < 2.2 ? [400, 300, 200] : [0.3, 0.4, 0.6]));
  const means = [];
  for (const mode of ['light', 'bsdf', 'both'] as const) {
    const tr = await createMisInstancedPathTracer(gpu, {
      size: [24, 24],
      eye: [0, 1.4, 3],
      fov: 40,
      bounces: 1,
      mode,
      meshes: [panel],
      parts: [
        { ...paint, roughness: 0.5, color: [0.5, 0.4, 0.3], world: place(0, 0, 3) },
        { ...paint, roughness: 0.2, metal: 1, world: place(0.3, 0.6, 0.4) },
      ],
      environment: { map, rotation: 0.4, background: [0, 0, 0] },
    });
    const values = await render(gpu, tr, mode === 'bsdf' ? 5000 : 3000);
    means.push(values.reduce((a, b) => a + b, 0) / values.length);
    tr.dispose();
  }
  process.stdout.write(JSON.stringify({ sky: means }) + '\n');
  expect(means[0]! / means[2]!).toBeCloseTo(1, 1);
  expect(Math.abs(means[0]! / means[2]! - 1)).toBeLessThan(0.02);
  expect(Math.abs(means[1]! / means[2]! - 1)).toBeLessThan(0.04);
  map.destroy();
});

native('maps land where their coordinates say, and a relief map tilts light like real geometry', async (gpu) => {
  const map = sky(gpu, (_, y) => (y < 16 ? [2, 2, 2] : [0, 0, 0]));
  const bytes = (rgba: number[][]) => Uint8Array.from(rgba.flat());
  const layers = (data: Uint8Array<ArrayBuffer>, count: number) => {
    const t = texture(gpu, {
      kind: '2d-array',
      size: [4, 4],
      layers: count,
      format: 'rgba8unorm',
      usage: ['texture_binding', 'copy_dst'],
    });
    gpu.gpu.queue.writeTexture({ texture: t.gpu }, data, { bytesPerRow: 16, rowsPerImage: 4 }, [4, 4, count]);
    return t;
  };
  // Top left red, top right green, bottom left blue, bottom right a grey that is half as bright once decoded.
  const corner = [[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [188, 188, 188, 255]];
  const color = layers(bytes(Array.from({ length: 16 }, (_, i) => corner[(i % 4 >> 1) + 2 * (i >> 3)]!)), 1);
  // One layer leans right, the other up. Both must do what the same lean in the mesh does.
  const leans = [[0.6, 0, 0.8], [0, 0.6, 0.8]];
  const detail = layers(
    bytes(leans.flatMap((lean) => Array.from({ length: 16 }, () => [...lean.map((v) => Math.round((v * 0.5 + 0.5) * 255)), 255]))),
    2,
  );
  const uvs = new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]);
  const shoot = async (extra: object, normals = panel.normals) => {
    const tr = await createMisInstancedPathTracer(gpu, {
      size: [8, 8],
      eye: [0, 0, 2],
      fov: 50,
      bounces: 1,
      meshes: [{ ...panel, normals, uvs }],
      parts: [{ ...paint, roughness: 1, world: place(0, 0), ...extra }],
      textures: { color, detail },
      environment: { map },
    });
    for (let i = 0; i < 256; i++) frame(gpu, (f) => tr.encode(f));
    const out = new Float32Array(await tr.output.read());
    tr.dispose();
    return (x: number, y: number) => [...out.subarray(4 * (y * 8 + x), 4 * (y * 8 + x) + 3)];
  };
  const white = await shoot({});
  const mapped = await shoot({ maps: { color: 0 } });
  const share = (x: number, y: number) => mapped(x, y).map((v, k) => v / white(x, y)[k]!);
  const [red, green, blue, grey] = [share(1, 1), share(6, 1), share(1, 6), share(6, 6)];
  expect(red[0]! > 0.6 && red[1]! < 0.1 && red[2]! < 0.1).toBe(true);
  expect(green[1]! > 0.6 && green[0]! < 0.1).toBe(true);
  expect(blue[2]! > 0.6 && blue[0]! < 0.1).toBe(true);
  expect(grey[0]).toBeGreaterThan(0.48);
  expect(grey[0]).toBeLessThan(0.56);
  for (const [i, lean] of leans.entries()) {
    const relief = await shoot({ maps: { relief: i } });
    const tilted = await shoot({}, new Float32Array(Array.from({ length: 4 }, () => lean).flat()));
    for (const [x, y] of [[2, 2], [5, 3], [3, 6]] as const) expect(relief(x, y)[1]! / tilted(x, y)[1]!, `layer ${i}`).toBeCloseTo(1, 1);
  }
  // Marks follow the texture coordinates, with or without a map.
  const steel = { color: [1, 1, 1], roughness: 0.3, metal: 1 };
  const [smooth, brushed, tiled] = [await shoot(steel), await shoot({ ...steel, brushed: 0.9 }), await shoot({ ...steel, brushed: 0.9, maps: {} })];
  expect(brushed(3, 2)).toEqual(tiled(3, 2));
  expect(Math.abs(brushed(3, 2)[1]! / smooth(3, 2)[1]! - 1)).toBeGreaterThan(0.05);
  await expect(shoot({ maps: { color: 4 } })).rejects.toThrow(/maps/);
  for (const t of [map, color, detail]) t.destroy();
});

native('smaller levels of a map average it, colors as light and other values as stored', async (gpu) => {
  for (const color of [false, true]) {
    const map = createMisTextures(gpu, { size: 8, layers: 2 });
    // The first layer alternates black and white, the second is an even grey.
    const texels = Uint8Array.from({ length: 2 * 8 * 8 * 4 }, (_, i) => {
      if (i % 4 === 3) return 255;
      const pixel = i >> 2;
      return pixel < 64 ? 255 * ((pixel + (pixel >> 3)) % 2) : 90;
    });
    gpu.gpu.queue.writeTexture({ texture: map.gpu }, texels, { bytesPerRow: 32, rowsPerImage: 8 }, [8, 8, 2]);
    fillMisTextures(gpu, map, { color });
    // Half the light of white is stored as 188 in sRGB.
    const half = color ? 188 : 128;
    for (let level = 1; level < 4; level++) {
      const texel = (8 >> level) ** 2;
      const values = new Uint8Array(await map.read({ mipLevel: level, region: 'all' }));
      expect(values).toHaveLength(2 * 4 * texel);
      values.forEach((v, i) => {
        const wanted = i % 4 === 3 ? 255 : i < 4 * texel ? half : 90;
        expect(Math.abs(v - wanted), `level ${level}, value ${i}`).toBeLessThanOrEqual(1);
      });
    }
    map.destroy();
  }
});

native('a lamp that is dimmed or switched off changes the light at once, and comes back', async (gpu) => {
  const tr = await createMisInstancedPathTracer(gpu, {
    size: [8, 8],
    eye: [0, 0, 3],
    fov: 30,
    bounces: 1,
    meshes: [panel],
    parts: [
      { ...paint, world: place(0, 0, 2) },
      { ...paint, world: place(0, 4), emission: [4, 4, 4] },
    ],
  });
  const mean = async () => (await render(gpu, tr, 64)).reduce((a, b) => a + b, 0) / 64;
  const full = await mean();
  tr.setEmission([{ instanceId: 1, emission: [2, 2, 2] }]);
  expect((await mean()) / full).toBeCloseTo(0.5, 2);
  tr.setEmission([{ instanceId: 1, emission: [0, 0, 0] }]);
  expect(await mean()).toBeLessThan(1e-6);
  tr.setEmission([{ instanceId: 1, emission: [4, 4, 4] }]);
  expect((await mean()) / full).toBeCloseTo(1, 2);
  expect(() => tr.setEmission([{ instanceId: 0, emission: [1, 1, 1] }])).toThrow(/light/);
  tr.dispose();
});

it('picks sky pixels by brightness and area, for maps smaller and larger than the table', () => {
  for (const [width, height] of [
    [16, 8],
    [512, 256],
  ] as const) {
    const pixels = new Float32Array(width * height * 4);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) pixels.fill(x < width / 2 ? 3 : 1, 4 * (y * width + x), 4 * (y * width + x) + 3);
    const sums = environmentSums(pixels, [width, height], 64, 32);
    expect(sums).toHaveLength(64 * 33);
    for (let y = 0; y < 32; y++) {
      // Three quarters of the light is in the left half of every row.
      expect(sums[y * 64 + 31]).toBeCloseTo(0.745, 1);
      expect(sums[y * 64 + 63]).toBe(1);
      // Down to a row, the map holds the share of the sphere above it.
      expect(sums[32 * 64 + y]).toBeCloseTo((1 - Math.cos((Math.PI * (y + 1)) / 32)) / 2, 1);
    }
  }
  const dark = environmentSums(new Float32Array(8 * 4 * 4), [8, 4], 8, 4);
  expect(dark[3]).toBeCloseTo(0.5, 6);
});

// Two shadow rays per hit once gave slightly different sums on every run, in blocks of
// pixels, and only at sizes that keep the GPU busy. Small pictures did not show it.
native('gives the same bits every time, at a size that fills the GPU', async (gpu) => {
  const tr = await createMisInstancedPathTracer(gpu, {
    size: [292, 164],
    fov: 12,
    bounces: 1,
    meshes: [panel],
    parts: [
      { ...paint, world: place(0, 0, 3) },
      { ...paint, world: place(-1.1, 1, 0.45), emission: [8, 4, 1] },
      { ...paint, world: place(1.2, 1, 0.45), emission: [2, 4, 6] },
    ],
  });
  let first: Uint32Array | undefined;
  for (let run = 0; run < 6; run++) {
    tr.reset();
    for (let i = 0; i < 64; i++) frame(gpu, (f) => tr.encode(f));
    const bits = new Uint32Array(await tr.output.read());
    first ??= bits;
    let different = 0;
    for (let i = 0; i < bits.length; i++) different += Number(bits[i] !== first[i]);
    expect(different, `values that changed in run ${run}`).toBe(0);
  }
  tr.dispose();
});
