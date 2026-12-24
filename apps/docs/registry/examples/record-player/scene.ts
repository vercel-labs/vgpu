import type { Gpu, Surface } from 'vgpu';
import { composeMatrix, multiplyMatrices } from 'vgpu/scene';
import { createMisView } from '../../mis-path-tracer/view';
import { buildModel, pivot, reach, recordTop, spindle, sunward } from './model';
import { paintRoom, paintTextures } from './textures';

export const exposure = 1.12;
const elevation = 0.66;
const sun = [sunward[0] * Math.cos(elevation), Math.sin(elevation), sunward[1] * Math.cos(elevation)] as const;

/** The angle that puts the needle this far from the spindle. */
export function armAngle(radius: number) {
  const x = spindle[0] - pivot[0],
    z = spindle[2] - pivot[2];
  const d = Math.hypot(x, z);
  return Math.atan2(x, z) + Math.acos((d * d + reach * reach - radius * radius) / (2 * d * reach));
}
export const leadIn = 1.43;
export const runOut = 0.66;

export interface Pose {
  /** How far the platter has turned, in radians. Records play clockwise, so it falls. */
  turn: number;
  /** The arm's angle in radians: 0 on its rest, armAngle(radius) over the record. */
  arm: number;
  /** 0 with the needle in the groove, 1 lifted clear. */
  lift: number;
}
export const rest: Pose = { turn: 0.55, arm: 0, lift: 0 };
export const playing: Pose = { turn: 0.55, arm: armAngle(1.16), lift: 0 };

/** `maps` is how many pixels wide to paint each texture. A software renderer needs them small. */
export async function createScene(gpu: Gpu, output: [number, number] | Surface, { maps = 1024 } = {}) {
  const model = buildModel();
  const textures = await paintTextures(gpu, maps);
  const room = paintRoom(gpu, sun);
  const view = await createMisView(
    gpu,
    { ...model, eye: [3.5, 4.75, 6.55], aim: [-0.5, 0.72, 0.1], fov: 30, fitAspect: 1.3 },
    [],
    output,
    { textures, environment: { map: room }, bounces: 2 },
  );
  const groups = new Map<string, { id: number; local: ArrayLike<number> }[]>();
  model.parts.forEach(({ group, world }, id) => {
    if (group && group !== 'room') groups.set(group, [...(groups.get(group) ?? []), { id, local: world }]);
  });
  const place = (group: string, base: Float32Array) =>
    groups.get(group)!.map(({ id, local }) => ({ instanceId: id, world: multiplyMatrices(base, local, new Float32Array(16)) }));
  let shown: Pose | undefined;
  return {
    ...view,
    /** Which moving group a part belongs to, by the ID that `tracer.query` reports. */
    groupOf: (id: number) => model.parts[id]?.group,
    nameOf: (id: number) => model.parts[id]?.name,
    /** The needle rests on the vinyl at lift 0 when it is over the record, and on the clip otherwise. */
    pose(next: Pose) {
      const spun = shown?.turn !== next.turn,
        swung = shown?.arm !== next.arm || shown?.lift !== next.lift;
      if (spun) {
        const base = composeMatrix({ position: spindle, rotation: [0, next.turn, 0] }, new Float32Array(16));
        // A record that turns in place changes no light, only what is printed on it.
        view.tracer.setTransforms({ transforms: [...place('platter', base), ...place('record', base)] }, { relights: !shown });
      }
      if (swung) {
        // Rotating about x lowers the front. The needle sits 0.275 below the pivot when level.
        const level = Math.asin((spindle[1] + recordTop - 0.012 - (pivot[1] - 0.275)) / reach);
        const base = composeMatrix({ position: pivot, rotation: [-level - 0.06 * next.lift, next.arm, 0] }, new Float32Array(16));
        // While it plays, the arm creeps in too slowly for its shadow to be worth a new start.
        const creeps = !!shown && shown.lift === next.lift && Math.abs(shown.arm - next.arm) < 0.0004;
        view.tracer.setTransforms({ transforms: place('arm', base) }, { relights: !creeps });
      }
      shown = { ...next };
    },
    dispose() {
      view.dispose();
      room.destroy();
      textures.dispose();
    },
  };
}
