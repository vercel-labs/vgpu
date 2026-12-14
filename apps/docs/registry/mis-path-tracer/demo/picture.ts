import { effect, type Gpu, type Frame, type Surface, type Target } from 'vgpu';
import { createMisPathTracer, type MisSettings } from '../mis-path-tracer';
import { plates } from './plates';
import shader from './display.wgsl';
export const camera: MisSettings = { eye: [0, 1.25, 7], look: [0, 0.15, 0], fov: 35, bounces: 2 };
export async function createView(gpu: Gpu, output: Target | Surface) {
  let [width, height] = output.size;
  const scene = plates(gpu);
  const tracer = await createMisPathTracer(gpu, { ...camera, ...scene, size: [width, height] }).catch((error) => {
    scene.dispose();
    throw error;
  });
  const display = effect(gpu, shader);
  return {
    encode(frame: Frame, current: Target | Surface) {
      if (width !== current.size[0] || height !== current.size[1]) {
        [width, height] = current.size;
        tracer.resize([width, height]);
      }
      tracer.encode(frame);
      display.set({ mean: tracer.output, display: { width, encode: current.format.endsWith('-srgb') ? 0 : 1 } });
      frame.pass(current, display);
    },
    dispose() {
      display.dispose();
      tracer.dispose();
      scene.dispose();
    },
  };
}
