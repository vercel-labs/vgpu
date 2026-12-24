import type { Gpu, Texture } from 'vgpu';
import { texture } from 'vgpu';

export interface MisEnvironment {
  /** An unwrapped panorama, twice as wide as high, in linear light. rgba16float with copy_src and texture_binding. */
  map: Texture;
  /** Multiplies the light of the map. Default 1. */
  intensity?: number;
  /** Turns the map around the vertical axis, in radians. Default 0. */
  rotation?: number;
  /** What the camera sees behind the scene. The map itself by default. */
  background?: readonly number[];
}

/**
 * Running sums that pick map pixels by brightness: one row per map row, then a last
 * row that picks the row. Pixels near the poles cover less of the sky and count less.
 */
export function environmentSums(pixels: Float32Array, [width, height]: readonly [number, number], columns = 256, rows = 128) {
  const weights = new Float64Array(columns * rows);
  // Average the map under each cell; a map with fewer pixels than cells covers several with one.
  for (let y = 0; y < rows; y++) {
    const area = Math.sin((Math.PI * (y + 0.5)) / rows);
    const top = Math.floor((y * height) / rows),
      bottom = Math.max(top + 1, Math.floor(((y + 1) * height) / rows));
    for (let x = 0; x < columns; x++) {
      const left = Math.floor((x * width) / columns),
        right = Math.max(left + 1, Math.floor(((x + 1) * width) / columns));
      let sum = 0;
      for (let v = top; v < bottom; v++)
        for (let u = left; u < right; u++) {
          const i = 4 * (v * width + u);
          const luma = 0.2126 * pixels[i]! + 0.7152 * pixels[i + 1]! + 0.0722 * pixels[i + 2]!;
          if (Number.isFinite(luma)) sum += Math.max(0, luma);
        }
      weights[y * columns + x] = (area * sum) / ((bottom - top) * (right - left));
    }
  }
  const total = weights.reduce((a, b) => a + b, 0);
  // Leave every direction some chance, so the edge of a bright patch is never missed.
  const floor = total > 0 ? (0.02 * total) / weights.length : 1;
  const sums = new Float32Array(columns * (rows + 1)).fill(1);
  const down = new Float64Array(rows);
  let all = 0;
  for (let y = 0; y < rows; y++) {
    let row = 0;
    for (let x = 0; x < columns; x++) row += weights[y * columns + x]! + floor;
    let run = 0;
    for (let x = 0; x < columns; x++) sums[y * columns + x] = (run += (weights[y * columns + x]! + floor) / row);
    sums[y * columns + columns - 1] = 1;
    down[y] = all += row;
  }
  for (let y = 0; y < rows; y++) sums[rows * columns + y] = y === rows - 1 ? 1 : down[y]! / all;
  return sums;
}

function image(gpu: Gpu, size: [number, number], format: GPUTextureFormat, data: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>) {
  const t = texture(gpu, { kind: '2d', size, format, usage: ['texture_binding', 'copy_dst'], label: 'mis-environment' });
  gpu.gpu.queue.writeTexture({ texture: t.gpu }, data, { bytesPerRow: data.byteLength / size[1] }, size);
  return t;
}

/** Read the map once and prepare it for sampling. Without one, everything outside the scene is black. */
export async function environmentLight(gpu: Gpu, options?: MisEnvironment) {
  if (!options) {
    const map = image(gpu, [1, 1], 'rgba16float', new Uint16Array(4));
    const sums = image(gpu, [1, 1], 'r32float', new Float32Array([1]));
    return {
      map,
      sums,
      strength: 0,
      rotation: 0,
      background: [0, 0, 0, 1],
      dispose() {
        map.destroy();
        sums.destroy();
      },
    };
  }
  const { map, intensity = 1, rotation = 0, background } = options;
  if (map.kind !== '2d' || map.size[0] !== 2 * map.size[1]!) throw new RangeError('mis-path-tracer: invalid environment.map size');
  if (!(intensity >= 0 && Number.isFinite(intensity)) || !Number.isFinite(rotation))
    throw new RangeError('mis-path-tracer: invalid environment');
  const pixels = await map.readFloats({ mipLevel: 0, region: 'all' });
  const sums = image(gpu, [256, 129], 'r32float', environmentSums(pixels, map.size as [number, number]));
  return {
    map,
    sums,
    strength: intensity,
    rotation,
    background: background ? [...background, 1] : [0, 0, 0, 0],
    dispose() {
      sums.destroy();
    },
  };
}
