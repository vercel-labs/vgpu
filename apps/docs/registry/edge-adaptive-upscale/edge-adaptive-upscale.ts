import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import upsample from './passes/upsample.wgsl';
import sharpen from './passes/sharpen.wgsl';

type Size = readonly [number,number];
const formats = ['rgba8unorm','bgra8unorm','rgba16float'];
function checked(value: number) {
  if (!Number.isFinite(value) || value < 0 || value > 1) throw RangeError('strength must be in [0,1]');
  return value;
}

/** Just the contrast pass: no resampling and no intermediate target. */
export function createEdgeAdaptiveSharpen(gpu: Gpu, options: { strength?: number } = {}) {
  let strength = checked(options.strength === undefined ? 0.5 : options.strength);
  const pass = effect(gpu,sharpen);
  let disposed = false;
  function live() {
    if (disposed) throw Error('edge adaptive sharpen disposed');
  }
  return {
    encode(frame: Frame, input: Target, output: Target | Surface) {
      live();
      if (!formats.includes(input?.format)) throw Error('input format');
      if (input === output || !formats.includes(output?.format) || input.size.some((n,i) => n !== output.size[i])) {
        throw Error('output must be distinct, display encoded and match input size');
      }
      pass.set({ src:input, params:{ strength } });
      frame.pass(output,pass);
    },
    set(values: { strength?: number }) {
      live();
      if (values.strength !== undefined) strength = checked(values.strength);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      pass.dispose();
    },
  };
}

export function createEdgeAdaptiveUpscale(gpu: Gpu, options: { size: Size; strength?: number }) {
  const strength = checked(options.strength === undefined ? 0.5 : options.strength);
  function allocate(size: Size) {
    if (size?.length !== 2 || !size.every(n => Number.isInteger(n) && n > 0 && n <= gpu.device.limits.maxTextureDimension2D)) {
      throw RangeError('Invalid output size');
    }
    return target(gpu,{ size, format:'rgba16float' });
  }
  let high = allocate(options.size);
  const release = [() => high.color.destroy()];
  function dispose() {
    while (release.length) release.pop()!();
  }
  function live() {
    if (!release.length) throw Error('edge-adaptive-upscale disposed');
  }
  const matches = (size: Size) => size?.length === 2 && size[0] === high.size[0] && size[1] === high.size[1];
  try {
    const first = effect(gpu,upsample);
    release.push(() => first.dispose());
    const second = createEdgeAdaptiveSharpen(gpu,{ strength });
    release.push(() => second.dispose());
    return {
      encode(frame: Frame,input: Target,output: Target | Surface) {
        live();
        if (!formats.includes(input?.format) || input.size.some((n,i) => n > high.size[i]! || 2*n < high.size[i]!)) {
          throw Error('input: expected colour within 1x–2x scale');
        }
        if (input === output || !formats.includes(output?.format) || !matches(output.size)) throw Error('output alias, format or size');
        first.set({ src:input, params:{ size:high.size } });
        frame.pass(high,first);
        second.encode(frame,high,output);
      },
      set(values: { strength?: number }) {
        live();
        second.set(values);
      },
      resize(size: Size) {
        live();
        if (matches(size)) return;
        const old = high;
        high = allocate(size);
        old.color.destroy();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
