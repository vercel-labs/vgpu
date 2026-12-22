import { effect, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { NO_ORBIT, type PageOrbitView } from '../../page-support/orbit';
import shader from './picture.wgsl';

export async function createPicture(gpu: Gpu) {
  const draw = effect(gpu, shader, { label: 'parallax-occlusion-mapping' });
  return {
    orbit: { pitch: [-0.35, 1.0], zoom: [0.6, 1.6] } as const,
    encode(frame: Frame, output: Target | Surface, time: number, _deltaSeconds = 0, orbit: PageOrbitView = NO_ORBIT) {
      draw.set({ view: { size: [...output.size], time, orbit: [orbit.yaw, orbit.pitch, orbit.zoom] } });
      frame.pass(output, draw);
    },
    dispose() {
      draw.dispose();
    },
  };
}
