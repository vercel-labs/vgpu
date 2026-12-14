import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';

import { releaseTarget } from '../../page-support/release-target';
import { createPresent } from '../../thumbnail-support/present';
import cellsShader from './cells.wgsl';

/** The time of the card, seconds. */
export const CELLS_VIEW_TIME = 3;

export interface CellsView {
  encode(frame: Frame, output: Target | Surface, time: number): void;
  dispose(): void;
}

export async function createCellsView(gpu: Gpu, output: Target | Surface): Promise<CellsView> {
  const picture = target(gpu, { size: output.size, format: 'rgba16float' });
  const cells = effect(gpu, cellsShader, { label: 'cellular-noise-cells' });
  const present = createPresent(gpu);
  return {
    encode(frame, current, time) {
      const size = current.size;
      if (picture.size[0] !== size[0] || picture.size[1] !== size[1]) picture.resize(size);
      cells.set({ view: { size: [size[0], size[1]], time } });
      frame.pass(picture, cells);
      present.encode(frame, current, picture);
    },
    dispose() {
      present.dispose();
      cells.dispose();
      releaseTarget(picture);
    },
  };
}
