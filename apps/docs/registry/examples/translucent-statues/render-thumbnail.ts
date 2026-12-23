import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { effect, frame, target, type Gpu, type Target } from 'vgpu';
import shrinkShader from './demo/shrink.wgsl';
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
  // Drawn at twice the size and shrunk: the device that draws the cards cannot multisample.
  const large = target(gpu, { size: [2 * output.size[0], 2 * output.size[1]], format: 'rgba8unorm' });
  const shrink = effect(gpu, shrinkShader, { set: { large } });
  try {
    scene.resize(large);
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
      scene.develop(f, large, 0);
      f.pass(output, shrink);
    });
    await gpu.settled();
  } finally {
    shrink.dispose();
    scene.dispose();
  }
}
