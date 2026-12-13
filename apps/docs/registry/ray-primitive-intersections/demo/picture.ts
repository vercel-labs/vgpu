/**
 * What `ray-primitive-intersections` draws on its page and its card (`scene.wgsl`): a small scene traced
 * with the item's four tests, in linear sRGB, into a target the caller presents.
 */
import { effect, type Frame, type Gpu, type Target } from 'vgpu';

import sceneShader from './scene.wgsl';

/** The time of the card, seconds. */
export const TIME = 0;

export interface ScenePicture {
  /** Draws the scene at `time` seconds (the camera circles) over the whole `output`. */
  encode(frame: Frame, output: Target, time: number): void;
  dispose(): void;
}

export function createScenePicture(gpu: Gpu): ScenePicture {
  const view = effect(gpu, sceneShader, { label: 'ray-primitive-intersections-scene' });
  return {
    encode(frame, output, time) {
      view.set({ scene: { size: [output.size[0], output.size[1]], time, _pad: 0 } });
      frame.pass(output, view);
    },
    dispose() {
      view.dispose();
    },
  };
}
