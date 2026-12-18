import { frame, type Gpu, type Target } from 'vgpu';
import { createWindMeadow } from './wind-meadow';
export async function renderThumbnail(gpu: Gpu, output: Target) {
  const meadow = await createWindMeadow(gpu, output);
  try {
    for (let i = 1; i <= 18; i++) frame(gpu, (f) => meadow.encode(f, i / 30, 1 / 30));
    await gpu.settled();
  } finally {
    meadow.dispose();
  }
}
