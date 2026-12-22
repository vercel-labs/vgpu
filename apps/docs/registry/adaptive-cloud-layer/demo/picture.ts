import { effect, type Frame, type Gpu, type Target, type Surface } from 'vgpu';
import { createSkyViewLut, skyViewLutUniform } from '../../sky-view-lut/sky-view-lut';
import { createAdaptiveCloudLayer } from '../adaptive-cloud-layer';
import { NO_ORBIT, type PageOrbitView } from '../../page-support/orbit';
import shader from './sky.wgsl';

export async function createPicture(gpu: Gpu, output: Target | Surface, scale: 2 | 4 = 2) {
  const sky = await createSkyViewLut(gpu, { sunDirection: [0.92,0.24,0.31], altitude: 4 });
  const clouds = await createAdaptiveCloudLayer(gpu, { sky, size: output.size, renderScale: scale, coverage: 0.82 });
  const scene = effect(gpu, shader, { set: {
    sky: skyViewLutUniform(sky), transmittance: sky.transmittance, skyView: sky.skyView,
    linear: clouds.sampler, reflection: clouds.reflection, wrap: clouds.reflectionSampler,
  } });
  /** One frame looking `yaw` radians right of the card's azimuth and `pitch` radians up. */
  function look(frame: Frame, current: Target | Surface, time: number, yaw = 0, pitch = 0.22) {
    const [w,h] = current.size;
    const s = Math.sin(pitch), c = Math.cos(pitch);
    const x = Math.cos(yaw + 0.68), z = Math.sin(yaw + 0.68);
    const forward = [x*c, s, z*c] as const;
    const right = [-z*0.55*w/h, 0, x*0.55*w/h] as const;
    const up = [-x*s*0.55, c*0.55, -z*s*0.55] as const;
    clouds.resize(current.size);
    sky.encode(frame);
    clouds.encode(frame, { time, camera: { position: [5000,4,2800], rayForward: forward, rayRight: right, rayUp: up } });
    scene.set({ clouds: clouds.view, camera: { forward, right, up } });
    frame.pass(current, scene);
  }
  return {
    sky, clouds, look,
    // The page looks around from the observer; look-mode yaw turns left, `look`'s turns right.
    orbit: { mode: 'look', pitch: [-0.3, 1.1] } as const,
    encode(frame: Frame, current: Target | Surface, time: number, _deltaSeconds = 0, orbit: PageOrbitView = NO_ORBIT) {
      look(frame, current, time, -orbit.yaw, 0.22 + orbit.pitch);
    },
    dispose() { scene.dispose(); clouds.dispose(); sky.dispose(); },
  };
}
