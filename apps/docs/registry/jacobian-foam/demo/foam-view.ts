/**
 * The raw output of `jacobian-foam`, drawn the same way by its page (`../page.tsx`, through
 * `../../page-support/`) and by its committed card (`../render-thumbnail.ts`): the foam map, 0 to 0.5 as
 * black to white, over the `fft-ocean` sea it creates at its defaults. Both start from the demo's
 * history (`simulateFoam`: 5 simulated seconds at 60 frames per second), so the page is not black
 * at first. The first `encode` draws the map at the end of that history without stepping; the card
 * is that first frame.
 *
 * Browser-safe: it imports only `vgpu` and the items. On the default sea the foam peaks near 0.48
 * (see `meta.ts`), so the view takes 0.5 as white (`foam-view.wgsl`).
 */
import { effect, type Frame, type Gpu, type Surface, type Target } from 'vgpu';

import { FRAMES, FPS, simulateFoam, type FoamSimulation } from './picture';
import foamShader from './foam-view.wgsl';

export interface FoamView {
  /** Moves the sea to `time` seconds after the history and the foam on by `deltaSeconds`. */
  step(frame: Frame, time: number, deltaSeconds: number): void;
  /** Draws the foam map written by the last step (or the history) over the whole `output`. */
  draw(frame: Frame, output: Target | Surface): void;
  /** One frame of the page: `draw` alone the first time (the card), then `step` and `draw`. */
  encode(frame: Frame, output: Target | Surface, time: number, deltaSeconds: number): void;
  dispose(): void;
}

/** Runs the history of `frames` frames (the demo's 300 by default), then returns the view. */
export async function createFoamView(gpu: Gpu, options: { frames?: number } = {}): Promise<FoamView> {
  const frames = options.frames ?? FRAMES;
  const simulation: FoamSimulation = await simulateFoam(gpu, { frames });
  const { ocean, foam } = simulation;
  const start = frames / FPS;
  try {
    const view = effect(gpu, foamShader, { label: 'jacobian-foam-view' });
    const draw = (frame: Frame, output: Target | Surface) => {
      const [width, height] = output.size;
      const side = Math.min(width, height);
      view.set({
        settings: { tiles: [width / side, height / side], decode: output.format.endsWith('-srgb') ? 1 : 0, _pad: 0 },
        // The map alternates between two textures: read it after every step.
        map: foam.texture,
        mapSampler: foam.sampler,
      });
      frame.pass(output, view);
    };
    const step = (frame: Frame, time: number, deltaSeconds: number) => {
      ocean.encode(frame, start + time);
      foam.encode(frame, deltaSeconds);
    };
    let started = false;
    return {
      step,
      draw,
      encode(frame, output, time, deltaSeconds) {
        if (started) step(frame, time, deltaSeconds);
        started = true;
        draw(frame, output);
      },
      dispose() {
        view.dispose();
        foam.dispose();
        ocean.dispose();
      },
    };
  } catch (error) {
    foam.dispose();
    ocean.dispose();
    throw error;
  }
}
