import { effect, type Frame, type Gpu, type Target, type Surface } from 'vgpu';
import { createBrunetonAtmosphere } from '../bruneton';
import shader from './view.wgsl';
export async function createPicture(gpu: Gpu, output: Target | Surface) {
  const a = await createBrunetonAtmosphere(gpu);
  const { molecular, aerosol, multiple, transmittance } = a;
  try {
    const scene = effect(gpu, shader, {
      set: {
        air: a.uniform,
        samp: a.sampler,
        molecular,
        aerosol,
        multiple,
        transmittance,
        camera: [output.size[0] / output.size[1], 0],
      },
    });
    let baked = false;
    return {
      encode(frame: Frame, out: Target | Surface, time: number) {
        if (!baked) {
          a.encode(frame);
          baked = true;
        }
        scene.set({ camera: [out.size[0] / out.size[1], time] });
        frame.pass(out, scene);
      },
      dispose() {
        scene.dispose();
        a.dispose();
      },
    };
  } catch (error) {
    a.dispose();
    throw error;
  }
}
