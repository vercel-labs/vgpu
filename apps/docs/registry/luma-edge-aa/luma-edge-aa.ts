import { effect, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import filter from './passes/filter.wgsl';

const formats = ['rgba8unorm', 'bgra8unorm', 'rgba16float'];

/** Feed display-encoded pixels without automatic transfer function conversion. */
export function createLumaEdgeAa(gpu: Gpu) {
  const pass = effect(gpu, filter);
  let disposed = false;
  return {
    encode(frame: Frame, input: Target, output: Target | Surface) {
      if (disposed) throw Error('luma-edge-aa disposed');
      if (!formats.includes(input?.format)) throw Error('input format must be non-sRGB colour');
      if (!formats.includes(output?.format)) throw Error('output format must be non-sRGB colour');
      if (output === input || output.size[0] !== input.size[0] || output.size[1] !== input.size[1]) {
        throw Error('output must be distinct and match input size');
      }
      pass.set({ src: input });
      frame.pass(output, pass);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      pass.dispose();
    },
  };
}
