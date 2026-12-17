import { compute, storage, type Compute, type Frame, type Gpu, type StorageBuffer } from 'vgpu';
import type { SphViscosityInputs } from '../sph-fluid/sph-fluid';
import predictShader from './passes/predict.wgsl';
import applyShader from './passes/apply.wgsl';
import reduceShader from './passes/reduce.wgsl';
import updateShader from './passes/update.wgsl';

export interface ImplicitViscosityOptions {
  readonly iterations?: number;
}

export async function createImplicitViscosity(
  gpu: Gpu,
  inputs: SphViscosityInputs,
  { iterations = 8 }: ImplicitViscosityOptions = {}
) {
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > 128)
    throw new RangeError('iterations must be in 1..128');
  const { count, grid, mass, positions, velocities, accelerations, densities } = inputs;
  const groups = Math.ceil(count / 128);
  const buffers: StorageBuffer[] = [];
  const kernels: Compute[] = [];
  let disposed = false;
  function allocate(bytes: number) {
    const b = storage(gpu, bytes, 'read-write');
    buffers.push(b);
    return b;
  }
  function own(kernel: Compute) {
    kernels.push(kernel);
    return kernel;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const k of kernels) k.dispose();
    for (const b of buffers) (b as { destroy?: () => void }).destroy?.();
  }
  try {
    const direction = allocate(count * 16);
    const state = allocate(count * 112);
    const stats = allocate(16);
    const predict = own(compute(gpu, predictShader, { set: { velocities, accelerations, direction } }));
    const apply = own(
      compute(gpu, applyShader, {
        set: {
          grid: grid.params,
          offsets: grid.offsets,
          counts: grid.counts,
          indices: grid.indices,
          positions,
          densities,
          direction,
          state,
        },
      })
    );
    const reduce = own(compute(gpu, reduceShader, { set: { state, stats } }));
    const update = own(compute(gpu, updateShader, { set: { state, stats, velocities, direction } }));
    await Promise.all(kernels.map((k) => k.compile()));
    return {
      dispose,
      async residual() {
        if (disposed) throw new Error('implicit-viscosity disposed');
        return new Float32Array(await stats.read())[2];
      },
      encode(frame: Frame, dt: number, gravity: readonly [number, number, number], viscosity: number) {
        if (disposed) throw new Error('implicit-viscosity disposed');
        const scale = 10 * dt * viscosity * mass;
        predict.set({ prediction: { gravity, dt } });
        frame.computePass({ label: 'implicit-viscosity' }, (pass) => {
          pass.dispatch(predict, groups);
          apply.set({ op: { scale, initial: 1 } });
          pass.dispatch(apply, groups);
          reduce.set({ phase: 0 });
          pass.dispatch(reduce, 1);
          apply.set({ op: { scale, initial: 0 } });
          for (let k = 0; k < iterations; k++) {
            update.set({ advance: 0 });
            pass.dispatch(update, groups);
            pass.dispatch(apply, groups);
            reduce.set({ phase: 1 });
            pass.dispatch(reduce, 1);
            update.set({ advance: 1 });
            pass.dispatch(update, groups);
            reduce.set({ phase: 2 });
            pass.dispatch(reduce, 1);
          }
        });
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
