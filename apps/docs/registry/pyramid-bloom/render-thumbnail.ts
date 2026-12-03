/**
 * The preview of `pyramid-bloom`: the scene of `demo/render.ts` at t = 1.5 s, split down the middle.
 * Left, the bloom at intensity 0 (off); right, at 0.15 (on). Pre-rendered and committed
 * (`pnpm --filter docs registry:thumbs`); nothing runs the shader to show it.
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { createPresent } from '../thumbnail-support/present';
import { CAPTURE_TIME, INTENSITY_ON, createBloomOutput, createBloomPicture } from './demo/picture';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

export async function renderThumbnail(gpu: Gpu, output: Target, options: ThumbnailOptions = {}): Promise<void> {
  const picture = createBloomPicture(gpu, output.size);
  const off = createBloomOutput(gpu, output.size);
  const on = createBloomOutput(gpu, output.size);
  const present = createPresent(gpu);
  try {
    picture.setTime(options.time ?? CAPTURE_TIME);
    for (const [intensity, result] of [[0, off], [INTENSITY_ON, on]] as const) {
      picture.bloom.set({ intensity });
      frame(gpu, (current) => {
        current.pass(picture.scene, picture.particles);
        picture.bloom.encode(current, picture.scene, result);
      });
    }
    frame(gpu, (current) => present.encode(current, output, off, on, { split: output.size[0] / 2, divider: 2 }));
    await gpu.settled();
  } finally {
    present.dispose();
    picture.dispose();
  }
}
