import { effect, storage, type Frame, type Gpu, type StorageBuffer, type Surface, type Target } from 'vgpu';
import { buildLightTree } from '../light-tree';
import shader from './compare.wgsl';

const count = 500;
const colors = [
  [1, 0.42, 0.14],
  [1, 0.75, 0.42],
  [0.2, 0.52, 1],
  [1, 0.2, 0.42],
];

/** 500 lamps drift over a floor. The tree is built again for every frame. */
export async function createSceneView(gpu: Gpu) {
  const nodes = storage(gpu, (2 * count - 1) * 32, 'read');
  const table = storage(gpu, count * 32, 'read');
  const view = effect(gpu, shader, { label: 'light-tree-compare', set: { nodes, lights: table } });
  const data = new Float32Array(count * 8);
  let frames = 0;
  return {
    encode(frame: Frame, output: Target | Surface, time: number) {
      const lights = Array.from({ length: count }, (_, i) => {
        // A sunflower layout, which has no rows to distract from the noise.
        const r = 0.23 * Math.sqrt(i + 0.5),
          a = i * 2.39996 + 0.05 * time;
        const at = [r * Math.cos(a), 0.1 + 0.07 * Math.sin(1.7 * i + time), r * Math.sin(a) * 0.9];
        const power = 0.4 + 1.6 * ((i * 0.618) % 1) ** 3;
        data.set([...at, 0.022, ...colors[i % colors.length]!.map((v) => v * power), power], 8 * i);
        return { low: at.map((v) => v - 0.022), high: at.map((v) => v + 0.022), power };
      });
      table.write(data);
      nodes.write(buildLightTree(lights).nodes);
      view.set({ view: { size: [output.size[0], output.size[1]], count, frame: frames++ } });
      frame.pass(output, view);
    },
    dispose() {
      view.dispose();
      for (const b of [nodes, table]) (b as StorageBuffer & { destroy?: () => void }).destroy?.();
    },
  };
}
