/**
 * What `charlie-sheen` draws on its page and its card (`cloth.wgsl`): two rows of cloth balls from sharp
 * to soft sheen, in linear values, into a target the caller presents. The item's table is computed once
 * when the picture is created.
 */
import { effect, type Frame, type Gpu, type Target } from 'vgpu';

import { createCharlieSheenTable } from '../charlie-sheen';
import clothShader from './cloth.wgsl';

/** The time of the card, seconds. */
export const TIME = 0;

export interface ClothPicture {
  /** Draws the balls at `time` seconds (the key light swings) over the whole `output`. */
  encode(frame: Frame, output: Target, time: number): void;
  dispose(): void;
}

export async function createClothPicture(gpu: Gpu): Promise<ClothPicture> {
  const table = createCharlieSheenTable(gpu, { label: 'charlie-sheen-demo-table' });
  const view = effect(gpu, clothShader, { label: 'charlie-sheen-cloth', set: { table: table.texture, tableSampler: table.sampler } });
  return {
    encode(frame, output, time) {
      view.set({ cloth: { size: [output.size[0], output.size[1]], time, _pad: 0 } });
      frame.pass(output, view);
    },
    dispose() {
      view.dispose();
      table.dispose();
    },
  };
}
