import { frame, type Gpu, type Target } from 'vgpu';
import { createGarden, gardenCamera } from './garden';
export async function renderThumbnail(gpu: Gpu, output: Target) {
  const scene = await createGarden(gpu);
  try {
    frame(gpu, (f) => scene.encode(f, output, gardenCamera));
    await gpu.settled();
  } finally {
    scene.dispose();
  }
}
