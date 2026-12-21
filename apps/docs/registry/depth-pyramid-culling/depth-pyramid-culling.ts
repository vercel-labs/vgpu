import { compute, storage, type Frame, type Gpu, type StorageBuffer, type Target } from 'vgpu';
import { createBlellochScan } from '../blelloch-scan/blelloch-scan';
import copyShader from './passes/copy.wgsl';
import reduceShader from './passes/reduce.wgsl';
import cullShader from './passes/cull.wgsl';
import scatterShader from './passes/scatter.wgsl';
export { depthPyramidVisibleCpu } from './reference';

type Size = readonly [number, number];
function check(size: Size) {
  if (size?.length !== 2 || size.some((v) => !Number.isInteger(v) || v < 1 || v > 4096))
    throw new RangeError('size must be two integers in [1,4096]');
}
function release(buffer: StorageBuffer) {
  (buffer as StorageBuffer & { destroy?: () => void }).destroy?.();
}

export async function createDepthPyramid(gpu: Gpu, { size, maxCount }: { size: Size; maxCount: number }) {
  check(size);
  if (!Number.isInteger(maxCount) || maxCount < 1 || maxCount > 1000000)
    throw new RangeError('maxCount must be in [1,1000000]');
  const scan = await createBlellochScan(gpu, { maxCount });
  const cleanup = [() => scan.dispose()];
  let disposed = false;
  function live() {
    if (disposed) throw new Error('depth pyramid disposed');
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const fn of cleanup.reverse()) fn();
  }
  function buffer() {
    const b = storage(gpu, maxCount * 4, 'read-write');
    cleanup.push(() => release(b));
    return b;
  }
  function kernel(shader: typeof copyShader) {
    const k = compute(gpu, shader);
    cleanup.push(() => k.dispose());
    return k;
  }
  try {
    const flags = buffer(),
      slots = buffer(),
      visible = buffer();
    const copy = kernel(copyShader),
      cull = kernel(cullShader),
      scatter = kernel(scatterShader);
    // Separate uniforms per dispatch, also after a resize to the maximum size.
    const reductions = Array.from({ length: 12 }, () => kernel(reduceShader));
    await Promise.all([copy, cull, scatter, ...reductions].map((k) => k.compile()));
    function allocate([width, height]: Size) {
      let w = width,
        h = height,
        base = 0;
      const levels = [];
      while (w > 1 || h > 1) {
        const end = base + w * h;
        const level = [w, h, base, end];
        w = Math.ceil(w / 2);
        h = Math.ceil(h / 2);
        levels.push({ level, w, h });
        base = end;
      }
      const pyramid = storage(gpu, (base + 1) * 4, 'read-write');
      return { width, height, levels, pyramid };
    }
    let state = allocate(size);
    cleanup.push(() => release(state.pyramid));
    let previous: Frame | undefined;
    return {
      get pyramid() {
        live();
        return state.pyramid;
      },
      get levels() {
        live();
        return state.levels.length + 1;
      },
      visible,
      flags,
      total: scan.total,
      dispose,
      resize(next: Size) {
        live();
        check(next);
        if (next[0] === state.width && next[1] === state.height) return;
        const old = state;
        state = allocate(next);
        release(old.pyramid);
      },
      encode(frame: Frame, depth: Target, bounds: StorageBuffer, count = maxCount) {
        live();
        const { width, height, levels, pyramid } = state;
        if (frame === previous) throw new Error('encode once per frame');
        if (!Number.isInteger(count) || count < 0 || count > maxCount)
          throw new RangeError('count exceeds capacity');
        if (depth?.color?.format !== 'r32float' || depth.size[0] !== width || depth.size[1] !== height)
          throw new RangeError('depth must be a matching r32float target');
        if (!bounds || !(bounds.size >= 32 * count) || [flags, slots, visible, scan.total].includes(bounds))
          throw new RangeError('bounds must hold count records and not alias outputs');
        previous = frame;
        const grid = [width, height, count, 0];
        const groups = Math.max(1, Math.ceil(count / 128));
        copy.set({ source: depth, pyramid });
        cull.set({ pyramid, boxes: bounds, flags, grid });
        scatter.set({ flags, slots, visible, grid });
        frame.computePass({ label: 'depth-pyramid' }, (pass) => {
          pass.dispatch(copy, Math.ceil(width / 8), Math.ceil(height / 8));
          levels.forEach(({ level, w, h }, i) => {
            const reduce = reductions[i]!;
            reduce.set({ level, pyramid });
            pass.dispatch(reduce, Math.ceil(w / 8), Math.ceil(h / 8));
          });
          pass.dispatch(cull, groups);
        });
        scan.encode(frame, flags, slots, count);
        frame.computePass({ label: 'depth-scatter' }, (pass) => pass.dispatch(scatter, groups));
      },
    } as const;
  } catch (e) {
    dispose();
    throw e;
  }
}
