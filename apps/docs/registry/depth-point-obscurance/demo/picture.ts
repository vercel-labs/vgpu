import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { NO_ORBIT, type PageOrbitView } from '../../page-support/orbit';
import { releaseTarget } from '../../page-support/release-target';
import { createDepthPointObscurance } from '../depth-point-obscurance';
import stillLife from './still-life.wgsl';
import picture from './picture.wgsl';

export async function createPicture(gpu: Gpu, output: Surface | Target) {
  const depth = target(gpu, { size: output.size, format: 'r32float' });
  const ao = createDepthPointObscurance(gpu, {
    size: output.size,
    radius: 0.85,
    strength: 2.4,
    bias: 0.0007,
    fovY: 2 * Math.atan(0.36),
  });
  const cast = effect(gpu, stillLife),
    show = effect(gpu, picture);
  return {
    // The room is a corner: the yaw range keeps the eye in front of both walls.
    orbit: { yaw: [-0.6, 0.9], pitch: [-0.3, 0.6], zoom: [0.6, 1.4] } as const,
    encode(frame: Frame, current: Surface | Target, time: number, _deltaSeconds = 0, orbit: PageOrbitView = NO_ORBIT) {
      const size = current.size;
      if (size[0] !== depth.size[0] || size[1] !== depth.size[1]) {
        depth.resize(size);
        ao.resize(size);
      }
      cast.set({ view: { size, time, orbit: [orbit.yaw, orbit.pitch, orbit.zoom] } });
      frame.pass(depth, cast);
      ao.encode(frame, depth.color);
      show.set({ image: ao.visibility });
      frame.pass(current, show);
    },
    dispose() {
      show.dispose();
      cast.dispose();
      ao.dispose();
      releaseTarget(depth);
    },
  };
}
