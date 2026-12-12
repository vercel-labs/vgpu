import { compute, texture, type Compute, type Frame, type Gpu, type Texture } from 'vgpu';
import blur from './passes/blur.wgsl';
import reduce from './passes/reduce.wgsl';
import store from './passes/store.wgsl';
export { momentShadowEncodeCpu, momentShadowCpu, type MomentShadowVector } from './reference';

export interface MomentShadowMap {
  readonly moments: Texture;
  encode(frame: Frame, depth: Texture): void;
  resize(size: number): void;
  dispose(): void;
}

function allocate(gpu: Gpu, size: number) {
  if (
    !Number.isInteger(size) ||
    size < 2 ||
    size > Math.min(4096, gpu.device.limits.maxTextureDimension2D) ||
    (size & (size - 1)) !== 0
  )
    throw new RangeError('size must be a supported power of two from 2 to 4096');
  const textures: Texture[] = [];
  const passes: Compute[] = [];
  const dispose = () => {
    for (const p of passes) p.dispose();
    for (const t of textures) t.destroy();
  };
  const image = (mipLevelCount: number) => {
    const t = texture(gpu, {
      kind: '2d',
      size: [size, size],
      format: 'rgba32float',
      mipLevelCount,
      usage: ['texture_binding', 'storage_binding', 'copy_src'],
    });
    textures.push(t);
    return t;
  };
  try {
    const scratch = image(1),
      moments = image(1 + Math.log2(size));
    const view = (baseMipLevel: number) => moments.createView({ baseMipLevel, mipLevelCount: 1 });
    const first = compute(gpu, blur, { label: 'moment-shadow-horizontal' });
    passes.push(first);
    passes.push(
      compute(gpu, blur, {
        label: 'moment-shadow-vertical',
        set: { image: scratch, blurred: view(0), axis: { horizontal: 0 } },
      }),
    );
    const staged = gpu.device.isCompatibilityMode;
    for (let i = 1; i < moments.mipLevelCount; i++) {
      passes.push(
        compute(gpu, reduce, {
          label: `moment-shadow-mip-${i}`,
          set: { image: view(i - 1), reduced: staged ? scratch : view(i) },
        }),
      );
      if (staged) {
        passes.push(compute(gpu, store, { label: `moment-shadow-store-${i}`, set: { scratch, level: view(i) } }));
      }
    }
    return {
      size,
      moments,
      dispose,
      encode(frame: Frame, depth: Texture) {
        if (
          depth.format.startsWith('depth') ||
          depth === moments ||
          depth.kind !== '2d' ||
          depth.sampleCount !== 1 ||
          depth.size[0] !== size ||
          depth.size[1] !== size ||
          !depth.usage.includes('texture_binding') ||
          !/(float|norm)$/.test(depth.format)
        )
          throw new RangeError('depth must be a matching sampleable 2D colour texture');
        first.set({ image: depth, blurred: scratch, axis: { horizontal: 1 } });
        passes.forEach((kernel, index) => {
          const level = staged ? Math.floor(index / 2) : Math.max(0, index - 1);
          const groups = Math.ceil((size >> level) / 8);
          frame.computePass({ label: `moment-shadow-${index}` }, (pass) =>
            pass.dispatch(kernel, groups, groups, 1),
          );
        });
      },
    };
  } catch (e) {
    dispose();
    throw e;
  }
}

export function createMomentShadowMap(gpu: Gpu, options: { size?: number } = {}): MomentShadowMap {
  let state = allocate(gpu, options.size ?? 512);
  let disposed = false;
  const live = () => {
    if (disposed) throw new Error('moment shadow map disposed');
  };
  return {
    get moments() {
      live();
      return state.moments;
    },
    encode(frame, depth) {
      live();
      state.encode(frame, depth);
    },
    resize(size) {
      live();
      if (size === state.size) return;
      const next = allocate(gpu, size);
      state.dispose();
      state = next;
    },
    dispose() {
      if (!disposed) {
        disposed = true;
        state.dispose();
      }
    },
  };
}
