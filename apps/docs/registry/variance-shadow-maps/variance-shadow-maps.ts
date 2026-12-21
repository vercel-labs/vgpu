import { effect, target, type Gpu, type Frame, type Texture, type Target, type Effect } from 'vgpu';
import reduce from './passes/reduce.wgsl';
import blur from './passes/blur.wgsl';
export { varianceShadowCpu, varianceShadowEncodeCpu } from './reference';

function allocate(gpu: Gpu, size: number, mipmaps: boolean) {
  if (!Number.isInteger(size) || size < 1 || size > Math.min(4096, gpu.device.limits.maxTextureDimension2D))
    throw new RangeError('size must be 1–4096');
  const images: Target[] = [],
    passes: Effect[] = [];
  function dispose() {
    for (const p of passes) p.dispose();
    for (const t of images) {
      const owned = t as Target & { destroy?: () => void };
      if (owned.destroy) owned.destroy();
      else t.color.destroy();
    }
  }
  function image(side = size) {
    const t = target(gpu, { size: [side, side], format: 'rg32float' });
    images.push(t);
    return t;
  }
  try {
    const temp = image(),
      moments = image();
    const x = effect(gpu, blur, { set: { horizontal: 1 } });
    passes.push(x);
    const y = effect(gpu, blur, { set: { horizontal: 0, source: temp } });
    passes.push(y);
    const levels = [moments];
    if (mipmaps)
      for (let side = size >> 1; side > 0; side >>= 1) {
        const source = levels[levels.length - 1]!;
        levels.push(image(side));
        passes.push(effect(gpu, reduce, { set: { source } }));
      }
    return {
      levels: Object.freeze(levels),
      size,
      moments,
      dispose,
      encode(f: Frame, depth: Texture) {
        if (
          depth?.format !== 'r32float' ||
          depth.kind !== '2d' ||
          depth.size[0] !== size ||
          depth.size[1] !== size ||
          depth.sampleCount !== 1 ||
          !depth.usage.includes('texture_binding')
        )
          throw new RangeError('depth must be a matching r32float texture');
        x.set({ source: depth });
        f.pass(temp, x);
        f.pass(moments, y);
        for (let i = 1; i < levels.length; i++) f.pass(levels[i]!, passes[i + 1]!);
      },
    };
  } catch (e) {
    dispose();
    throw e;
  }
}
export function createVarianceShadowMaps(gpu: Gpu, options: { size?: number; mipmaps?: boolean } = {}) {
  const mipmaps = options.mipmaps ?? true;
  if (typeof mipmaps !== 'boolean') throw new RangeError('mipmaps');
  let state = allocate(gpu, options.size ?? 512, mipmaps),
    disposed = false,
    last: Frame | undefined;
  function live() {
    if (disposed) throw new Error('variance shadow maps disposed');
  }
  return {
    get levels() {
      live();
      return state.levels;
    },
    get moments() {
      live();
      return state.moments;
    },
    encode(frame: Frame, depth: Texture) {
      live();
      if (frame === last) throw new Error('encode once per frame');
      state.encode(frame, depth);
      last = frame;
    },
    resize(size: number) {
      live();
      if (size === state.size) return;
      const old = state;
      state = allocate(gpu, size, mipmaps);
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
