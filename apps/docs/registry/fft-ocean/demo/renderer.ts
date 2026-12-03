/**
 * The browser renderer of the `fft-ocean` page: the canvas, the frame loop and `./height-view.ts`,
 * the drawing the committed card is a frame of. No controls.
 */
import { clock, frameLoop, init, surface, type Gpu } from 'vgpu';

import { createHeightView } from './height-view';

export function createRenderer(canvas: HTMLCanvasElement) {
  let disposed = false;
  let failed = false;
  let gpu: Gpu | undefined;

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    // The renderer owns its `Gpu`: disposing it stops the loop and releases the field, the view and the surface.
    gpu?.dispose();
  };

  const fail = (error: unknown): never => {
    failed = true;
    try {
      dispose();
    } catch {
      // Teardown must not replace the live or initialization failure.
    }
    throw error;
  };

  const initialize = async () => {
    const nextGpu = await init();
    gpu = nextGpu;
    if (disposed) {
      nextGpu.dispose();
      return;
    }
    // Loss stops the loop; report it to the host instead of leaving the last frame on screen.
    void nextGpu.lost.then((info) => {
      if (!disposed) fail(new Error(`fft-ocean page: the GPU device was lost (${info.reason}): ${info.message}`));
    });
    const output = surface(nextGpu, canvas, { dpr: [1, 2] });
    const view = await createHeightView(nextGpu);
    if (disposed) return;
    const time = clock(nextGpu);
    frameLoop(nextGpu, (currentFrame) => {
      if (disposed) return;
      try {
        view.encode(currentFrame, output, time.time);
      } catch (error) {
        fail(error);
      }
    });
  };

  const ready = initialize().catch((error: unknown) => {
    if (disposed && !failed) return;
    fail(error);
  });

  return { ready, dispose };
}
