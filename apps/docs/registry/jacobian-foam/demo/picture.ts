/**
 * What the jacobian-foam demo draws, shared by `render.ts` (the PNGs and the timings) and by
 * `../render-thumbnail.ts` (the preview): `fft-ocean` at its defaults with the foam running for 5
 * simulated seconds at 60 frames per second, and `surface.wgsl`, which draws that sea lit, seen from
 * above at an angle, with the foam on it.
 *
 * `render.ts` bundles this file (Node cannot load the `.wgsl` imports) and imports the result; the two
 * items are re-exported so that the demo loads one copy of each.
 */
import { draw, frame, type Frame, type Gpu, type Target } from 'vgpu';

import { createFftOcean, fftOceanSurfaceUniform, type FftOcean } from '../../fft-ocean/fft-ocean';
import { viewProjection } from '../../fft-ocean/demo/picture';
import { createJacobianFoam, jacobianFoamLaceUniform, type JacobianFoam } from '../jacobian-foam';
import surfaceShader from './surface.wgsl';

export { createFftOcean, createJacobianFoam };

export const SIMULATED_SECONDS = 5;
export const FPS = 60;
export const FRAMES = SIMULATED_SECONDS * FPS;
export const SCALE = [-14, 34, -14] as const;
/** The camera of the surface picture: 80 m up, 50 m back, looking at a point 25 m ahead of the origin. */
export const SURFACE_EYE: [number, number, number] = [0, 80, 50];
export const SURFACE_CENTRE: [number, number, number] = [0, 0, -25];
const GRID = 256;

export interface FoamSimulation {
  readonly ocean: FftOcean;
  /** The foam map after the simulated time: the trail that fades over `lifetime`. */
  readonly foam: JacobianFoam;
  /** The instant coverage: a second item, `reset()` then `encode(frame, 0)` in the last frame. Only with `instant: true`. */
  readonly instant?: JacobianFoam;
}

/**
 * Runs `fft-ocean` and the foam for `frames` frames at 60 per second (`ocean.encode(frame, i / 60)` then
 * `foam.encode(frame, 1 / 60)`). `threshold` replaces the item's default when given.
 */
export async function simulateFoam(
  gpu: Gpu,
  options: { threshold?: number; instant?: boolean; frames?: number } = {},
): Promise<FoamSimulation> {
  const frames = options.frames ?? FRAMES;
  const ocean = await createFftOcean(gpu);
  const foamOptions = {
    displacement: ocean.texture,
    patchSize: ocean.patchSize,
    scale: SCALE,
    ...(options.threshold === undefined ? {} : { threshold: options.threshold }),
  };
  const foam = await createJacobianFoam(gpu, foamOptions);
  const instant = options.instant ? await createJacobianFoam(gpu, foamOptions) : undefined;
  // The instant coverage is encoded in the last frame, after the displacement.
  for (let index = 0; index < frames; index++) {
    frame(gpu, (current: Frame) => {
      ocean.encode(current, index / FPS);
      foam.encode(current, 1 / FPS);
      if (instant && index === frames - 1) {
        instant.reset();
        instant.encode(current, 0);
      }
    });
  }
  return { ocean, foam, instant };
}

/** The lit sea with the foam on it: a draw to run as a pass into an `rgba8unorm-srgb` target with a depth buffer. */
export function createFoamSurface(gpu: Gpu, simulation: FoamSimulation, aspect: number) {
  return draw(gpu, {
    shader: surfaceShader,
    vertices: 6 * GRID * GRID,
    cull: 'none',
    label: 'jacobian-foam-demo-surface',
    set: {
      ocean: fftOceanSurfaceUniform(simulation.ocean),
      field: simulation.ocean.texture,
      fieldSampler: simulation.ocean.sampler,
      foamMap: simulation.foam.texture as Target,
      foamSampler: simulation.foam.sampler,
      lace: jacobianFoamLaceUniform(),
      scene: {
        viewProjection: viewProjection(aspect, SURFACE_EYE, SURFACE_CENTRE),
        cameraPosition: SURFACE_EYE,
        foamGain: 2.5,
      },
    },
  });
}
