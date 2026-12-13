import { frame, type Gpu, type Target } from 'vgpu';
import { createCourtyard } from './courtyard';
import { initial } from './camera';
export async function renderThumbnail(gpu: Gpu, output: Target) {
  const scene = await createCourtyard(gpu, output);
  try {
    frame(gpu, (f) => scene.encode(f, output, initial));
    await gpu.settled();
  } finally {
    scene.dispose();
  }
}
