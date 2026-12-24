import type { Gpu, Surface } from 'vgpu';
import { composeMatrix, multiplyMatrices } from 'vgpu/scene';
import type { InstancedBvhUpdate } from '../../instanced-bvh/instanced-bvh';
import { createMisView } from '../../mis-path-tracer/view';
import { model } from './model';

export const exposure = 1.06;
const product = (a: ArrayLike<number>, b: ArrayLike<number>) => multiplyMatrices(a, b, new Float32Array(16));
function hinge(x: number, y: number, degrees: number) {
  const turn = composeMatrix(
    { position: [x, y, 0], rotation: [0, 0, (degrees * Math.PI) / 180] },
    new Float32Array(16),
  );
  const offset = composeMatrix({ position: [-x, -y, 0] }, new Float32Array(16));
  return product(turn, offset);
}

/** Always start with the exported rest matrices. The wrist follows the elbow. */
export function pose(arm: number, tilt: number): InstancedBvhUpdate {
  const elbow = hinge(-1.035, 1.59, Math.max(-18, Math.min(18, arm)));
  const wrist = product(elbow, hinge(0.69, 2.46, Math.max(-24, Math.min(24, tilt))));
  const transforms = model.parts.flatMap((part, instanceId) => {
    if (!('group' in part)) return [];
    return [{ instanceId, world: product(part.group === 'arm' ? elbow : wrist, part.world) }];
  });
  return { transforms };
}

const bell = model.parts.findIndex((part) => part.name === 'spun bell and wired hem');
const overview = [0.48, 1, 0.03] as const;

/** Blend toward the bell as the lens moves in. Its local +Z runs from the neck to the lip. */
export function focusPoint(update: InstancedBvhUpdate, distance: number) {
  const world = update.transforms.find((t) => t.instanceId === bell)!.world;
  const t = Math.min(1, Math.max(0, (6.2 - distance) / 3.25));
  const blend = t * t * (3 - 2 * t);
  return overview.map((value, i) => value + blend * (world[12 + i]! + 0.45 * world[8 + i]! - value));
}

export const initialPose = { arm: -3, tilt: -8 };

/** The bulb is the only warm source. Leave the studio lights on for the unlit comparison. */
export async function createScene(gpu: Gpu, output: [number, number] | Surface, lit = true) {
  const parts = model.parts.map((part) =>
    'emission' in part ? { ...part, emission: lit ? [530, 264, 102] : [0, 0, 0] } : part,
  );
  const wall: [number, number, number] = [0.19, 0.22, 0.22];
  const view = await createMisView(
    gpu,
    { ...model, parts, eye: [2.85, 3.35, 6.45], aim: overview, fov: 28, fitAspect: 1.12 },
    [
      { center: [0, 0, 0], halfSize: [35, 35], color: wall },
      { center: [0, 0, -10], halfSize: [30, 30], rotation: [Math.PI / 2, 0, 0], color: wall },
      { center: [-2, 5.65, 2], halfSize: [2, 1.9], rotation: [0.42, 0, -0.31], emission: [4.5, 4.5, 4.5] },
      { center: [5.4, 5, -2.5], halfSize: [1, 2], rotation: [-0.34, 0, 0.54], emission: [9.2, 12, 14.7] },
    ],
    output,
    { density: 1.4 },
  );
  // Direct illumination and glossy emitter reflections converge without the noisy
  // second bounce from the inside of the shade. The shadow ray still tests the rim.
  view.tracer.set({ bounces: 1 });
  view.tracer.setTransforms(pose(initialPose.arm, initialPose.tilt));
  return view;
}
