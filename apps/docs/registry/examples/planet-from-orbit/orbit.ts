import { effect, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createBrunetonAtmosphere } from '../../bruneton-precomputed-scattering/bruneton';
import shader from './passes/orbit.wgsl';

export interface OrbitView {
  time: number;
  /** Elevation and look offsets in degrees. */
  sun?: number;
  yaw?: number;
  pitch?: number;
  zoom?: number;
}
export async function createOrbit(gpu: Gpu) {
  const a = await createBrunetonAtmosphere(gpu);
  const { molecular, aerosol, multiple, transmittance, irradiance } = a;
  try {
    const pass = effect(gpu, shader, {
      label: 'planet-from-orbit',
      set: { air: a.uniform, molecular, aerosol, multiple, transmittance, irradiance, samp: a.sampler },
    });
    let baked = false;
    return {
      encode(f: Frame, out: Target | Surface, { time, sun = -1, yaw = 0, pitch = 0, zoom = 1 }: OrbitView) {
        const rad = Math.PI / 180;
        const [width, height] = out.size;
        pass.set({
          camera: {
            lens: [width / height, zoom, yaw * rad, pitch * rad],
            orbit: [time * 0.00113, sun * rad, width, height],
          },
        });
        if (!baked) {
          a.encode(f);
          baked = true;
        }
        f.pass(out, pass);
      },
      dispose() {
        pass.dispose();
        a.dispose();
      },
    };
  } catch (error) {
    a.dispose();
    throw error;
  }
}
