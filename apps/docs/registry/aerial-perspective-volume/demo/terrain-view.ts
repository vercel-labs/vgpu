/**
 * The view of `aerial-perspective-volume`, drawn the same way by its page (`../page.tsx`) and by its
 * committed card (`../render-thumbnail.ts`): hills seen from 1.5 km up, without (left) and with (right)
 * the volume's air, and the raw volume along the bottom (`./terrain.wgsl`). The sun is 9 degrees high and
 * turns slowly around the camera over the page's time, so the haze goes from the warm side towards the
 * sun to the blue side away from it.
 *
 * Browser-safe: it imports only `vgpu` and the items.
 */
import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';

import { releaseTarget } from '../../page-support/release-target';
import { createSkyViewLut, skyViewLutUniform } from '../../sky-view-lut/sky-view-lut';
import { createPresent } from '../../thumbnail-support/present';
import { aerialPerspectiveVolumeUniform, createAerialPerspectiveVolume, type AerialPerspectiveVolumeCamera, type Vec3 } from '../aerial-perspective-volume';
import terrainShader from './terrain.wgsl';

const rad = (degrees: number) => (degrees * Math.PI) / 180;
const SUN_ELEVATION = 9;
/** Degrees per second the sun turns around the camera. */
const SUN_TURN = 3;
/** Sun azimuth relative to the view at t = 0: ahead and to the left, so the hills are side-lit. */
const SUN_AZIMUTH = -55;
/** The fraction of the picture's height given to the raw volume. */
const STRIP = 0.16;
export const TERRAIN_VIEW_TIME = 0;

function sunAt(time: number): Vec3 {
  const azimuth = rad(SUN_AZIMUTH + SUN_TURN * time);
  return [Math.cos(rad(SUN_ELEVATION)) * Math.cos(azimuth), Math.sin(rad(SUN_ELEVATION)), Math.cos(rad(SUN_ELEVATION)) * Math.sin(azimuth)];
}

function cameraFor(width: number, height: number): AerialPerspectiveVolumeCamera {
  return { forward: [Math.cos(rad(-4)), Math.sin(rad(-4)), 0], up: [0, 1, 0], verticalFov: rad(42), aspect: width / 2 / (height * (1 - STRIP)) };
}

export interface TerrainView {
  encode(frame: Frame, output: Target | Surface, time: number): void;
  dispose(): void;
}

export async function createTerrainView(gpu: Gpu, output: Target | Surface): Promise<TerrainView> {
  const display = target(gpu, { size: output.size, format: 'rgba16float' });
  const sky = await createSkyViewLut(gpu, { sunDirection: sunAt(0), altitude: 1500 });
  const volume = await createAerialPerspectiveVolume(gpu, { sky, camera: cameraFor(output.size[0], output.size[1]) });
  const view = effect(gpu, terrainShader, {
    label: 'aerial-perspective-volume-terrain',
    set: {
      transmittance: sky.transmittance,
      skyView: sky.skyView,
      samp: sky.sampler,
      inscatterVolume: volume.inscatter,
      transmittanceVolume: volume.transmittance,
      volumeSampler: volume.sampler,
    },
  });
  const present = createPresent(gpu);
  return {
    encode(frame, current, time) {
      const [width, height] = current.size;
      if (display.size[0] !== width || display.size[1] !== height) display.resize(current.size);
      sky.set({ sunDirection: sunAt(time) });
      volume.set({ camera: cameraFor(width, height) });
      sky.encode(frame);
      volume.encode(frame);
      view.set({
        view: { width, height, exposure: 9, strip: STRIP },
        volume: aerialPerspectiveVolumeUniform(volume),
        sky: skyViewLutUniform(sky),
      });
      frame.pass(display, view);
      present.encode(frame, current, display);
    },
    dispose() {
      present.dispose();
      view.dispose();
      volume.dispose();
      sky.dispose();
      releaseTarget(display);
    },
  };
}
