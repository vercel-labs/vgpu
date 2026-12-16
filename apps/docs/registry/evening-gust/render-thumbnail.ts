import { frame, type Gpu, type Target } from 'vgpu';
import { createEveningGust } from './scene';

export async function renderThumbnail(gpu: Gpu, output: Target, options: { time?: number } = {}) {
  const picture = await createEveningGust(gpu, output);
  try {
    frame(gpu, (f) => picture.encode(f, output, options.time ?? 0));
    await gpu.settled();
  } finally {
    picture.dispose();
  }
}
