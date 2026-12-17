import { frame, type Gpu, type Target } from 'vgpu';
import { createPicture } from './demo/picture';

export async function renderThumbnail(gpu: Gpu, output: Target, options: { time?: number } = {}) {
  const picture = await createPicture(gpu, output);
  try {
    frame(gpu, (current) => picture.encode(current, output, options.time ?? 0));
    await gpu.settled();
  } finally {
    picture.dispose();
  }
}
