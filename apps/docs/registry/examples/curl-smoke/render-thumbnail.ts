import { frame, type Gpu, type Target } from 'vgpu';
import { createCurlSmoke } from './scene';

export async function renderThumbnail(gpu: Gpu, output: Target) {
  const scene = await createCurlSmoke(gpu, output.size);
  try {
    frame(gpu, f => scene.encode(f, output, 0));
    await gpu.settled();
  } finally {
    scene.dispose();
  }
}
