import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { frame, init, target, type Gpu } from 'vgpu/node';
import { shapes } from '../../baked-subsurface/demo/shapes';
import { materials, statues, studioOf } from './looks';
import { unpackModel } from './model';
import { createScene } from './scene';

const size: [number, number] = [96, 64];

describe('the packed statues', () => {
  for (const [name, { file }] of Object.entries(statues))
    it(`${name} is whole: closed, standing on the floor, with unit normals`, async () => {
      const bytes = Uint8Array.from(await readFile(new URL(`../../../public${file}`, import.meta.url)));
      const { positions, normals, indices, proxy } = await unpackModel(bytes.buffer);
      expect(positions.length).toBe(normals.length);
      expect(positions.length / 3).toBeGreaterThan(250_000);
      expect(proxy!.positions.length / 3).toBeLessThan(50_000);
      for (const mesh of [{ positions, indices }, proxy!]) {
        const count = mesh.positions.length / 3;
        // In a closed surface every edge is walked exactly once each way.
        const edges = new Set<number>();
        let [volume, lowest] = [0, Infinity];
        for (let i = 0; i < mesh.indices.length; i += 3) {
          const [a, b, c] = [mesh.indices[i]!, mesh.indices[i + 1]!, mesh.indices[i + 2]!];
          edges
            .add(a * count + b)
            .add(b * count + c)
            .add(c * count + a);
          const p = (v: number, k: number) => mesh.positions[3 * v + k]!;
          volume +=
            (p(a, 0) * (p(b, 1) * p(c, 2) - p(b, 2) * p(c, 1)) +
              p(a, 1) * (p(b, 2) * p(c, 0) - p(b, 0) * p(c, 2)) +
              p(a, 2) * (p(b, 0) * p(c, 1) - p(b, 1) * p(c, 0))) /
            6;
          lowest = Math.min(lowest, p(a, 1));
        }
        expect(edges.size).toBe(mesh.indices.length);
        let open = 0;
        for (const edge of edges) if (!edges.has((edge % count) * count + Math.floor(edge / count))) open++;
        expect(open).toBe(0);
        expect(volume).toBeGreaterThan(0.1);
        expect(Math.abs(lowest)).toBeLessThan(0.02);
      }
      let worst = 0;
      for (let v = 0; v < normals.length; v += 3)
        worst = Math.max(worst, Math.abs(Math.hypot(normals[v]!, normals[v + 1]!, normals[v + 2]!) - 1));
      expect(worst).toBeLessThan(1e-5);
    }, 60_000);
  it('says so when a file is something else', async () => {
    const zipped = new Blob([new Uint8Array(64)]).stream().pipeThrough(new CompressionStream('gzip'));
    await expect(unpackModel(await new Response(zipped).arrayBuffer())).rejects.toThrow('not a packed model');
  });
});

describe('on a GPU', () => {
  let gpu: Gpu | undefined;
  beforeAll(async () => {
    gpu = await init({
      requiredLimits: { maxStorageBuffersInVertexStage: 5, maxStorageBuffersInFragmentStage: 6 },
    }).catch(() => undefined);
  });
  afterAll(() => gpu?.dispose());

  it('shows the same picture in real time and path traced, and follows the lamp', async (ctx) => {
    if (!gpu) return ctx.skip('No native adapter');
    const output = target(gpu, { size, format: 'rgba8unorm' });
    const look = studioOf('Eagle', 'Bright', 'Wax');
    Object.assign(look, { distance: 6, look: [0, 0.42, 0], yaw: 0, pitch: 0.5 });
    const scene = await createScene(gpu, { ...shapes(0.09), centimetre: 0.03 }, look, { walks: 512, grid: 128 });
    scene.resize(output);
    while (scene.baked.progress < 1) await frame(gpu, (f) => scene.baked.encodeBake(f, 4)).done;
    const settle = async () => {
      for (let i = 0; i < 24; i++)
        await frame(gpu!, (f) => {
          scene.light(f);
          scene.baked.encode(f);
        }).done;
    };
    const picture = async (split: number) => {
      await frame(gpu!, (f) => {
        scene.render(f);
        scene.develop(f, output, split);
      }).done;
      return (await output.color.read({ mipLevel: 0, region: 'all' })) as Uint8Array;
    };
    await settle();
    const live = Uint8Array.from(await picture(0));
    for (let i = 0; i < 48; i++) await frame(gpu, (f) => scene.trace(f)).done;
    const traced = Uint8Array.from(await picture(1));
    const difference = (a: Uint8Array, b: Uint8Array) => a.reduce((s, x, i) => s + Math.abs(x - b[i]!), 0) / a.length;
    expect(live.some((x, i) => i % 4 < 3 && x > 60)).toBe(true);
    expect(difference(live, traced)).toBeLessThan(5);

    // Nothing changed: the path-traced picture keeps its samples. A moved lamp starts it again.
    scene.set(look);
    expect(scene.samples).toBe(48);
    look.lamps[0].angle += Math.PI;
    scene.set(look);
    expect(scene.samples).toBe(0);
    await settle();
    expect(difference(await picture(0), live)).toBeGreaterThan(5);

    // Without scattering it is plain paint of another colour.
    look.material = { ...structuredClone(materials.Wax), weight: 0, baseColor: [0.02, 0.02, 0.6] };
    scene.set(look);
    await settle();
    const painted = await picture(0);
    const mean = (c: number) => painted.reduce((s, x, i) => s + (i % 4 === c ? x : 0), 0) / (painted.length / 4);
    expect(mean(2)).toBeGreaterThan(mean(0) + 5);
    scene.dispose();
  }, 120_000);
});
