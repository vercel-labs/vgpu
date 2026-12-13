/**
 * The view of `hosek-wilkie-sky`, drawn the same way by its page (`../page.tsx`) and by its committed
 * card (`../render-thumbnail.ts`): the Hosek-Wilkie sky (left) beside sky-view-lut (right) at the same
 * sun, the sun travelling slowly from 40 degrees down to 2 and back (`./compare.wgsl`). The exposure
 * by elevation is sky-view-lut's own page's; the Hosek-Wilkie radiance is scaled by
 * `HOSEK_TO_SKY_VIEW_LUT` so both zeniths match at a 20 degree sun, and the brightness each model
 * gives at other elevations is kept.
 *
 * Browser-safe: it imports only `vgpu` and the items.
 */
import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';

import { releaseTarget } from '../../page-support/release-target';
import { createSkyViewLut, skyViewLutUniform } from '../../sky-view-lut/sky-view-lut';
import { exposureAt } from '../../sky-view-lut/demo/sky-view';
import { createPresent } from '../../thumbnail-support/present';
import { hosekWilkieSkyState, type Vec3 } from '../hosek-wilkie-sky';
import compareShader from './compare.wgsl';

/**
 * sky-view-lut zenith luminance / Hosek-Wilkie zenith luminance with the sun 20 degrees high (turbidity
 * 3, albedo 0.1, sky-view-lut defaults): 3.52e-3, checked by `../compare.test.ts`. The ratio varies from
 * 2.95e-3 at 2 degrees to 3.49e-3 at 40: the two skies differ in brightness by that much.
 */
export const HOSEK_TO_SKY_VIEW_LUT = 3.52e-3;

const FIELD_OF_VIEW = 70;
const PITCH = 13;
const HIGHEST = 40;
const LOWEST = 2;
const PERIOD = 40;

const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** Sun elevation at `time` seconds, degrees: highest at 0, lowest at half the period. */
export function sunElevation(time: number): number {
  return (HIGHEST + LOWEST) / 2 + ((HIGHEST - LOWEST) / 2) * Math.cos((2 * Math.PI * time) / PERIOD);
}

/** The card's time: the first time the sun is 12 degrees high, where both skies are blue overhead. */
export const COMPARE_VIEW_TIME = (Math.acos((12 - (HIGHEST + LOWEST) / 2) / ((HIGHEST - LOWEST) / 2)) * PERIOD) / (2 * Math.PI);

/** Unit vector at `elevation` degrees above the horizon, towards +x. */
export function sunDirection(elevation: number): Vec3 {
  return [Math.cos(rad(elevation)), Math.sin(rad(elevation)), 0];
}

export interface CompareView {
  encode(frame: Frame, output: Target | Surface, time: number): void;
  dispose(): void;
}

export async function createCompareView(gpu: Gpu, output: Target | Surface): Promise<CompareView> {
  const display = target(gpu, { size: output.size, format: 'rgba16float' });
  const sky = await createSkyViewLut(gpu, { sunDirection: sunDirection(sunElevation(0)) });
  const view = effect(gpu, compareShader, {
    label: 'hosek-wilkie-sky-compare',
    set: { transmittance: sky.transmittance, skyView: sky.skyView, samp: sky.sampler },
  });
  const present = createPresent(gpu);
  return {
    encode(frame, current, time) {
      const [width, height] = current.size;
      if (display.size[0] !== width || display.size[1] !== height) display.resize(current.size);
      const elevation = sunElevation(time);
      const sun = sunDirection(elevation);
      sky.set({ sunDirection: sun });
      const forward: Vec3 = [Math.cos(rad(PITCH)), Math.sin(rad(PITCH)), 0];
      const up: Vec3 = [-Math.sin(rad(PITCH)), Math.cos(rad(PITCH)), 0];
      view.set({
        camera: {
          forward,
          tanHalfFov: Math.tan(rad(FIELD_OF_VIEW) / 2),
          right: [0, 0, 1],
          aspect: width / 2 / height,
          up,
          exposure: exposureAt(elevation),
          hosekScale: HOSEK_TO_SKY_VIEW_LUT,
          divider: Math.max(2, Math.round(width / 400)),
          width,
          _pad0: 0,
        },
        hosek: hosekWilkieSkyState({ sunDirection: sun }),
        sky: skyViewLutUniform(sky),
      });
      sky.encode(frame);
      frame.pass(display, view);
      present.encode(frame, current, display);
    },
    dispose() {
      present.dispose();
      view.dispose();
      sky.dispose();
      releaseTarget(display);
    },
  };
}
