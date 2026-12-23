/**
 * Record a 3D texture as it changes, then play it back as an endless loop without a seam: a simulation run once
 * and shown for the price of two texture reads.
 *
 *   const loop = await createVolumeLoop(gpu, { size: [128, 88, 56], frames: 40, overlap: 20, seconds: 80 });
 *   while (!loop.ready) frame(gpu, (f) => { simulate(f, loop.interval); loop.record(f, volume); });
 *   draw.set({ loop_: loop.value, recording: loop.recording, samp: loop.sampler, time });
 *
 * The last `overlap` takes run on past the end and are laid over the first ones, so the loop's end leads
 * straight into its beginning.
 */
import { compute, sampler, texture, type Compute, type Frame, type Gpu, type Texture } from 'vgpu';
import fileShader from './passes/file.wgsl';
import takeShader from './passes/take.wgsl';

type Vec3 = readonly [number, number, number];

export interface VolumeLoopOptions {
  /** Cells of a frame along x, y and z, 4 to 512 each. */
  readonly size: Vec3;
  /** Frames in the loop, 2 to 512. */
  readonly frames: number;
  /** Extra takes that hide the seam, 1 to `frames`. Default half of `frames`. */
  readonly overlap?: number;
  /** Length of the loop, seconds of the recorded thing's own time. */
  readonly seconds: number;
  /**
   * Let the change-over cross the volume from one point to another (0 to 1 on each axis) instead of happening
   * everywhere at once. For something that flows, send it the way it flows and at about its speed.
   */
  readonly sweep?: { readonly from: Vec3; readonly to: Vec3; /** Width of the front, as a share of the overlap. Default 0.35. */ readonly fade?: number };
}
export interface VolumeLoopValue { size: [number, number, number]; frames: number; atlas: [number, number, number]; stack: number; seconds: number; pad0: number; pad1: number; pad2: number }
export interface VolumeLoop {
  /** All frames in one `rgba8unorm` 3D texture; read it with `volumeLoopSample`. */
  readonly recording: Texture;
  /** Linear, clamped to the edge. */
  readonly sampler: GPUSampler;
  /** The value of a `VolumeLoop` uniform. */
  readonly value: VolumeLoopValue;
  /** Seconds between takes. */
  readonly interval: number;
  /** Takes so far, and how many it needs: `frames + overlap`. */
  readonly taken: number;
  readonly takes: number;
  readonly ready: boolean;
  readonly bytes: number;
  /** Add the next take: the source as it is now, any size, filterable, values from 0 to 1. */
  record(frame: Frame, source: Texture): void;
  /** Start a new recording over this one. */
  reset(): void;
  dispose(): void;
}

function fail(field: string, rule: string, got?: unknown): never {
  throw new RangeError(`volumeLoop: ${field} ${rule}${got === undefined ? '' : `, got ${JSON.stringify(got)}`}.`);
}
function whole(field: string, value: number, low: number, high: number): number {
  if (!Number.isInteger(value) || value < low || value > high) fail(field, `must be a whole number from ${low} to ${high}`, value);
  return value;
}
function point(field: string, value: Vec3): [number, number, number] {
  if (!Array.isArray(value) || value.length !== 3 || !value.every(Number.isFinite)) fail(field, 'must be three finite numbers', value);
  return [value[0], value[1], value[2]];
}

/** The `VolumeLoop` uniform. Validates; does not need a GPU. `limit` is the device's `maxTextureDimension3D`. */
export function volumeLoopValue(options: Pick<VolumeLoopOptions, 'size' | 'frames' | 'seconds'>, limit = 2048): VolumeLoopValue {
  const size = point('size', options.size);
  size.forEach((n, i) => whole(`size[${i}]`, n, 4, 512));
  const frames = whole('frames', options.frames, 2, 512);
  if (!(options.seconds > 0 && Number.isFinite(options.seconds))) fail('seconds', 'must be above 0', options.seconds);
  // As few rows as fit, all about equally full, so little of the texture goes unused.
  const rows = Math.ceil(frames / Math.floor(limit / size[2])), stack = Math.ceil(frames / rows);
  if (rows * size[1] > limit) fail('frames', `do not fit in a 3D texture of ${limit} cells a side at this size`, frames);
  return { size, frames, atlas: [size[0], rows * size[1], stack * size[2]], stack, seconds: options.seconds, pad0: 0, pad1: 0, pad2: 0 };
}

export async function createVolumeLoop(gpu: Gpu, options: VolumeLoopOptions): Promise<VolumeLoop> {
  const value = volumeLoopValue(options, gpu.device.gpu.limits.maxTextureDimension3D);
  const { size, frames, atlas } = value;
  const overlap = whole('overlap', options.overlap ?? Math.ceil(frames / 2), 1, frames);
  const { sweep } = options;
  const start = sweep ? point('sweep.from', sweep.from) : [0, 0, 0] as const, finish = sweep ? point('sweep.to', sweep.to) : [0, 0, 0] as const;
  const fade = sweep ? sweep.fade ?? 0.35 : 1;
  if (!(fade > 0 && fade <= 1)) fail('sweep.fade', 'must be above 0 and at most 1', fade);
  const samp = sampler(gpu, { minFilter: 'linear', magFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge' });
  const volume = (extent: Vec3, label: string) => texture(gpu, { kind: '3d', size: extent, format: 'rgba8unorm', usage: ['texture_binding', 'storage_binding', 'copy_src'], label });
  const recording = volume(atlas, 'volume-loop'), scratch = volume(size, 'volume-loop-scratch');
  const kernels: Compute[] = [];
  let taken = 0, disposed = false;
  const active = () => { if (disposed) throw new Error('volumeLoop: used after dispose().'); };
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const k of kernels) k.dispose();
    recording.destroy();
    scratch.destroy();
  }
  try {
    const take = compute(gpu, takeShader, { label: 'volume-loop-take', set: { loop_: value, samp, recording, scratch } });
    const file = compute(gpu, fileShader, { label: 'volume-loop-file', set: { loop_: value, scratch, recording } });
    kernels.push(take, file);
    await Promise.all(kernels.map((k) => k.compile()));
    const groups = size.map((n) => Math.ceil(n / 4)) as [number, number, number];
    const takes = frames + overlap;
    return {
      recording, sampler: samp, value, takes, interval: value.seconds / frames, bytes: 4 * (atlas[0] * atlas[1] * atlas[2] + size[0] * size[1] * size[2]),
      get taken() { return taken; },
      get ready() { return taken >= takes; },
      record(frame, source) {
        active();
        if (taken >= takes) throw new Error('volumeLoop: the recording is complete; call reset() for a new one.');
        const over = taken >= frames, slot = taken % frames;
        take.set({ source, take: { slot, over: over ? 1 : 0, progress: over ? slot / overlap : 0, fade, start, pad0: 0, finish, pad1: 0 } });
        file.set({ slot });
        // Two passes: the recording is read in the first and written in the second.
        frame.computePass({ label: 'volume-loop-take' }, (pass) => pass.dispatch(take, ...groups));
        frame.computePass({ label: 'volume-loop-file' }, (pass) => pass.dispatch(file, ...groups));
        taken++;
      },
      reset() { active(); taken = 0; },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
