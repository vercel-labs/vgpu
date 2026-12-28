import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compute, frame, init, storage, type Gpu } from 'vgpu/node';
import { subsurfaceMedium } from '../random-walk-subsurface/random-walk-subsurface';
import { createBakedSubsurface } from './baked-subsurface';
import { shapes } from './demo/shapes';
import { groupTriangles } from './groups';
import walkProbe from '../random-walk-subsurface/probe.wgsl';
import packProbe from './pack-probe.wgsl';

/** A box with `n` cells per side, normals outwards. */
function box(size: readonly [number, number, number], n: number) {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let axis = 0; axis < 3; axis++)
    for (const sign of [-1, 1]) {
      const first = positions.length / 3;
      const [a, b] = sign > 0 ? [(axis + 1) % 3, (axis + 2) % 3] : [(axis + 2) % 3, (axis + 1) % 3];
      for (let j = 0; j <= n; j++)
        for (let i = 0; i <= n; i++) {
          const p = [0, 0, 0];
          p[axis] = (sign * size[axis]!) / 2;
          p[a!] = (i / n - 0.5) * size[a!]!;
          p[b!] = (j / n - 0.5) * size[b!]!;
          positions.push(...p);
        }
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const k = first + j * (n + 1) + i;
          indices.push(k, k + 1, k + n + 2, k, k + n + 2, k + n + 1);
        }
    }
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

it('groups cover every triangle once, face one way and average to one', () => {
  const { positions, indices } = box([2, 1, 0.1], 12);
  const [wide, narrow] = groupTriangles(positions, indices, [0.4, 0.05]);
  expect(narrow!.groups).toBeGreaterThan(2 * wide!.groups);
  const inside = new Map<number, number>();
  narrow!.groupOf.forEach((g, t) => {
    expect(inside.get(g) ?? wide!.groupOf[t]).toBe(wide!.groupOf[t]);
    inside.set(g, wide!.groupOf[t]!);
  });
  for (const { groupOf, groups, members } of [wide!, narrow!]) {
    expect(Math.max(...groupOf)).toBe(groups - 1);
    for (const list of members) {
      expect(list.reduce((s, [, w]) => s + w, 0)).toBeCloseTo(1, 6);
      // The members of a wide group are narrow ones.
      const m = members === wide!.members ? list.flatMap(([g]) => narrow!.members[g]!) : list;
      // The two large faces are 0.1 apart: no group may reach across.
      const z = m.map(([v]) => positions[3 * v + 2]!);
      if (m.some(([v]) => Math.abs(positions[3 * v]!) < 0.9 && Math.abs(positions[3 * v + 1]!) < 0.4))
        expect(Math.max(...z) - Math.min(...z)).toBeLessThan(0.01);
    }
  }
});

describe('on a GPU', () => {
  let gpu: Gpu | undefined;
  beforeAll(async () => {
    gpu = await init().catch(() => undefined);
  });
  afterAll(() => gpu?.dispose());

  async function bake(mesh: ReturnType<typeof box>, look: Parameters<typeof subsurfaceMedium>[0], walks = 4096) {
    const item = await createBakedSubsurface(gpu!, { ...mesh, medium: subsurfaceMedium(look), walks });
    let steps = 0;
    while (item.progress < 1 && steps++ < 10_000) await frame(gpu!, (f) => item.encodeBake(f)).done;
    return item;
  }
  async function shine(item: Awaited<ReturnType<typeof bake>>, light: (v: number) => number) {
    const vertices = item.irradiance.size / 16;
    const data = new Float32Array(4 * vertices);
    for (let v = 0; v < vertices; v++) data.fill(light(v), 4 * v, 4 * v + 3);
    item.irradiance.write(data);
    await frame(gpu!, (f) => item.encode(f)).done;
    return new Float32Array(await item.scattered.read());
  }

  it('packs weights to within half a step of nine bits', async (ctx) => {
    if (!gpu) return ctx.skip('No native adapter');
    const out = storage(gpu, 16 * 256);
    const kernel = compute(gpu, packProbe, { set: { out } });
    kernel.dispatch(4);
    const data = new Float32Array(await out.read());
    for (let i = 0; i < 256; i++) expect(data[4 * i + 3]).toBeLessThanOrEqual(1 / 511);
    kernel.dispose();
  });

  /**
   * The reference: walks from the middle of a box's top, with the box as a formula instead of a mesh. The shares
   * of light that come out through the same face, the opposite one and the four sides. A quarter of a million
   * walks give each share to about 0.001.
   */
  async function through(size: readonly [number, number, number], look: Parameters<typeof subsurfaceMedium>[0]) {
    const threads = 4096;
    const each = 64;
    const tallies = storage(gpu!, 48 * threads);
    const probe = { ...subsurfaceMedium(look), half: size.map((x) => x / 2), walks: each, salt: 9 };
    const kernel = compute(gpu!, walkProbe, { set: { tallies, probe } });
    kernel.dispatch(threads / 64);
    const sums = new Array<number>(12).fill(0);
    new Float32Array(await tallies.read()).forEach((x, i) => (sums[i % 12]! += x / (threads * each)));
    kernel.dispose();
    return [sums.slice(0, 3), sums.slice(4, 7), sums.slice(8, 11)] as const;
  }
  const deep = [1, 1, 0.55] as const;
  const milky = { colour: [0.9, 0.85, 0.8], radius: [0.16, 0.11, 0.08] } as const;
  /** Lights the top, the bottom and the sides in turn, and reads the vertex nearest the middle of the top. */
  async function middleOf(item: Awaited<ReturnType<typeof bake>>, positions: Float32Array) {
    const z = (v: number) => positions[3 * v + 2]!;
    const top = deep[2] / 2;
    let middle = -1;
    let nearest = Infinity;
    // Vertices are doubled along edges: tell the faces apart by their place in the mesh, six equal parts.
    const part = positions.length / 18;
    const face = (v: number) => Math.floor(v / part);
    for (let v = 0; v < 6 * part; v++) {
      const d = Math.hypot(positions[3 * v]!, positions[3 * v + 1]!);
      if (face(v) === 5 && Math.abs(z(v) - top) < 1e-6 && d < nearest) [middle, nearest] = [v, d];
    }
    const rows: number[][] = [];
    for (const lit of [(f: number) => f === 5, (f: number) => f === 4, (f: number) => f < 4]) {
      const out = await shine(item, (v) => (lit(face(v)) ? 1 : 0));
      rows.push([0, 1, 2].map((c) => out[4 * middle + c]!));
    }
    return rows;
  }
  function close(found: number[][], expected: readonly number[][], tolerance: number) {
    found.forEach((row, i) => row.forEach((x, c) => expect(Math.abs(x - expected[i]![c]!)).toBeLessThan(tolerance)));
  }

  it('sends light through a deep box as walks through the same box do, sketched and baked', async (ctx) => {
    if (!gpu) return ctx.skip('No native adapter');
    const expected = await through(deep, milky);
    // Fine enough for the larger patches: the bottom is more than ten vertex spacings away.
    const mesh = box(deep, 24);
    const item = await createBakedSubsurface(gpu, { ...mesh, medium: subsurfaceMedium(milky), walks: 1024 });
    while (!item.fresh) await frame(gpu, (f) => item.encodeBake(f)).done;
    expect(item.progress).toBeLessThan(1);
    close(await middleOf(item, mesh.positions), expected, 0.03);
    while (item.progress < 1) await frame(gpu, (f) => item.encodeBake(f)).done;
    close(await middleOf(item, mesh.positions), expected, 0.025);
    item.dispose();
  }, 180_000);

  it('keeps the light that crosses a solid when it keeps few links', async (ctx) => {
    if (!gpu) return ctx.skip('No native adapter');
    const mesh = box(deep, 20);
    // Even light shows that none is lost; light from below only, that the weak links from far away are
    // there; a spot of light, that links still know where on a side they end.
    const spot = (v: number) =>
      Number(
        mesh.positions[3 * v + 2]! < 0 && Math.hypot(mesh.positions[3 * v]! + 0.25, mesh.positions[3 * v + 1]!) < 0.2
      );
    const found: { even: Float32Array; below: number[]; spot: Float32Array }[] = [];
    for (const links of [48, 512]) {
      const item = await createBakedSubsurface(gpu, { ...mesh, medium: subsurfaceMedium(milky), walks: 512, links });
      while (item.progress < 1) await frame(gpu, (f) => item.encodeBake(f)).done;
      const below = (await middleOf(item, mesh.positions))[1]!;
      found.push({ even: await shine(item, () => 1), below, spot: await shine(item, spot) });
      item.dispose();
    }
    const [few, many] = found;
    few!.even.forEach((x, i) => i % 4 < 3 && expect(Math.abs(x - many!.even[i]!)).toBeLessThan(0.004));
    const blur = few!.spot.reduce((s, x, i) => s + (i % 4 < 3 ? Math.abs(x - many!.spot[i]!) : 0), 0);
    expect(blur / (0.75 * few!.spot.length)).toBeLessThan(0.011);
    few!.below.forEach((x, c) => expect(Math.abs(x - many!.below[c]!)).toBeLessThan(0.025));
  }, 180_000);

  it('gives the exact colour of a large block from few walks', async (ctx) => {
    if (!gpu) return ctx.skip('No native adapter');
    const colour = [0.3, 0.6, 0.8] as const;
    const item = await bake(box([1, 1, 1], 10), { colour, radius: [0.004, 0.004, 0.004] }, 64);
    const lit = await shine(item, () => 1);
    colour.forEach((c, i) => expect(Math.abs(lit[4 * (5 * 11 + 5) + i]! - c)).toBeLessThan(0.006));
    item.dispose();
  }, 60_000);

  it('draws a finer mesh: the same light through it, and shadows finer than the coarse one', async (ctx) => {
    if (!gpu) return ctx.skip('No native adapter');
    const coarse = box(deep, 12);
    const fine = box(deep, 30);
    const normals = new Float32Array(fine.positions.length);
    const part = normals.length / 18;
    for (let v = 0; v < 6 * part; v++) {
      const f = Math.floor(v / part);
      normals[3 * v + (f >> 1)] = f % 2 ? 1 : -1;
    }
    const detail = { ...fine, normals };
    const make = async (look: Parameters<typeof subsurfaceMedium>[0]) => {
      const item = await createBakedSubsurface(gpu!, {
        ...coarse,
        detail,
        medium: subsurfaceMedium(look),
        walks: 1024,
      });
      while (item.progress < 1) await frame(gpu!, (f) => item.encodeBake(f, 4)).done;
      return item;
    };
    const deepItem = await make(milky);
    close(await middleOf(deepItem, fine.positions), await through(deep, milky), 0.04);
    deepItem.dispose();

    // Light in every other row of fine vertices, 2.5 rows to a coarse one, on something nearly opaque.
    const item = await make({ colour: [0.8, 0.8, 0.8], radius: [0.004, 0.004, 0.004] });
    const row = (v: number) => Math.floor((v % part) / 31);
    const lit = await shine(item, (v) => row(v) % 2);
    const at = (r: number) => lit[4 * (5 * part + r * 31 + 15)]!;
    for (let r = 9; r < 21; r += 2) expect(at(r)).toBeGreaterThan(at(r + 1) + 0.3);
    item.dispose();
  }, 180_000);

  it('finishes every vertex, and light adds up', async (ctx) => {
    if (!gpu) return ctx.skip('No native adapter');
    const mesh = box([1, 0.7, 0.4], 9);
    const item = await bake(mesh, { colour: [0.7, 0.7, 0.7], radius: [0.1, 0.05, 0.02] }, 1024);
    const all = await shine(item, () => 1);
    const half = await shine(item, (v) => (v % 2 ? 1 : 0));
    const rest = await shine(item, (v) => (v % 2 ? 0 : 1));
    for (let i = 0; i < all.length; i++) {
      if (i % 4 === 3) continue;
      expect(all[i]).toBeGreaterThan(0.5);
      expect(all[i]).toBeLessThan(1.05);
      expect(Math.abs(half[i]! + rest[i]! - all[i]!)).toBeLessThan(2e-4);
    }
    item.dispose();
  }, 60_000);

  it('starts clean when the material changes in the middle of a bake', async (ctx) => {
    if (!gpu) return ctx.skip('No native adapter');
    const mesh = box([1, 1, 1], 8);
    const before = subsurfaceMedium({ colour: [0.8, 0.8, 0.8], radius: [0.1, 0.05, 0.03] });
    const after = { colour: [0.4, 0.5, 0.6], radius: [0.05, 0.05, 0.05] } as const;
    const expected = await shine(await bake(mesh, after, 1024), () => 1);
    const item = await createBakedSubsurface(gpu, { ...mesh, medium: before, walks: 1024 });
    while (!item.fresh) await frame(gpu, (f) => item.encodeBake(f)).done;
    // Half of the walks of the first rows are counted, and then not needed.
    await frame(gpu, (f) => item.encodeBake(f)).done;
    item.set({ medium: subsurfaceMedium(after) });
    while (item.progress < 1) await frame(gpu, (f) => item.encodeBake(f)).done;
    const lit = await shine(item, () => 1);
    lit.forEach((x, i) => expect(Math.abs(x - expected[i]!)).toBeLessThan(1e-4));
    item.dispose();
  }, 60_000);

  it('fades from one bake to the next at the pace the caller sets', async (ctx) => {
    if (!gpu) return ctx.skip('No native adapter');
    const mesh = box([1, 1, 1], 6);
    const look = (c: number) => ({ colour: [c, c, c] as const, radius: [0.02, 0.02, 0.02] as const });
    const item = await bake(mesh, look(0.8), 256);
    expect(item.version).toBe(2); // the rough bake, then the full one
    const before = await shine(item, () => 1);
    item.set({ medium: subsurfaceMedium(look(0.2)) });
    while (item.progress < 1) await frame(gpu!, (f) => item.encodeBake(f)).done;
    expect(item.version).toBe(4);
    await frame(gpu, (f) => item.encode(f, 0.5)).done;
    const middle = new Float32Array(await item.scattered.read());
    await frame(gpu, (f) => item.encode(f)).done;
    const after = new Float32Array(await item.scattered.read());
    for (let i = 0; i < after.length; i += 4) {
      expect(after[i]).toBeLessThan(0.6 * before[i]!);
      expect(middle[i]).toBeCloseTo((before[i]! + after[i]!) / 2, 4);
    }
    expect(() => item.encode({} as never, 2)).toThrow('blend');
    item.dispose();
  }, 60_000);

  it('hides a seam where vertices are doubled, and keeps a sharp edge', async (ctx) => {
    if (!gpu) return ctx.skip('No native adapter');
    const { positions, normals, indices } = shapes(0.12);
    const look = { colour: [0.8, 0.8, 0.8], radius: [0.1, 0.05, 0.03] } as const;
    const item = await bake({ positions, indices }, look, 256);
    // A lamp from one side, so neighbours differ if they do not follow the same walks.
    const lit = await shine(item, (v) => Math.max(0, normals[3 * v]!));
    const seen = new Map<string, number>();
    let [seams, edges, different] = [0, 0, 0];
    for (let v = 0; v < positions.length / 3; v++) {
      const key = `${positions[3 * v]},${positions[3 * v + 1]},${positions[3 * v + 2]}`;
      const twin = seen.get(key);
      if (twin === undefined) {
        seen.set(key, v);
        continue;
      }
      const along = [0, 1, 2].reduce((s, k) => s + normals[3 * v + k]! * normals[3 * twin + k]!, 0);
      const gap = Math.max(...[0, 1, 2].map((c) => Math.abs(lit[4 * v + c]! - lit[4 * twin + c]!)));
      if (along > 0.99) {
        seams++;
        expect(gap).toBeLessThan(1e-3);
      } else {
        edges++;
        if (gap > 1e-3) different++;
      }
    }
    expect(seams).toBeGreaterThan(20);
    expect(different).toBeGreaterThan(edges / 2);
    item.dispose();
  }, 60_000);

  it('is not held up by triangles without an area', async (ctx) => {
    if (!gpu) return ctx.skip('No native adapter');
    const mesh = box([1, 1, 1], 6);
    // Collapse a few cells into lines and points.
    for (const v of [8, 9, 10]) mesh.positions.copyWithin(3 * v, 0, 3);
    const started = performance.now();
    const item = await bake(mesh, { colour: [0.7, 0.7, 0.7], radius: [0.1, 0.1, 0.1] }, 256);
    const lit = await shine(item, () => 1);
    expect(performance.now() - started).toBeLessThan(10_000);
    expect(lit.every(Number.isFinite)).toBe(true);
    item.dispose();
  }, 60_000);

  it('carries light through a thin plate, red furthest', async (ctx) => {
    if (!gpu) return ctx.skip('No native adapter');
    const mesh = box([2, 2, 0.1], 16);
    const item = await bake(mesh, { colour: [0.8, 0.8, 0.8], radius: [0.1, 0.05, 0.025] });
    const vertices = mesh.positions.length / 3;
    const lit = await shine(item, (v) => (v >= vertices - 289 ? 1 : 0)); // only the +z face
    const back = 4 * (vertices - 578 + 8 * 17 + 8);
    const front = 4 * (vertices - 289 + 8 * 17 + 8);
    expect(lit[back]).toBeGreaterThan(lit[back + 1]!);
    expect(lit[back + 1]).toBeGreaterThan(lit[back + 2]!);
    // The slab's exact shares, by photon counting: thickness 1, 2 and 4 mean free paths.
    const { slabPhotons } = await import('../random-walk-subsurface/reference');
    const albedo = subsurfaceMedium({ colour: [0.8, 0.8, 0.8], radius: [1, 1, 1] }).albedo[0];
    [1, 2, 4].forEach((depth, c) => {
      const photons = slabPhotons(albedo, depth, 300_000);
      expect(Math.abs(lit[back + c]! - photons.through)).toBeLessThan(0.02);
      expect(Math.abs(lit[front + c]! - photons.back)).toBeLessThan(0.02);
    });
    item.dispose();
  }, 60_000);
});
