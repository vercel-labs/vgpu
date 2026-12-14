import { frame, type Gpu, type Target } from 'vgpu';
import { createCity } from './city-at-dusk';
import { initial } from './district';
export async function renderThumbnail(gpu: Gpu, output: Target) {
  const scene = await createCity(gpu, output);
  try {
    frame(gpu, (f) => scene.encode(f, output, initial));
    await gpu.settled();
  } finally {
    scene.dispose();
  }
}
