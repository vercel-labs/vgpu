import { compute, frame, storage, texture, type Gpu } from 'vgpu';
import { createMisTextures, fillMisTextures } from '../../mis-path-tracer/textures';
import { lettering } from './lettering';
import paintShader from './passes/paint.wgsl';
import roomShader from './passes/room.wgsl';

const label = lettering([
  { text: 'SLOW LIGHT', at: [0.5, 0.655], height: 0.062, spacing: 0.4 },
  { text: 'THE BOUNCES', at: [0.5, 0.755], height: 0.034, spacing: 0.45 },
  { text: 'SIDE A', at: [0.215, 0.535], height: 0.03 },
  { text: '33 1/3', at: [0.785, 0.535], height: 0.03 },
  { text: 'VGPU RECORDS', at: [0.5, 0.86], height: 0.026, spacing: 0.45 },
]);
const sleeve = lettering([
  { text: 'SLOW LIGHT', at: [0.5, 0.118], height: 0.062, spacing: 0.5 },
  { text: 'THE BOUNCES', at: [0.5, 0.205], height: 0.024, spacing: 1.1 },
]);
/** Layer order matches `color` and `detail` in model.ts; the number is the kind in paint.wgsl. */
const colors = [0, 1, 2, 3, 4];
const details = [5, 6, 7, 8, 9, 10, 11];

/** Paint every map once. Takes a moment on the GPU and downloads nothing. */
export async function paintTextures(gpu: Gpu, size: number) {
  const color = createMisTextures(gpu, { size, layers: colors.length, label: 'record-player-color' });
  const detail = createMisTextures(gpu, { size, layers: details.length, label: 'record-player-detail' });
  const kernel = compute(gpu, paintShader, { label: 'record-player-paint' });
  await kernel.compile();
  for (const [map, kinds] of [
    [color, colors],
    [detail, details],
  ] as const) {
    const level = map.createView({ dimension: '2d-array', mipLevelCount: 1 });
    for (const [layer, kind] of kinds.entries()) {
      const text = kind === 2 ? sleeve : label;
      const strokes = storage(gpu, text.byteLength, 'read');
      strokes.write(text);
      kernel.set({ map: level, strokes, paint: { layer, kind, marks: text.length / 4 } });
      frame(gpu, (f) => f.computePass({ label: 'paint' }, (pass) => pass.dispatch(kernel, size / 8, size / 8)));
      await gpu.settled();
      (strokes as typeof strokes & { destroy?: () => void }).destroy?.();
    }
    fillMisTextures(gpu, map, { color: map === color });
  }
  kernel.dispose();
  return {
    color,
    detail,
    dispose() {
      color.destroy();
      detail.destroy();
    },
  };
}

/** The room and the sky as one panorama. `sun` points toward the sun. */
export function paintRoom(gpu: Gpu, sun: readonly [number, number, number]) {
  const size: [number, number] = [2048, 1024];
  const map = texture(gpu, {
    kind: '2d',
    size,
    format: 'rgba16float',
    usage: ['storage_binding', 'texture_binding', 'copy_src'],
    label: 'record-player-room',
  });
  const kernel = compute(gpu, roomShader, {
    label: 'record-player-room',
    set: { map, room: { sun, size: 0.0125, light: [19500, 12000, 6100], sky: 1 } },
  });
  frame(gpu, (f) => f.computePass({ label: 'room' }, (pass) => pass.dispatch(kernel, size[0] / 8, size[1] / 8)));
  kernel.dispose();
  return map;
}
