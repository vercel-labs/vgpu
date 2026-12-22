import { effect, type Frame, type Target, type Surface, type Gpu } from 'vgpu';
import { NO_ORBIT, type PageOrbitView } from '../../page-support/orbit';
import recess from './recess.wgsl';
export async function createPicture(gpu: Gpu, _output: Target | Surface) {
  const draw = effect(gpu, recess);
  return {
    orbit: { yaw: [-0.9, 0.9], pitch: [-0.7, 0.7], zoom: [0.6, 1.8] } as const,
    encode(f: Frame, out: Target | Surface, time: number, _deltaSeconds = 0, orbit: PageOrbitView = NO_ORBIT) {
      draw.set({ view: [...out.size, time, 0], orbit: [orbit.yaw, orbit.pitch, orbit.zoom] });
      f.pass(out, draw);
    },
    dispose() {
      draw.dispose();
    },
  };
}
