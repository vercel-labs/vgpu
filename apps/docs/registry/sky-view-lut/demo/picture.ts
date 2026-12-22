/**
 * What the sky-view-lut demo draws, shared by `render.ts` (the PNGs and the frame time) and by
 * `../render-thumbnail.ts` (the preview): the sky and the sun disc of `sky.wgsl` for a camera that looks
 * at the horizon towards the sun (vertical field of view 70 degrees, pitched 10 degrees up).
 *
 * `render.ts` bundles this file (Node cannot load the `.wgsl` imports) and imports the result.
 */
import { effect, type Gpu } from 'vgpu';

import { createSkyViewLut, skyViewLutUniform } from '../sky-view-lut';
import skyShader from './sky.wgsl';

export const FIELD_OF_VIEW = 70;
export const PITCH = 10;
export const SUN_AZIMUTH = 0;
export const CAPTURES = [
  { name: 'sky-sun-60deg.png', elevation: 60, exposure: 8 },
  { name: 'sky-sun-10deg.png', elevation: 10, exposure: 10 },
  { name: 'sky-sun-2deg.png', elevation: 2, exposure: 14 },
];

type Vec3 = [number, number, number];

const rad = (degrees: number): number => (degrees * Math.PI) / 180;

/** Unit vector at `elevation` degrees above the horizon and `azimuth` degrees from +x towards +z. */
export function direction(elevation: number, azimuth: number): Vec3 {
  return [Math.cos(rad(elevation)) * Math.cos(rad(azimuth)), Math.sin(rad(elevation)), Math.cos(rad(elevation)) * Math.sin(rad(azimuth))];
}

/** The `SkyDemoCamera` uniform: a camera at the observer that looks towards the sun's azimuth, turned `turn` degrees to the right. */
export function camera(aspect: number, exposure: number, pitch = PITCH, turn = 0) {
  const forward = direction(pitch, SUN_AZIMUTH + turn);
  const world: Vec3 = [0, 1, 0];
  const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const right = cross(forward, world);
  const rightLength = Math.hypot(...right);
  const unitRight: Vec3 = [right[0] / rightLength, right[1] / rightLength, right[2] / rightLength];
  const up = cross(unitRight, forward);
  return {
    forward,
    tanHalfFov: Math.tan(rad(FIELD_OF_VIEW) / 2),
    right: unitRight,
    aspect,
    up,
    exposure,
  };
}

/**
 * The sky and the effect that draws it. The effect tone maps with `1 - exp(-exposure * L)` and applies
 * gamma 2.2 itself, so it draws into a plain `rgba8unorm` target.
 */
export async function createSkyPicture(gpu: Gpu, aspect: number, elevation: number) {
  const sky = await createSkyViewLut(gpu, { sunDirection: direction(elevation, SUN_AZIMUTH) });
  const view = effect(gpu, skyShader, {
    label: 'sky-view-lut-demo-sky',
    set: {
      transmittance: sky.transmittance,
      skyView: sky.skyView,
      samp: sky.sampler,
    },
  });
  return {
    sky,
    view,
    /**
     * Moves the sun to `elevation` degrees and sets the exposure, for pictures of aspect ratio
     * `viewAspect` (default: the one given at creation) and a camera pitched `pitch` degrees up
     * (default `PITCH`) and turned `turn` degrees right of the sun; the caller encodes `sky` then draws `view`.
     */
    set(elevationDegrees: number, exposure: number, viewAspect = aspect, pitch = PITCH, turn = 0): void {
      sky.set({ sunDirection: direction(elevationDegrees, SUN_AZIMUTH) });
      view.set({ sky: skyViewLutUniform(sky), camera: camera(viewAspect, exposure, pitch, turn) });
    },
    dispose(): void {
      view.dispose();
      sky.dispose();
    },
  };
}
