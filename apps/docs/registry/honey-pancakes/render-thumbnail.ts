import { frame, type Gpu, type Target } from 'vgpu';
import { createBreakfast } from './scene';

export async function renderThumbnail(gpu: Gpu, output: Target) {
  const scene = await createBreakfast(gpu, output);
  try {
    frame(gpu, (f) => scene.encode(f, output, 0));
    await gpu.settled();
  } finally {
    scene.dispose();
  }
}
