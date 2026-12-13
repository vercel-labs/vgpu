import { compute, texture, type Frame, type Gpu, type Texture } from 'vgpu';
import shape from './passes/base.wgsl';
import erosion from './passes/detail.wgsl';

export interface CloudNoise {
  readonly base: Texture;
  readonly detail: Texture;
  encode(frame: Frame): void;
  dispose(): void;
}

export async function createCloudNoise(gpu: Gpu, {baseSize=128, detailSize=32} = {}): Promise<CloudNoise> {
  for (const [field,n] of Object.entries({baseSize,detailSize})) {
    if (!Number.isInteger(n) || n<4 || n>256 || n%4) {
      throw new RangeError(`${field} must be a multiple of 4 in [4,256]`);
    }
  }
  const cleanup: (() => void)[] = [];
  function dispose() { while (cleanup.length) cleanup.pop()!(); }
  function make(n: number, shader: typeof shape) {
    const volume = texture(gpu, {
      kind: '3d', size: [n,n,n], format: 'rgba8unorm', usage: ['texture_binding','storage_binding','copy_src'],
    });
    cleanup.push(() => volume.destroy());
    const kernel = compute(gpu, shader, { set: { volume } });
    cleanup.push(() => kernel.dispose());
    return { volume, kernel, groups: n/4 };
  }
  try {
    const base = make(baseSize, shape);
    const detail = make(detailSize, erosion);
    await Promise.all([base.kernel.compile(), detail.kernel.compile()]);
    return {
      base: base.volume, detail: detail.volume, dispose,
      encode(frame) {
        if (!cleanup.length) throw new Error('createCloudNoise: disposed');
        for (const { groups, kernel } of [base, detail]) {
          frame.computePass({ label: `cloud-noise-${groups}` }, pass => pass.dispatch(kernel, groups, groups, groups));
        }
      },
    };
  } catch (error) { dispose(); throw error; }
}
export * from './reference';
