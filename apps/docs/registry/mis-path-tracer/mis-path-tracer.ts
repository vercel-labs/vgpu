import { compute, storage, type Compute, type Frame, type Gpu, type StorageBuffer } from 'vgpu';
import traceShader from './passes/trace.wgsl';
import accumulateShader from './passes/accumulate.wgsl';

type Point = [number, number, number];
type Size = [number, number];
export interface MisSettings {
  eye?: Point;
  look?: Point;
  fov?: number;
  bounces?: number;
  mode?: 'both' | 'light' | 'bsdf';
  seed?: number;
  roulette?: boolean;
}
export interface MisOptions extends MisSettings {
  size: Size;
  nodes: StorageBuffer;
  order: StorageBuffer;
  triangles: StorageBuffer;
  materials: StorageBuffer;
  lights: number;
}
export interface MisPathTracer {
  readonly output: StorageBuffer;
  readonly samples: number;
  encode(frame: Frame): void;
  reset(): void;
  resize(size: Size): void;
  set(settings: MisSettings): void;
  dispose(): void;
}
export function check(ok: boolean, field: string): asserts ok {
  if (!ok) throw new RangeError(`mis-path-tracer: invalid ${field}`);
}
export function settings({
  eye = [0, 0, 4],
  look = [0, 0, 0],
  fov = 45,
  bounces = 5,
  mode = 'both',
  seed = 0,
  roulette = true,
}: MisSettings): Required<MisSettings> {
  for (const [key, p] of Object.entries({ eye, look }))
    check(Array.isArray(p) && p.length === 3 && p.every((x) => Number.isFinite(x) && Math.abs(x) < 1e10), key);
  check(Math.fround(eye[0]) !== Math.fround(look[0]) || Math.fround(eye[2]) !== Math.fround(look[2]), 'eye/look');
  check(Number.isFinite(fov) && fov >= 1 && fov <= 175, 'fov');
  check(Number.isInteger(bounces) && bounces >= 1 && bounces <= 16, 'bounces');
  check(['both', 'light', 'bsdf'].includes(mode), 'mode');
  check(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'seed');
  check(typeof roulette === 'boolean', 'roulette');
  return { eye: [...eye], look: [...look], fov, bounces, mode, seed, roulette };
}
export function release(b: StorageBuffer) {
  (b as StorageBuffer & { destroy?: () => void }).destroy?.();
}
function buffers(gpu: Gpu, size: Size) {
  check(
    Array.isArray(size) &&
      size.length === 2 &&
      size.every((x) => Number.isInteger(x) && x > 0 && x <= 65535 * 8) &&
      size[0] * size[1] <= 8388608,
    'size',
  );
  const bytes = size[0] * size[1] * 16;
  const samples = storage(gpu, bytes);
  try {
    const mean = storage(gpu, bytes);
    return {
      samples,
      mean,
      size: [...size] as Size,
      dispose() {
        release(samples);
        release(mean);
      },
    };
  } catch (error) {
    release(samples);
    throw error;
  }
}
export async function createMisPathTracer(gpu: Gpu, options: MisOptions): Promise<MisPathTracer> {
  const { nodes, order, triangles, materials, lights } = options;
  let camera = settings(options);
  function records(buffer: StorageBuffer, stride: number, name: string) {
    check(!!buffer && buffer.size >= stride && buffer.size % stride === 0, name);
    return buffer.size / stride;
  }
  records(nodes, 32, 'nodes');
  const n = records(triangles, 48, 'triangles');
  check(records(order, 4, 'order') === n, 'order');
  check(records(materials, 80, 'materials') === n, 'materials');
  check(Number.isInteger(lights) && lights >= 0 && lights <= n, 'lights');
  let image = buffers(gpu, options.size);
  let index = 0;
  let disposed = false;
  const kernels: Compute[] = [];
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const k of kernels) k.dispose();
    image.dispose();
  }
  function live() {
    if (disposed) throw new Error('mis-path-tracer: disposed');
  }
  try {
    const trace = compute(gpu, traceShader, { label: 'mis-trace', set: { nodes, order, triangles, materials } });
    kernels.push(trace);
    const accumulate = compute(gpu, accumulateShader, { label: 'mis-accumulate' });
    kernels.push(accumulate);
    await Promise.all(kernels.map((k) => k.compile()));
    return {
      get output() {
        live();
        return image.mean;
      },
      get samples() {
        return index;
      },
      set(changes) {
        live();
        camera = settings({ ...camera, ...changes });
        index = 0;
      },
      reset() {
        live();
        index = 0;
      },
      resize(size) {
        live();
        const previous = image;
        image = buffers(gpu, size);
        previous.dispose();
        index = 0;
      },
      encode(frame) {
        live();
        check(index < 0xffffffff, 'samples');
        const { samples, mean, size } = image;
        const { eye, look, fov, bounces, mode, seed } = camera;
        trace.set({
          samples,
          camera: {
            eye,
            aim: look,
            scale: Math.tan((fov * Math.PI) / 360),
            depth: bounces,
            roulette: Number(camera.roulette),
            size,
            lights,
            mode: ['both', 'light', 'bsdf'].indexOf(mode),
            index,
            seed,
          },
        });
        accumulate.set({ samples, mean, history: { size, index } });
        const x = Math.ceil(size[0] / 8),
          y = Math.ceil(size[1] / 8);
        frame.computePass({ label: 'mis-trace' }, (p) => p.dispatch(trace, x, y));
        frame.computePass({ label: 'mis-accumulate' }, (p) => p.dispatch(accumulate, x, y));
        index++;
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
