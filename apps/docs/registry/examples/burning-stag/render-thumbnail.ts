import { frame, type Gpu, type Target } from 'vgpu';

import { createBurningStag, type BurningStagOptions } from './scene';

const STEP = 1 / 60;

export async function renderThumbnail(gpu: Gpu, output: Target, options: { warmupFrames?: number } & BurningStagOptions = {}): Promise<void> {
  const { warmupFrames: steps = 620, cell = 0.036, fireScale = 1 } = options;
  const scene = await createBurningStag(gpu, output, { cell, fireScale });
  try {
    for (let i = 1; i <= steps; i++) {
      frame(gpu, (f) => {
        scene.step(f, STEP);
        if (i === steps) scene.encode(f, output, i * STEP);
      });
      if (i % 10 === 0) await gpu.settled();
    }
    await gpu.settled();
  } finally {
    scene.dispose();
  }
}
