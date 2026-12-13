import { effect, sampler, target, type Frame, type Gpu, type Target } from 'vgpu';
import shader from './passes/resolve.wgsl';

type Size = readonly [number, number];
export interface TemporalReprojectionAa {
  encode(frame: Frame, current: Target, motion: Target): void;
  readonly texture: Target;
  set(values: { feedback?: number }): void;
  resize(size: Size): void;
  reset(): void;
  dispose(): void;
}

export function temporalJitter(index: number): [number, number] {
  if (!Number.isInteger(index) || index < 0 || index >= 0xffffffff) throw RangeError('temporalJitter: index');
  function radicalInverse(base: number) {
    let value = -0.5;
    let place = 1 / base;
    for (let n = index + 1; n; n = Math.floor(n / base)) {
      value += (n % base) * place;
      place /= base;
    }
    return value;
  }
  return [radicalInverse(2), radicalInverse(3)];
}

function checked(value: number) {
  if (!(Number.isFinite(value) && value >= 0 && value <= 1)) throw RangeError('feedback must be in [0,1]');
  return value;
}

export function createTemporalReprojectionAa(
  gpu: Gpu, options: { size: Size; feedback?: number; progressive?: boolean },
): TemporalReprojectionAa {
  let feedback = checked(options.feedback === undefined ? 0.9 : options.feedback);
  const { progressive = false } = options;
  if (typeof progressive !== 'boolean') throw TypeError('progressive must be boolean');
  const linearClamp = sampler(gpu, { magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });
  function allocate(size: Size) {
    if (size?.length !== 2 || !size.every(n => Number.isInteger(n) && n > 0 && n <= gpu.device.limits.maxTextureDimension2D)) {
      throw RangeError('Invalid temporal size');
    }
    const buffers: Target[] = [];
    const release = () => {
      for (const t of buffers) (t as Target & { destroy(): void }).destroy();
    };
    try {
      for (let i = 0; i < 2; i++) buffers.push(target(gpu, { size, format: 'rgba16float' }));
      const pass = effect(gpu, shader, { set: { linearClamp } });
      return { buffers, pass, dispose() {
        pass.dispose();
        release();
      } };
    } catch (error) {
      release();
      throw error;
    }
  }
  let state = allocate(options.size);
  let count = 0;
  let last: Frame | undefined;
  let disposed = false;
  function live() {
    if (disposed) throw Error('temporal resolve disposed');
  }
  function same(size: Size) {
    const [width, height] = state.buffers[0]!.size;
    return size?.length === 2 && width === size[0] && height === size[1];
  }
  return {
    encode(frame, current, motion) {
      live();
      if (last === frame) throw Error('encode only once per frame');
      for (const [name, input] of Object.entries({ current, motion })) {
        if (input?.format !== 'rgba16float' || !same(input.size) || state.buffers.includes(input)) {
          throw Error(`${name}: expected independent rgba16float target of matching size`);
        }
      }
      const weight = count === 0 ? 0 : progressive ? count / (count + 1) : feedback;
      const history = state.buffers[count % 2]!;
      state.pass.set({ current, motion, history, params: { weight, progressive: Number(progressive) } });
      frame.pass(state.buffers[1 - count % 2]!, state.pass);
      last = frame;
      count++;
    },
    get texture() {
      live();
      if (!count) throw Error('encode before reading texture');
      return state.buffers[count % 2]!;
    },
    set(values) {
      live();
      if (values.feedback !== undefined) feedback = checked(values.feedback);
    },
    reset() {
      live();
      count = 0;
    },
    resize(size) {
      live();
      if (same(size)) return;
      const old = state;
      state = allocate(size);
      count = 0;
      old.dispose();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      state.dispose();
    },
  };
}
