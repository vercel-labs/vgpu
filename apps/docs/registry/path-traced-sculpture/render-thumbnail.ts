import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { frame, type Gpu, type Target } from 'vgpu';
import { createGallery } from './gallery';
export async function renderThumbnail(
  gpu: Gpu,
  output: Target,
  options: { publicAssetsRoot: string; warmupFrames?: number },
) {
  const file = await readFile(join(options.publicAssetsRoot, 'models/path-traced-sculpture/fold.glb'));
  const view = await createGallery(gpu, Uint8Array.from(file).buffer, [output.size[0], output.size[1]]);
  const count = options.warmupFrames ?? 32;
  try {
    for (let i = 0; i < count; i++) frame(gpu, (f) => view.encode(f, output, i === count - 1));
    await gpu.settled();
  } finally {
    view.dispose();
  }
}
