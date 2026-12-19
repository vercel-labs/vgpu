import { effect, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createSkyViewLut, skyViewLutUniform } from '../../sky-view-lut/sky-view-lut';
import shader from './passes/garden.wgsl';

/** Angles in radians. Zoom changes focal length, not the camera position. */
export const gardenCamera = { yaw: 0.37, pitch: 0.49, zoom: 1, exposure: 1.55, season: 0 };
export async function createGarden(gpu: Gpu) {
  const sky = await createSkyViewLut(gpu, {
    sunDirection: [-0.72, 0.85, 0.32],
    sunIlluminance: [1.25, 1, 0.76],
  });
  const scene = effect(gpu, shader, {
    label: 'distance-field-garden',
    set: {
      sky: skyViewLutUniform(sky),
      skyView: sky.skyView,
      transmittance: sky.transmittance,
      skySampler: sky.sampler,
    },
  });
  return {
    encode(frame: Frame, output: Target | Surface, camera: typeof gardenCamera) {
      const [w, h] = output.size;
      scene.set({ view: { size: [w, h], ...camera, season: camera.season % 4 } });
      sky.encode(frame);
      frame.pass(output, scene);
    },
    dispose() {
      scene.dispose();
      sky.dispose();
    },
  };
}
