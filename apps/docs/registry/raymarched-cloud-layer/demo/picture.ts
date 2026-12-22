/**
 * What the raymarched-cloud-layer demo draws, shared by `render.ts` (the PNGs, the grain and the timings) and
 * by `../render-thumbnail.ts` (the preview): the sky and the sun disc of `sky-view-lut`, this item's
 * clouds composed over it and a flat dark sea below the horizon (`sky.wgsl`), seen by a camera 4 m above
 * the sea.
 *
 * `render.ts` bundles this file (Node cannot load the `.wgsl` imports) and imports the result; the item
 * and the sky are re-exported so that the demo loads one copy of each.
 */
import { effect, type Frame, type Gpu, type Surface, type Target } from 'vgpu';

import { createSkyViewLut, skyViewLutUniform } from '../../sky-view-lut/sky-view-lut';
import { createRaymarchedCloudLayer, type RaymarchedCloudLayer, type RaymarchedCloudLayerCamera } from '../raymarched-cloud-layer';
import skyShader from './sky.wgsl';

export * from '../raymarched-cloud-layer';
export { createSkyViewLut, skyViewLutUniform } from '../../sky-view-lut/sky-view-lut';

type Vec3 = [number, number, number];

/** Height of the camera and of the sky's observer above the sea, metres. */
export const CAMERA_HEIGHT = 4;
export const FIELD_OF_VIEW = 60;

/** One picture: where the sun is, what the weather is and where the camera looks. Angles in degrees. */
export interface Capture {
  /** File name of the demo's PNG. */
  name: string;
  sunElevation: number;
  /** Azimuth of the sun from the view's azimuth, positive to the right of the picture. */
  sunOffset: number;
  coverage: number;
  detail: number;
  /** Elevation of the view direction. */
  pitch: number;
  /** Scale applied before the tone map `1 - exp(-exposure * L)`. */
  exposure: number;
  /** Azimuth of the view from +x towards +z. Default 0. */
  yaw?: number;
}

/** The pictures of the demo (1280 x 720), see contract 7.6. */
export const CAPTURES: Capture[] = [
  { name: 'clouds-noon.png', sunElevation: 60, sunOffset: 40, coverage: 0.45, detail: 1, pitch: 8, exposure: 8 },
  { name: 'clouds-golden-hour.png', sunElevation: 6, sunOffset: 0, coverage: 0.85, detail: 0.6, pitch: 8, exposure: 12 },
  { name: 'clouds-twilight.png', sunElevation: -4, sunOffset: 0, coverage: 0.45, detail: 1, pitch: 8, exposure: 90 },
  { name: 'clouds-coverage-0.00.png', sunElevation: 20, sunOffset: 40, coverage: 0, detail: 1, pitch: 8, exposure: 10 },
  { name: 'clouds-coverage-0.45.png', sunElevation: 20, sunOffset: 40, coverage: 0.45, detail: 1, pitch: 8, exposure: 10 },
  { name: 'clouds-coverage-0.85.png', sunElevation: 20, sunOffset: 40, coverage: 0.85, detail: 1, pitch: 8, exposure: 10 },
];

/** The preview: sun 20 degrees high, 40 degrees to the right of the view, coverage 0.6, camera pitched 8 degrees up, time 0. */
export const PREVIEW: Capture = { name: 'preview', sunElevation: 20, sunOffset: 40, coverage: 0.6, detail: 1, pitch: 8, exposure: 10 };
export const PREVIEW_TIME = 0;

const rad = (degrees: number): number => (degrees * Math.PI) / 180;

/** Unit vector at `elevation` degrees above the horizon and `azimuth` degrees from +x towards +z. */
export function direction(elevation: number, azimuth: number): Vec3 {
  return [Math.cos(rad(elevation)) * Math.cos(rad(azimuth)), Math.sin(rad(elevation)), Math.cos(rad(elevation)) * Math.sin(rad(azimuth))];
}

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];

/** The camera of a capture: `rayRight` and `rayUp` are scaled by the field of view and the aspect ratio, as the item expects. */
export function cameraOf(capture: Capture, aspect: number, aim: { pitch: number; turn: number } = NO_AIM): RaymarchedCloudLayerCamera {
  const yaw = (capture.yaw ?? 0) + aim.turn;
  const forward = direction(capture.pitch + aim.pitch, yaw);
  const right = cross(forward, [0, 1, 0]);
  const rightLength = Math.hypot(...right);
  const unitRight: Vec3 = [right[0] / rightLength, right[1] / rightLength, right[2] / rightLength];
  const up = cross(unitRight, forward);
  const tanHalf = Math.tan(rad(FIELD_OF_VIEW) / 2);
  return { position: [0, CAMERA_HEIGHT, 0], rayForward: forward, rayRight: scale(unitRight, tanHalf * aspect), rayUp: scale(up, tanHalf) };
}

/** No look offset: the capture's own camera. */
const NO_AIM = Object.freeze({ pitch: 0, turn: 0 });

export const sunDirectionOf = (capture: Capture): Vec3 => direction(capture.sunElevation, (capture.yaw ?? 0) + capture.sunOffset);

/** The sky, the clouds and the effect that composes them, for pictures of `size`. */
export async function createCloudsPicture(gpu: Gpu, size: readonly [number, number], capture: Capture) {
  let aspect = size[0] / size[1];
  let current = capture;
  const sky = await createSkyViewLut(gpu, { sunDirection: sunDirectionOf(capture), altitude: CAMERA_HEIGHT });
  let clouds: RaymarchedCloudLayer;
  try {
    clouds = await createRaymarchedCloudLayer(gpu, { sky, size, coverage: capture.coverage, detail: capture.detail });
  } catch (error) {
    sky.dispose();
    throw error;
  }
  const view = effect(gpu, skyShader, {
    label: 'raymarched-cloud-layer-demo-sky',
    set: {
      transmittance: sky.transmittance,
      skyView: sky.skyView,
      skySampler: sky.sampler,
      cloudView: clouds.view,
      cloudSampler: clouds.sampler,
    },
  });
  let aim: { pitch: number; turn: number } = NO_AIM;
  let camera = cameraOf(capture, aspect);
  function writeCamera() {
    camera = cameraOf(current, aspect, aim);
    view.set({
      sky: skyViewLutUniform(sky),
      camera: {
        rayForward: camera.rayForward,
        exposure: current.exposure,
        rayRight: camera.rayRight,
        _pad0: 0,
        rayUp: camera.rayUp,
        _pad1: 0,
      },
    });
  }
  const picture = {
    sky,
    clouds,
    view,
    /** The camera of the current capture: pass it to `clouds.encode`. */
    camera: () => camera,
    /** Moves the sun, the weather and the camera to `capture`; the caller encodes `sky`, then `clouds`, then draws `view`. */
    set(next: Capture): void {
      current = next;
      sky.set({ sunDirection: sunDirectionOf(next) });
      clouds.set({ coverage: next.coverage, detail: next.detail });
      writeCamera();
    },
    /** Turns the camera `turn` degrees right and `pitch` degrees up from the capture's, leaving the sun where it is. */
    aim(pitch: number, turn: number): void {
      if (pitch === aim.pitch && turn === aim.turn) return;
      aim = { pitch, turn };
      writeCamera();
    },
    /** Rebuilds the clouds' texture and the camera for pictures of `next` size (the page's canvas resizing). */
    resize(next: readonly [number, number]): void {
      clouds.resize(next);
      aspect = next[0] / next[1];
      picture.set(current);
    },
    /** One frame of the picture at `time` seconds: the sky, the clouds, and the composite into `output` (a plain `rgba8unorm` target or a canvas). */
    encode(frame: Frame, output: Target | Surface, time: number): void {
      sky.encode(frame);
      clouds.encode(frame, { time, camera });
      frame.pass(output, view);
    },
    dispose(): void {
      view.dispose();
      clouds.dispose();
      sky.dispose();
    },
  };
  picture.set(capture);
  return picture;
}
