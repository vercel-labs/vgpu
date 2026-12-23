import { expect, it } from 'vitest';
import { frame, init, target, storage } from 'vgpu/node';
import { createScene, exposure, groups, keys, press } from './scene';
import { model } from './model';

it('67 keycaps carry their legends down the guide without moving the chassis', () => {
  expect(keys.length).toBe(67);
  expect(model.parts.filter((p) => p.mesh === model.meshes.findIndex((m) => m.name === 'Ceramic 1u'))).toHaveLength(56);
  for (const code of keys) {
    const moved = press(code, 1).transforms;
    expect(moved).toHaveLength(2);
    for (const { instanceId, world } of moved) {
      const rest = model.parts[instanceId]!.world;
      expect(groups[instanceId]).toBe(code);
      expect(world[13]! - rest[13]!).toBeCloseTo(-0.0369389, 6);
      expect(world[14]! - rest[14]!).toBeCloseTo(-0.00323173, 6);
    }
    expect(moved[0]!.world).toEqual(moved[1]!.world);
  }
  expect(press('Enter', 2)).toEqual(press('Enter', 1));
  expect(press('absent', 1).transforms).toEqual([]);
});

it('picks the photographed keyboard and updates the same hierarchy after a keypress', async (ctx) => {
  const gpu = await init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    ctx.skip(String(error));
  });
  if (!gpu) return;
  try {
    const scene = await createScene(gpu, [96, 54]);
    const out = target(gpu, { size: [96, 54], format: 'rgba8unorm' });
    const rays = storage(gpu, 32, 'read'),
      hits = storage(gpu, 24);
    const id = groups.indexOf('Enter');
    const rest = model.parts[id]!.world;
    rays.write(new Float32Array([rest[12]!, 1, rest[14]!, 0, 0, -1, 0, 2]));
    const probe = async () => {
      frame(gpu, (f) => {
        scene.tracer.query(f, { rays, hits, count: 1 });
        scene.encode(f, out, exposure);
      });
      const hit = await hits.read();
      expect(groups[new Uint32Array(hit)[3]!]).toBe('Enter');
      return new Float32Array(hit)[0]!;
    };
    const t = await probe();
    scene.tracer.setTransforms(press('Enter', 1));
    expect(scene.tracer.samples).toBe(0);
    expect((await probe()) - t).toBeCloseTo(0.037, 2);
    scene.dispose();
  } finally {
    gpu.dispose();
  }
});
