import { effect, type Gpu, type Frame, type Surface, type Target } from 'vgpu';
import { createMisPathTracer, type MisSettings } from '../mis-path-tracer';
import { NO_ORBIT, orbitEye, type PageOrbitView } from '../../page-support/orbit';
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
  let shown = NO_ORBIT;
  return {
    orbit: { yaw: [-0.45, 0.45], pitch: [-0.1, 0.45], zoom: [0.7, 1.4] } as const,
    encode(frame: Frame, current: Target | Surface, _time = 0, _deltaSeconds = 0, orbit: PageOrbitView = NO_ORBIT) {
      // A new camera restarts the estimate, so the plates sharpen again once the view settles.
      if (orbit.yaw !== shown.yaw || orbit.pitch !== shown.pitch || orbit.zoom !== shown.zoom) {
        shown = { ...orbit };
        tracer.set({ eye: orbitEye(camera.eye!, camera.look!, orbit) });
      }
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
