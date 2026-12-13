/**
 * The view of `pcg-hash`, drawn the same way by its page (`../page.tsx`, through `../../page-support/`)
 * and by its committed card (`../render-thumbnail.ts`): `cells.wgsl` in an HDR target the size of the
 * output, then encoded as sRGB (`../../thumbnail-support/present.ts`). Browser-safe.
 */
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
  const cells = effect(gpu, cellsShader, { label: 'pcg-hash-cells' });
  const present = createPresent(gpu);
  return {
    encode(frame, current, time) {
      const size = current.size;
      if (picture.size[0] !== size[0] || picture.size[1] !== size[1]) picture.resize(size);
      // A new layout every 1.5 s; the noise cells re-roll eight times a second.
      cells.set({ view: { size: [size[0], size[1]], seed: Math.floor(time / 1.5), step: Math.floor(time * 8) } });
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
