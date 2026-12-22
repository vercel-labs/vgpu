/**
 * Light a cloud of gas: shade from the sun and the sky, and the glow of its own hot parts, for smoke,
 * fire, steam and clouds in a box.
 *
 *   const lighting = await createVolumeLighting(gpu, { medium, origin, extent, sunDirection: [0.4, 0.5, 0.2] });
 *   frame(gpu, (f) => {
 *     // the caller fills `medium`: rgb = light given off per metre, a = extinction per metre
 *     lighting.encode(f);
 *     // then marches its rays, reading lighting.light, and lights its scene from lighting.lamp
 *   });
 */
import { compute, sampler, storage, texture, type Compute, type Frame, type Gpu, type StorageBuffer, type Texture } from 'vgpu';
import rowsShader from './passes/rows.wgsl';
import lampShader from './passes/lamp.wgsl';
import lightShader from './passes/light.wgsl';

export type Vec3 = readonly [number, number, number];

export interface VolumeLightingControls {
  /** Unit vector towards the sun. Default straight up. */
  readonly sunDirection?: Vec3;
  /** How far towards the sun to look for shade, metres. Default the whole box. */
  readonly sunReach?: number;
  /** Radiance of the sky overhead. Default black. */
  readonly sky?: Vec3;
}

export interface VolumeLightingOptions extends VolumeLightingControls {
  /** 3D texture, filterable: rgb light given off per metre, a extinction per metre. */
  readonly medium: Texture;
  /** Lowest corner of the box, metres. */
  readonly origin: Vec3;
  /** Its width, height and depth, metres. */
  readonly extent: Vec3;
  /** Cells of the light grid, 4 to 256 each. Default half of `medium`. */
  readonly size?: Vec3;
  /** Samples per light and cell, 4 to 64. Default 12. */
  readonly steps?: number;
}

export interface VolumeLighting {
  /** rgb: average light from the lamp and the sky; a: optical depth towards the sun. */
  readonly light: Texture;
  /** A `VolumeLamp`: the whole glow as one light, for the caller's own surfaces. */
  readonly lamp: StorageBuffer;
  /** Linear, clamped to the edge. */
  readonly sampler: GPUSampler;
  /** The value of a `VolumeLightingBox` uniform. */
  readonly box: VolumeLightingBoxValue;
  set(controls: VolumeLightingControls): void;
  /** Adds the passes. Call it after `medium` is written, before anything reads `light` or `lamp`. */
  encode(frame: Frame): void;
  dispose(): void;
}

type Triple = [number, number, number];
export interface VolumeLightingBoxValue {
  origin: Triple; pad0: number; extent: Triple; pad1: number; size: Triple; pad2: number;
  sunDirection: Triple; sunReach: number; sky: Triple; steps: number;
}

function fail(field: string, rule: string, got?: unknown): never {
  throw new RangeError(`volumeLighting: ${field} ${rule}${got === undefined ? '' : `, got ${JSON.stringify(got)}`}.`);
}
function vector(field: string, value: unknown, low = -Infinity): Triple {
  if (!Array.isArray(value) || value.length !== 3 || !value.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= low)) {
    fail(field, low === -Infinity ? 'must be three finite numbers' : `must be three numbers of at least ${low}`, value);
  }
  return [...value] as Triple;
}
function whole(field: string, value: number, low: number, high: number): number {
  if (!Number.isInteger(value) || value < low || value > high) fail(field, `must be a whole number from ${low} to ${high}`, value);
  return value;
}

/** The `VolumeLightingBox` uniform. Validates; does not need a GPU. */
export function volumeLightingBoxValue(options: Omit<VolumeLightingOptions, 'medium'> & { readonly size: Vec3 }): VolumeLightingBoxValue {
  const extent = vector('extent', options.extent, 1e-6);
  const sun = vector('sunDirection', options.sunDirection ?? [0, 1, 0]);
  const length = Math.hypot(...sun);
  if (!(length > 1e-9)) fail('sunDirection', 'must not be zero', sun);
  const reach = options.sunReach ?? Math.hypot(...extent);
  if (!(reach >= 0 && Number.isFinite(reach))) fail('sunReach', 'must be a distance in metres', reach);
  const size = vector('size', options.size);
  size.forEach((n, i) => whole(`size[${i}]`, n, 4, 256));
  return {
    origin: vector('origin', options.origin), pad0: 0, extent, pad1: 0, size, pad2: 0,
    sunDirection: sun.map((v) => v / length) as Triple, sunReach: reach, sky: vector('sky', options.sky ?? [0, 0, 0], 0),
    steps: whole('steps', options.steps ?? 12, 4, 64),
  };
}

/** `volumeLightingSun` of the shared WGSL, in doubles. */
export function volumeLightingSunCpu(depth: number, cosine: number): number {
  const phase = (g: number) => (1 - g * g) / (4 * Math.PI * (1 + g * g - 2 * g * cosine) ** 1.5);
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const g = 0.5 ** i;
    sum += 0.45 ** i * (0.65 * phase(0.62 * g) + 0.35 * phase(-0.25 * g)) * Math.exp(-depth * 0.4 ** i);
  }
  return sum;
}

export async function createVolumeLighting(gpu: Gpu, options: VolumeLightingOptions): Promise<VolumeLighting> {
  const { medium } = options;
  const size = options.size ?? (medium.size as readonly number[]).map((n) => Math.max(4, Math.ceil(n / 2))) as unknown as Vec3;
  let settings = { ...options, size };
  let box = volumeLightingBoxValue(settings);
  let disposed = false;
  const samp = sampler(gpu, { minFilter: 'linear', magFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge' });
  const light = texture(gpu, { kind: '3d', size: box.size, format: 'rgba16float', usage: ['texture_binding', 'storage_binding', 'copy_src'], label: 'volume-lighting' });
  const lamp = storage(gpu, 32, 'read-write');
  const rows = storage(gpu, 32 * box.size[1] * box.size[2], 'read-write');
  const kernels: Compute[] = [];
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const k of kernels) k.dispose();
    light.destroy();
    for (const b of [lamp, rows]) (b as { destroy?: () => void }).destroy?.();
  }
  try {
    const sum = compute(gpu, rowsShader, { label: 'volume-lighting-rows', set: { box, medium, samp, rows } });
    const gather = compute(gpu, lampShader, { label: 'volume-lighting-lamp', set: { box, rows, lamp } });
    const shade = compute(gpu, lightShader, { label: 'volume-lighting-light', set: { box, medium, samp, lamp, lightOut: light } });
    kernels.push(sum, gather, shade);
    await Promise.all(kernels.map((k) => k.compile()));
    return {
      light, lamp, sampler: samp,
      get box() { return box; },
      set(controls) {
        if (disposed) throw new Error('volumeLighting: used after dispose().');
        const next = { ...settings, ...controls };
        box = volumeLightingBoxValue(next);
        settings = next;
        for (const k of kernels) k.set({ box });
      },
      encode(frame) {
        if (disposed) throw new Error('volumeLighting: used after dispose().');
        frame.computePass({ label: 'volume-lighting' }, (pass) => {
          pass.dispatch(sum, Math.ceil(box.size[1] / 8), Math.ceil(box.size[2] / 8));
          pass.dispatch(gather, 1);
          pass.dispatch(shade, Math.ceil(box.size[0] / 4), Math.ceil(box.size[1] / 4), Math.ceil(box.size[2] / 4));
        });
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
