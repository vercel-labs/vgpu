import { frame, type Gpu, type Target } from 'vgpu';

import { createAshfall, type AshfallOptions } from './scene';

export async function renderThumbnail(gpu: Gpu, output: Target, options: { warmupFrames?: number; dt?: number } & AshfallOptions = {}): Promise<void> {
  const { warmupFrames: steps = 180, dt = 0.25, cell = 26, plumeScale = 1 } = options;
  const scene = await createAshfall(gpu, output, { cell, plumeScale });
  try {
    for (let i = 1; i <= steps; i++) {
      frame(gpu, (f) => {
        scene.step(f, dt);
        if (i === steps) scene.encode(f, output, i * dt);
      });
      if (i % 10 === 0) await gpu.settled();
    }
    await gpu.settled();
  } finally {
    scene.dispose();
  }
}
