import { frame, type Gpu, type Target } from 'vgpu';

import { createAshfall, type AshfallOptions } from './scene';

/** The card shows the first take: baking the whole loop would take a software renderer many minutes. */
export async function renderThumbnail(gpu: Gpu, output: Target, options: AshfallOptions = {}): Promise<void> {
  const { cell = 26, plumeScale = 1 } = options;
  const scene = await createAshfall(gpu, output, { cell, plumeScale });
  try {
    for (let i = 0; scene.loop.taken < 1; i++) {
      frame(gpu, (f) => scene.bake(f, 1));
      if (i % 10 === 0) await gpu.settled();
    }
    frame(gpu, (f) => scene.encode(f, output, 45));
    await gpu.settled();
  } finally {
    scene.dispose();
  }
}
