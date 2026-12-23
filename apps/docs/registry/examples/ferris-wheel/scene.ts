import { compute, frame, texture, type Gpu, type Surface } from 'vgpu';
import { composeMatrix, multiplyMatrices } from 'vgpu/scene';
import { createMisTextures, fillMisTextures } from '../../mis-path-tracer/textures';
import { createMisView } from '../../mis-path-tracer/view';
import { buildModel, cabins, centre, radius, type Bulb } from './model';
import duskShader from './passes/dusk.wgsl';
import paintShader from './passes/paint.wgsl';

export const exposure = 1.3;
export const patterns = ['Steady', 'Waves', 'Chase', 'Twinkle'] as const;
export type Pattern = (typeof patterns)[number];

/** How bright a bulb is at a time, from 0 to 1. Every pattern averages well below 1, so none dims the square. */
export function brightness({ along, string, kind, id }: Bulb, pattern: Pattern, seconds: number) {
  if (pattern === 'Steady' || kind === 'steady') return 1;
  const turn = (v: number) => v - Math.floor(v);
  if (pattern === 'Waves') {
    const wave = kind === 'spoke' ? along * 0.9 - seconds * 0.42 + string / 16 : along * 3 - seconds * 0.3;
    return 0.22 + 0.78 * (0.5 + 0.5 * Math.cos(2 * Math.PI * wave)) ** 2;
  }
  if (pattern === 'Chase') {
    const wave = kind === 'spoke' ? along + (string % 4) / 4 - seconds * 0.9 : along * 12 - seconds * 1.3;
    return turn(wave) > 0.62 ? 1 : 0.12;
  }
  const own = Math.sin(id * 127.1) * 43758.5;
  return 0.2 + 0.8 * Math.max(0, Math.sin(seconds * (1.6 + 1.8 * turn(own)) + 40 * turn(own * 1.7))) ** 3;
}

function paint(gpu: Gpu, size: number) {
  const color = createMisTextures(gpu, { size, layers: 3, label: 'ferris-wheel-color' });
  const detail = createMisTextures(gpu, { size, layers: 3, label: 'ferris-wheel-detail' });
  const kernel = compute(gpu, paintShader, { label: 'ferris-wheel-paint' });
  [color, detail].forEach((map, half) => {
    const level = map.createView({ dimension: '2d-array', mipLevelCount: 1 });
    for (let layer = 0; layer < 3; layer++) {
      kernel.set({ map: level, paint: { layer, kind: 3 * half + layer } });
      frame(gpu, (f) => f.computePass({ label: 'paint' }, (pass) => pass.dispatch(kernel, size / 8, size / 8)));
    }
    fillMisTextures(gpu, map, { color: !half });
  });
  kernel.dispose();
  const sky = texture(gpu, {
    kind: '2d',
    size: [1024, 512],
    format: 'rgba16float',
    usage: ['storage_binding', 'texture_binding', 'copy_src'],
    label: 'ferris-wheel-dusk',
  });
  const dusk = compute(gpu, duskShader, { label: 'ferris-wheel-dusk', set: { map: sky } });
  frame(gpu, (f) => f.computePass({ label: 'dusk' }, (pass) => pass.dispatch(dusk, 128, 64)));
  dusk.dispose();
  return { color, detail, sky };
}

export interface Pose {
  /** How far the wheel has turned, in radians. */
  turn: number;
  /** How far the cabins swing from hanging straight, in radians. */
  sway: number;
  pattern: Pattern;
  /** For the running patterns. */
  seconds: number;
}
export const rest: Pose = { turn: 0.11, sway: 0, pattern: 'Waves', seconds: 2.2 };

/** `maps` is how many pixels wide to paint each texture. A software renderer needs them small. */
export async function createScene(gpu: Gpu, output: [number, number] | Surface, { maps = 1024 } = {}) {
  const model = buildModel();
  const painted = paint(gpu, maps);
  const view = await createMisView(
    gpu,
    { ...model, eye: [4.1, 0.82, 9.7], aim: [0.52, 1.42, 0], fov: 45, fitAspect: 1.1 },
    [],
    output,
    {
      textures: painted,
      environment: { map: painted.sky },
      bounces: 2,
      indirectLimit: 4,
      glow: { intensity: 0.1, radius: 1 },
    },
  );
  const turning = model.parts.flatMap(({ group, cabin, world }, instanceId) => (group ? [{ instanceId, group, cabin, world }] : []));
  let shown: Pose | undefined;
  return {
    ...view,
    lights: model.bulbs.length,
    groupOf: (id: number) => model.parts[id]?.group,
    pose(next: Pose) {
      if (!shown || shown.turn !== next.turn || shown.sway !== next.sway) {
        const wheel = composeMatrix({ position: centre, rotation: [0, 0, next.turn] }, new Float32Array(16));
        const hang = Array.from({ length: cabins }, (_, c) => {
          const a = next.turn + (c * 2 * Math.PI) / cabins;
          return composeMatrix(
            {
              position: [centre[0] + radius * Math.cos(a), centre[1] + radius * Math.sin(a), centre[2]],
              rotation: [0, 0, next.sway * (1 + 0.25 * Math.sin(c * 2.3))],
            },
            new Float32Array(16),
          );
        });
        view.tracer.setTransforms({
          transforms: turning.map(({ instanceId, cabin, world }) => ({
            instanceId,
            world: multiplyMatrices(cabin === undefined ? wheel : hang[cabin]!, world, new Float32Array(16)),
          })),
        });
      }
      if (!shown || shown.pattern !== next.pattern || (next.pattern !== 'Steady' && shown.seconds !== next.seconds))
        view.tracer.setEmission(
          model.bulbs
            .filter(({ kind }) => kind !== 'steady')
            .map((bulb) => {
              const level = brightness(bulb, next.pattern, next.seconds);
              return { instanceId: bulb.id, emission: bulb.emission.map((v) => v * level) };
            }),
        );
      shown = { ...next };
    },
    dispose() {
      view.dispose();
      painted.color.destroy();
      painted.detail.destroy();
      painted.sky.destroy();
    },
  };
}
