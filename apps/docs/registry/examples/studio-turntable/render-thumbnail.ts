import { frame, type Gpu, type Target } from 'vgpu';
import { createStudioTurntable, initial } from './studio-turntable';
export async function renderThumbnail(gpu: Gpu, output: Target) {
  const scene = await createStudioTurntable(gpu, output);
  try {
    frame(gpu, (f) => scene.prepare(f));
    frame(gpu, (f) => scene.encode(f, output, initial));
    await gpu.settled();
  } finally {
    scene.dispose();
  }
}
