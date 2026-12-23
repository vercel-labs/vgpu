import { compute, init, storage } from 'vgpu/node';
import { expect, it } from 'vitest';
import { buildLightTree } from './light-tree';
import { chances } from './reference';
import probe from './probe.wgsl';

it('picks lights as often as the reference says, and knows the chance of each', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    ctx.skip(String(error));
  });
  if (!gpu) return;
  try {
    const lights = Array.from({ length: 37 }, (_, i) => {
      const c = [Math.cos(i * 2.4) * (0.3 + i * 0.1), 0.2 + (i % 7) * 0.3, Math.sin(i * 2.4) * (0.3 + i * 0.1)];
      return { low: c.map((v) => v - 0.03), high: c.map((v) => v + 0.03), power: 1 + (i % 5) };
    });
    const tree = buildLightTree(lights);
    const count = 4096;
    const point = [0.3, 0, -0.2],
      normal = [0.6, 0.8, 0];
    const input = new Float32Array(count * 8);
    for (let i = 0; i < count; i++) input.set([...point, (i + 0.5) / count, ...normal, 0], 8 * i);
    const upload = (data: ArrayBuffer | ArrayBufferView<ArrayBuffer>) => {
      const b = storage(gpu, data.byteLength, 'read');
      b.write(data);
      return b;
    };
    const answers = storage(gpu, count * 16);
    const kernel = compute(gpu, probe, {
      set: { nodes: upload(tree.nodes), paths: upload(tree.paths), queries: upload(input), answers },
    });
    kernel.dispatch(count / 64);
    const raw = await answers.read();
    const words = new Uint32Array(raw),
      floats = new Float32Array(raw);
    const expected = chances(tree, point, normal);
    const seen = new Array<number>(lights.length).fill(0);
    let walked = 0;
    for (let i = 0; i < count; i++) {
      const [light, chance, left, followed] = [words[4 * i]!, floats[4 * i + 1]!, floats[4 * i + 2]!, floats[4 * i + 3]!];
      expect(left).toBeGreaterThanOrEqual(0);
      expect(left).toBeLessThan(1);
      if (chance === 0) continue;
      walked++;
      seen[light] = seen[light]! + 1;
      expect(chance / expected[light]!).toBeCloseTo(1, 3);
      expect(followed / chance).toBeCloseTo(1, 4);
    }
    // Evenly spaced numbers reach each light in proportion, give or take one per turn.
    seen.forEach((n, i) => expect(Math.abs(n - expected[i]! * count), `light ${i}`).toBeLessThan(12));
    expect(walked).toBeGreaterThan(0.8 * count);
    kernel.dispose();
  } finally {
    gpu.dispose();
  }
});
