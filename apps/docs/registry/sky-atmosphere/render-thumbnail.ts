/**
 * The preview of `sky-atmosphere`: the sky of `demo/render.ts` with the sun 10 degrees above the
 * horizon. Pre-rendered and committed (`pnpm --filter docs registry:thumbs`); nothing runs the shader
 * to show it.
 */
import { frame, type Gpu, type Target } from 'vgpu';

import { CAPTURES, createSkyPicture } from './demo/picture';

export interface ThumbnailOptions {
  readonly dt?: number;
  readonly time?: number;
  readonly warmupFrames?: number;
}

/** The demo's capture with the sun at 10 degrees. */
const CAPTURE = CAPTURES.find((capture) => capture.elevation === 10)!;

export async function renderThumbnail(gpu: Gpu, output: Target, _options: ThumbnailOptions = {}): Promise<void> {
  const picture = await createSkyPicture(gpu, output.size[0] / output.size[1], CAPTURE.elevation);
  try {
    picture.set(CAPTURE.elevation, CAPTURE.exposure);
    // The shader tone maps and applies gamma itself, so it draws straight into the plain rgba8unorm output.
    frame(gpu, (current) => {
      picture.sky.encode(current);
      current.pass(output, picture.view);
    });
    await gpu.settled();
  } finally {
    picture.dispose();
  }
}
