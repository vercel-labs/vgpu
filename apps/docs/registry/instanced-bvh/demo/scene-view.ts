import { effect, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createInstancedBvh } from '../instanced-bvh';
import shader from './rings.wgsl';

export const SCENE_VIEW_TIME = 0;

// One tube around the unit circle in XY. The three copies share every triangle.
function ring() {
  const loops = 96;
  const sides = 24;
  const positions = new Float32Array(loops * sides * 3);
  const indices = new Uint32Array(loops * sides * 6);
  for (let i = 0; i < loops; i++) {
    const a = (2 * Math.PI * i) / loops;
    for (let j = 0; j < sides; j++) {
      const b = (2 * Math.PI * j) / sides;
      const r = 1 + 0.235 * Math.cos(b);
      const p = i * sides + j;
      const q = i * sides + ((j + 1) % sides);
      const next = (p + sides) % (loops * sides);
      const diagonal = (q + sides) % (loops * sides);
      positions.set([r * Math.cos(a), r * Math.sin(a), 0.235 * Math.sin(b)], 3 * p);
      indices.set([p, next, q, q, next, diagonal], 6 * p);
    }
  }
  return { meshId: 7, positions, indices };
}

export async function createSceneView(gpu: Gpu) {
  const instances = [0, 1, 2].map((instanceId) => ({ instanceId, meshId: 7 }));
  const scene = await createInstancedBvh(gpu, { meshes: [ring()], instances });
  try {
    const view = effect(gpu, shader, { label: 'instanced-bvh-rings', set: { ...scene.tables } });
    return {
      encode(frame: Frame, output: Target | Surface, time: number) {
        const transforms = instances.map(({ instanceId }) => {
          const x = instanceId - 1;
          const roll = (instanceId === 1 ? -1.06 : 0.51) + 0.22 * Math.sin(time + x * 0.5);
          const c = Math.cos(roll);
          const s = Math.sin(roll);
          const y = 0.12 * Math.sin(time * 1.2 + 2 * x) + 0.24 * x;
          const world = [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, x * 1.28, y, 0, 1];
          return { instanceId, world };
        });
        scene.set({ transforms });
        view.set({ camera: { size: [output.size[0], output.size[1]] } });
        frame.pass(output, view);
      },
      dispose() {
        view.dispose();
        scene.dispose();
      },
    };
  } catch (error) {
    scene.dispose();
    throw error;
  }
}
