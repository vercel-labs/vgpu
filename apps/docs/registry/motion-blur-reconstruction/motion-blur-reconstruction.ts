import { effect, target, type Texture, type Target, type Effect, type Frame, type Gpu } from 'vgpu';
import { motionBlurCheckSize } from './reference';
import maximum from './passes/maximum.wgsl';
import gather from './passes/gather.wgsl';
export { motionBlurReconstructionCpu } from './reference';
type Size = readonly [number, number];
function allocate(gpu: Gpu, size: Size, depthExtent: number) {
  motionBlurCheckSize(size);
  const [w, h] = size;
  if (Math.max(w, h) > gpu.device.limits.maxTextureDimension2D) throw new RangeError('size exceeds device limits');
  const images: Target[] = [],
    passes: Effect[] = [];
  function dispose() {
    passes.forEach((p) => p.dispose());
    for (const t of images) {
      const owned = t as Target & { destroy?: () => void };
      if (owned.destroy) owned.destroy();
      else t.color.destroy();
    }
  }
  function tiles() {
    const image = target(gpu, { size: [Math.ceil(w / 16), Math.ceil(h / 16)], format: 'rg32float' });
    images.push(image);
    return image;
  }
  try {
    const tile = tiles(),
      neighbours = tiles();
    const output = target(gpu, { size: [w, h], format: 'rgba16float' });
    images.push(output);
    const first = effect(gpu, maximum, { set: { neighbourhood: 0 } });
    passes.push(first);
    const second = effect(gpu, maximum, { set: { neighbourhood: 1, velocities: tile } });
    passes.push(second);
    const final = effect(gpu, gather, { set: { neighbours, depthExtent } });
    passes.push(final);
    function check(input: Texture, name: string, format: RegExp) {
      if (
        input?.kind !== '2d' ||
        !format.test(input.format) ||
        input.size[0] !== w ||
        input.size[1] !== h ||
        input.sampleCount !== 1 ||
        !input.usage.includes('texture_binding') ||
        input === output.color
      )
        throw new RangeError(name + ' must be a matching float input texture');
    }
    return {
      output,
      dispose,
      encode(f: Frame, color: Texture, velocity: Texture, depth: Texture) {
        check(color, 'color', /^rgba(16|32)float$/);
        check(velocity, 'velocity', /^rg(ba)?(16|32)float$/);
        check(depth, 'depth', /^(r32|rgba16|rgba32)float$/);
        first.set({ velocities: velocity });
        final.set({ image: color, velocities: velocity, depths: depth });
        f.pass(tile, first);
        f.pass(neighbours, second);
        f.pass(output, final);
      },
    };
  } catch (e) {
    dispose();
    throw e;
  }
}
export function createMotionBlurReconstruction(
  gpu: Gpu,
  { size, depthExtent = 0.05 }: { size: Size; depthExtent?: number }
) {
  if (!Number.isFinite(depthExtent) || depthExtent <= 0) throw new RangeError('depthExtent');
  let state = allocate(gpu, size, depthExtent),
    last: Frame | undefined,
    disposed = false;
  function live() {
    if (disposed) throw new Error('motion blur disposed');
  }
  return {
    get output() {
      live();
      return state.output;
    },
    encode(f: Frame, color: Texture, velocity: Texture, depth: Texture) {
      live();
      if (last === f) throw new Error('encode once per frame');
      state.encode(f, color, velocity, depth);
      last = f;
    },
    resize(next: Size) {
      live();
      motionBlurCheckSize(next);
      if (next.every((v, i) => v === state.output.size[i])) return;
      const old = state;
      state = allocate(gpu, next, depthExtent);
      old.dispose();
    },
    dispose() {
      if (!disposed) {
        disposed = true;
        state.dispose();
      }
    },
  };
}
