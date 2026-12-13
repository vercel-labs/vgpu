import { effect, target, type Gpu, type Frame, type Texture, type Target, type Effect } from 'vgpu';
import blur from './passes/blur.wgsl';
export { varianceShadowCpu, varianceShadowEncodeCpu } from './reference';

function allocate(gpu: Gpu, size: number) {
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
  function image() {
    const t = target(gpu, { size: [size, size], format: 'rg32float' });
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
    return {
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
      },
    };
  } catch (e) {
    dispose();
    throw e;
  }
}
export function createVarianceShadowMaps(gpu: Gpu, options: { size?: number } = {}) {
  let state = allocate(gpu, options.size ?? 512),
    disposed = false,
    last: Frame | undefined;
  function live() {
    if (disposed) throw new Error('variance shadow maps disposed');
  }
  return {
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
      state = allocate(gpu, size);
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
