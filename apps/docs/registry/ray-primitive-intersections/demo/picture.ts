/**
 * What `ray-primitive-intersections` draws on its page and its card (`scene.wgsl`): a small scene traced
 * with the item's four tests, in linear sRGB, into a target the caller presents.
 */
import { NO_ORBIT, type PageOrbitView } from '../../page-support/orbit';
import { effect, type Frame, type Gpu, type Target } from 'vgpu';

import sceneShader from './scene.wgsl';

/** The time of the card, seconds. */
export const TIME = 0;

export interface ScenePicture {
  /** Draws the scene at `time` seconds (the camera circles) over the whole `output`. */
  encode(frame: Frame, output: Target, time: number, orbit?: PageOrbitView): void;
  dispose(): void;
}

export function createScenePicture(gpu: Gpu): ScenePicture {
  const view = effect(gpu, sceneShader, { label: 'ray-primitive-intersections-scene' });
  return {
    encode(frame, output, time, orbit = NO_ORBIT) {
      view.set({ scene: { orbit: [orbit.yaw, orbit.pitch, orbit.zoom], size: [output.size[0], output.size[1]], time, _pad: 0 } });
      frame.pass(output, view);
    },
    dispose() {
      view.dispose();
    },
  };
}
