import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { frame, type Gpu, type Target } from 'vgpu';
import { statues, studioOf } from './looks';
import { unpackModel } from './model';
import { createScene } from './scene';

export async function renderThumbnail(
  gpu: Gpu,
  output: Target,
  { publicAssetsRoot }: { publicAssetsRoot: string }
): Promise<void> {
  const packed = await readFile(join(publicAssetsRoot, statues.Eagle.file));
  const model = await unpackModel(Uint8Array.from(packed).buffer);
  const look = studioOf('Eagle', 'Dark', 'Jade');
  // Lighter than the page: cards are drawn without a graphics card.
  const scene = await createScene(gpu, model, look, { walks: 256, grid: 256 });
  try {
    scene.resize(output);
    while (scene.baked.progress < 1) {
      frame(gpu, (f) => scene.baked.encodeBake(f));
      await gpu.settled();
    }
    for (let i = 0; i < 10; i++) {
      frame(gpu, (f) => {
        scene.light(f, { rays: 4, floorRays: 6, bounces: 1 });
        scene.baked.encode(f);
      });
      await gpu.settled();
    }
    frame(gpu, (f) => {
      scene.render(f);
      scene.develop(f, output, 0);
    });
    await gpu.settled();
  } finally {
    scene.dispose();
  }
}
