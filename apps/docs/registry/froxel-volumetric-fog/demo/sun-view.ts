/**
 * The view of `froxel-volumetric-fog`, drawn the same way by its page (`../page.tsx`) and by its committed
 * card (`../render-thumbnail.ts`): standing stones between the camera and a sun 11 degrees high, in
 * ground fog, the sun swinging slowly from side to side over the page's time so the shafts sweep
 * (`./view.wgsl`). Each frame draws the sun's shadow map (`./shadow-map.wgsl`), then the sky, the fog,
 * and the view.
 *
 * Browser-safe: it imports only `vgpu` and the items.
 */
import { NO_ORBIT, lookDirection, type PageOrbitOptions, type PageOrbitView } from '../../page-support/orbit';
import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';

import { releaseTarget } from '../../page-support/release-target';
import { createSkyViewLut, skyViewLutUniform } from '../../sky-view-lut/sky-view-lut';
import { createPresent } from '../../thumbnail-support/present';
import { createFroxelVolumetricFog, froxelVolumetricFogShadowValue, froxelVolumetricFogUniform, type FroxelVolumetricFogCamera, type Vec3 } from '../froxel-volumetric-fog';
import shadowShader from './shadow-map.wgsl';
import viewShader from './view.wgsl';

const rad = (degrees: number) => (degrees * Math.PI) / 180;
const SUN_ELEVATION = 11;
const MAP_SIZE = 1024;
const MAP_CENTRE: Vec3 = [35, 4, 0];
const MAP_RADIUS = 40;
const MAP_RANGE = 200;
export const SUN_VIEW_TIME = 0;
/** Depth bias of the sun map, in its 0..1 depth (200 m): 0.8 m, two texels of depth at this sun. */
const BIAS = 0.004;

function sunAt(time: number): Vec3 {
  const azimuth = rad(12 * Math.sin((2 * Math.PI * time) / 40) + 4);
  return [Math.cos(rad(SUN_ELEVATION)) * Math.cos(azimuth), Math.sin(rad(SUN_ELEVATION)), Math.cos(rad(SUN_ELEVATION)) * Math.sin(azimuth)];
}

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The orthographic sun map for a sun direction: its basis and the column-major world-to-clip matrix. */
export function sunMap(sun: Vec3) {
  const right = unit(cross([0, 1, 0], sun));
  const up = cross(sun, right);
  const R = MAP_RADIUS;
  const c = MAP_CENTRE;
  const viewProjection = [
    right[0] / R, up[0] / R, -sun[0] / MAP_RANGE, 0,
    right[1] / R, up[1] / R, -sun[1] / MAP_RANGE, 0,
    right[2] / R, up[2] / R, -sun[2] / MAP_RANGE, 0,
    -dot(c, right) / R, -dot(c, up) / R, 0.5 + dot(c, sun) / MAP_RANGE, 1,
  ];
  return { uniform: { centre: c, radius: R, right, range: MAP_RANGE, up, size: MAP_SIZE, toward: sun, _pad0: 0 }, viewProjection };
}

function cameraFor(width: number, height: number, orbit: PageOrbitView = NO_ORBIT): FroxelVolumetricFogCamera {
  return { position: [0, 1.7, 0], forward: lookDirection([Math.cos(rad(12)), Math.sin(rad(12)), 0], orbit), up: [0, 1, 0], verticalFov: rad(55), aspect: width / height };
}

export interface SunView {
  encode(frame: Frame, output: Target | Surface, time: number, deltaSeconds?: number, orbit?: PageOrbitView): void;
  /** The page looks around from the camera among the stones: see `../../page-support/orbit.ts`. */
  readonly orbit: PageOrbitOptions;
  dispose(): void;
}

export async function createSunView(gpu: Gpu, output: Target | Surface): Promise<SunView> {
  const display = target(gpu, { size: output.size, format: 'rgba16float' });
  const map = target(gpu, { size: [MAP_SIZE, MAP_SIZE], format: 'r8unorm', depth: 'depth32float', label: 'froxel-volumetric-fog-demo-sun-map' });
  const sky = await createSkyViewLut(gpu, { sunDirection: sunAt(0), altitude: 1.7 });
  const first = sunMap(sunAt(0));
  const fog = await createFroxelVolumetricFog(gpu, {
    sky,
    camera: cameraFor(output.size[0], output.size[1]),
    medium: { density: 0.03, baseHeight: 3, falloff: 14, anisotropy: 0.7, albedo: [0.95, 0.95, 0.95] },
    shadow: { map, viewProjection: first.viewProjection, bias: BIAS },
    maxDistance: 120,
    size: [96, 72, 64],
  });
  const shadowPass = effect(gpu, shadowShader, { label: 'froxel-volumetric-fog-demo-shadow' });
  const viewPass = effect(gpu, viewShader, {
    label: 'froxel-volumetric-fog-demo-view',
    set: { transmittance: sky.transmittance, skyView: sky.skyView, samp: sky.sampler, integrated: fog.integrated, fogSampler: fog.sampler, shadowMap: map, shadowCompare: fog.shadowSampler },
  });
  const present = createPresent(gpu);
  return {
    orbit: { mode: 'look', yaw: [-1.1, 1.1], pitch: [-0.1, 0.6] },
    encode(frame, current, time, _deltaSeconds, orbit = NO_ORBIT) {
      const [width, height] = current.size;
      if (display.size[0] !== width || display.size[1] !== height) display.resize(current.size);
      const sun = sunAt(time);
      const light = sunMap(sun);
      sky.set({ sunDirection: sun });
      fog.set({ camera: cameraFor(width, height, orbit), shadow: { map, viewProjection: light.viewProjection, bias: BIAS } });
      shadowPass.set({ sunMap: light.uniform });
      frame.pass(map, shadowPass);
      sky.encode(frame);
      fog.encode(frame);
      viewPass.set({
        view: { size: [width, height], exposure: 7, _pad0: 0 },
        grid: froxelVolumetricFogUniform(fog),
        shadow: froxelVolumetricFogShadowValue({ viewProjection: light.viewProjection, bias: BIAS }),
        sky: skyViewLutUniform(sky),
      });
      frame.pass(display, viewPass);
      present.encode(frame, current, display);
    },
    dispose() {
      present.dispose();
      viewPass.dispose();
      shadowPass.dispose();
      fog.dispose();
      sky.dispose();
      releaseTarget(map);
      releaseTarget(display);
    },
  };
}
