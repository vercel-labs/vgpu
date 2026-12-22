/**
 * Shared by the `page.tsx` of the registry items: the canvas's `Gpu` and surface, the frame loop and
 * the error path. Each item gives a `PageView`, the drawing its committed card is also a frame of
 * (its `render-thumbnail.ts` uses the same module). A view that sets `orbit` gets drag, pinch,
 * wheel and arrow-key camera offsets (`./orbit.ts`); other views get no input.
 *
 * It is tooling for the pages, not part of any item: nothing here ships with an item.
 */
import { clock, frameLoop, init, surface, type Frame, type Gpu, type InitOptions, type Surface } from 'vgpu';

import { installPageOrbit, type PageOrbitOptions, type PageOrbitView } from './orbit';

/** Longest step given to a view, seconds: a tab in the background must not jump a simulation. */
const MAX_DELTA = 0.1;

export interface PageView {
  /**
   * Draws the view at `time` seconds over the whole `output`; `deltaSeconds` is the time since the
   * previous call. The first frame gets `time` 0 and `deltaSeconds` 0; then `time` is the sum of the
   * steps, so a view that integrates (`jacobian-foam`) and one that reads the time stay in step.
   * `orbit` is the eased camera offset when the view sets `orbit`, and absent otherwise.
   */
  encode(frame: Frame, output: Surface, time: number, deltaSeconds: number, orbit?: PageOrbitView): void;
  /** Opts the page into camera input; the view applies the offsets to its own camera. */
  readonly orbit?: PageOrbitOptions;
  dispose(): void;
}

/** Creates an item's view for `output`. Called once per mount; may compile pipelines first. */
export type CreatePageView = (gpu: Gpu, output: Surface) => Promise<PageView>;

export interface PageRenderer {
  /** Settles when the loop runs, or rejects with the failure the host shows. */
  readonly ready: Promise<void>;
  dispose(): void;
}

/** Runs `createView` in `canvas` until `dispose()`. `name` labels the errors the preview host shows. */
export function createPageRenderer(
  canvas: HTMLCanvasElement,
  name: string,
  createView: CreatePageView,
  requiredLimits?: InitOptions['requiredLimits'],
): PageRenderer {
  let disposed = false;
  let failed = false;
  let gpu: Gpu | undefined;
  let orbit: ReturnType<typeof installPageOrbit> | undefined;

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    orbit?.dispose();
    // The renderer owns its `Gpu`: disposing it stops the loop and releases the view and the surface.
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
    const nextGpu = await init(requiredLimits ? { requiredLimits } : undefined);
    gpu = nextGpu;
    if (disposed) {
      nextGpu.dispose();
      return;
    }
    // Loss stops the loop; report it to the host instead of leaving the last frame on screen.
    void nextGpu.lost.then((info) => {
      if (!disposed) fail(new Error(`${name} page: the GPU device was lost (${info.reason}): ${info.message}`));
    });
    const output = surface(nextGpu, canvas, { dpr: [1, 2] });
    const view = await createView(nextGpu, output);
    if (disposed) return;
    const input = view.orbit ? installPageOrbit(canvas, view.orbit) : undefined;
    orbit = input;
    const time = clock(nextGpu);
    // The page's own timeline: it starts at the first frame (not at initialization or warm-up) and
    // advances by the capped step, so a pause does not jump it.
    let pageTime = 0;
    let first = true;
    frameLoop(nextGpu, (currentFrame) => {
      if (disposed) return;
      try {
        const delta = first ? 0 : Math.min(time.deltaTime, MAX_DELTA);
        first = false;
        pageTime += delta;
        if (input) view.encode(currentFrame, output, pageTime, delta, input.update(delta));
        else view.encode(currentFrame, output, pageTime, delta);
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
