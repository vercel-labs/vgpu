/**
 * What `blelloch-scan` draws on its page and its card: a grid of cells, some live (`flags.wgsl`), the
 * exclusive scan of the flags (the item, `createBlellochScan`) giving each live cell its slot,
 * compaction into those slots (`scatter.wgsl`), and both grids side by side (`panels.wgsl`), in linear
 * sRGB, into a target the caller presents. One frame: three compute passes and one draw.
 */
import { compute, effect, storage, type Frame, type Gpu, type StorageBuffer, type Target } from 'vgpu';

import { createBlellochScan } from '../blelloch-scan';
import flagsShader from './flags.wgsl';
import panelsShader from './panels.wgsl';
import scatterShader from './scatter.wgsl';

/** The time of the card, seconds. */
export const TIME = 2;

const CELLS = 96 * 96;

export interface CompactionPicture {
  /** Draws the grids at `time` seconds (the blobs drift) over the whole `output`. */
  encode(frame: Frame, output: Target, time: number): void;
  dispose(): void;
}

export async function createCompactionPicture(gpu: Gpu): Promise<CompactionPicture> {
  const flags = storage(gpu, CELLS * 4, 'read-write');
  const ranks = storage(gpu, CELLS * 4, 'read-write');
  const compacted = storage(gpu, CELLS * 4, 'read-write');
  const scan = await createBlellochScan(gpu, { maxCount: CELLS, label: 'blelloch-scan-demo' });
  const makeFlags = compute(gpu, flagsShader, { label: 'blelloch-scan-demo-flags', set: { flags } });
  const scatter = compute(gpu, scatterShader, { label: 'blelloch-scan-demo-scatter', set: { flags, ranks, compacted } });
  const view = effect(gpu, panelsShader, { label: 'blelloch-scan-demo-panels', set: { flags, compacted, total: scan.total } });
  await Promise.all([makeFlags.compile(), scatter.compile()]);
  const groups = Math.ceil(CELLS / 64);
  return {
    encode(frame, output, time) {
      makeFlags.set({ clock: { time, _pad0: 0, _pad1: 0, _pad2: 0 } });
      frame.computePass({ label: 'blelloch-scan-demo-flags' }, (pass) => pass.dispatch(makeFlags, groups));
      scan.encode(frame, flags, ranks, CELLS);
      frame.computePass({ label: 'blelloch-scan-demo-scatter' }, (pass) => pass.dispatch(scatter, groups));
      view.set({ panels: { size: [output.size[0], output.size[1]], _pad0: 0, _pad1: 0 } });
      frame.pass(output, view);
    },
    dispose() {
      view.dispose();
      scatter.dispose();
      makeFlags.dispose();
      scan.dispose();
      for (const buffer of [flags, ranks, compacted] as (StorageBuffer & { destroy?: () => void })[]) buffer.destroy?.();
    },
  };
}
