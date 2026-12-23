import type { Gpu, Surface } from 'vgpu';
import type { InstancedBvhUpdate } from '../../instanced-bvh/instanced-bvh';
import { createMisView } from '../../mis-path-tracer/view';
import { model } from './model';

export const exposure = 1.02;
export const groups = model.parts.map((p) => ('group' in p ? p.group : undefined));
const switches = new Map<string, number[]>();
groups.forEach((code, i) => {
  if (!code) return;
  if (!switches.has(code)) switches.set(code, []);
  switches.get(code)!.push(i);
});
export const keys = [...switches.keys()];

/** The guides stop the cap after 3.92 mm. Both cap and ink move down local Y. */
export function press(code: string, depth: number): InstancedBvhUpdate {
  const distance = 0.03708 * Math.min(1, Math.max(0, depth));
  const transforms = (switches.get(code) ?? []).map((instanceId) => {
    const world = new Float32Array(model.parts[instanceId]!.world);
    for (let i = 0; i < 3; i++) world[12 + i] = world[12 + i]! - distance * world[4 + i]!;
    return { instanceId, world };
  });
  return { transforms };
}

export function createScene(gpu: Gpu, output: [number, number] | Surface) {
  // The pin-sized indicator is a coloured insert, not a third studio light.
  const parts = model.parts.map((part) => ({ ...part, emission: [0, 0, 0] }));
  return createMisView(
    gpu,
    { ...model, parts },
    [
      { center: [0, 0, 0], halfSize: [60, 60], color: [0.23, 0.32, 0.4] },
      { center: [0, 0, -8], halfSize: [60, 60], rotation: [Math.PI / 2, 0, 0], color: [0.23, 0.32, 0.4] },
      { center: [-2.6, 4.4, 1.6], halfSize: [2.4, 1.5], rotation: [0.27, 0, -0.42], emission: [7.6, 7.4, 7.1] },
      { center: [2.6, 4.05, -3.2], halfSize: [1.75, 0.6], rotation: [-0.6, 0, 0.32], emission: [11.6, 13.2, 15] },
    ],
    output,
  );
}
