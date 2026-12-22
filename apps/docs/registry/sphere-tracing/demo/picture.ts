import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { NO_ORBIT, type PageOrbitView } from '../../page-support/orbit';
import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import shader from './field.wgsl';

export async function createView(gpu: Gpu, output: Target | Surface) {
  const linear = target(gpu, { size: output.size, format: 'rgba16float' });
  const view = effect(gpu, shader, { label: 'sphere-tracing' });
  const present = createPresent(gpu);
  return {
    orbit: { pitch: [-0.75, 0.8], zoom: [0.6, 1.8] } as const,
    encode(frame: Frame, current: Target | Surface, time: number, _deltaSeconds = 0, orbit: PageOrbitView = NO_ORBIT) {
      const [width, height] = current.size;
      if (linear.size[0] !== width || linear.size[1] !== height) linear.resize([width, height]);
      view.set({ image: { size: [width, height], time, pad: 0, orbit: [orbit.yaw, orbit.pitch, orbit.zoom] } });
      frame.pass(linear, view);
      present.encode(frame, current, linear);
    },
    dispose() {
      present.dispose();
      view.dispose();
      releaseTarget(linear);
    },
  };
}
