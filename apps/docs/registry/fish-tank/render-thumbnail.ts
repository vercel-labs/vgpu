import { frame, type Gpu, type Target } from 'vgpu';
import { createFishTank } from './scene';

export async function renderThumbnail(gpu: Gpu, output: Target) {
  const scene = await createFishTank(gpu, output);
  try {
    frame(gpu, f => scene.encode(f, output, 0));
    await gpu.settled();
  } finally {
    scene.dispose();
  }
}
