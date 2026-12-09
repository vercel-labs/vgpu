/**
 * Shared by the `render-thumbnail.ts` and the pages of the registry items: puts a picture a demo drew
 * (usually into an `rgba8unorm-srgb` or `rgba16float` target, where the shader's linear output is
 * meant to be encoded) into the thumbnail target the script gives, which is a plain `rgba8unorm`, or
 * into a page's canvas. `left` and `right` must have the size of the output.
 *
 * It is tooling for the previews and pages, not part of any item: nothing here ships with an item.
 */
import { effect, type Frame, type Gpu, type Surface, type Target } from 'vgpu';

import presentShader from './present.wgsl';

export interface PresentOptions {
  /** Draw `right` from this column on (pixels). Default: the whole picture comes from `left`. */
  readonly split?: number;
  /** Width of the line on the seam, pixels. Default 0. */
  readonly divider?: number;
  /** Grey of that line as a display value, 0 black to 1 white. Default 0. */
  readonly dividerGrey?: number;
}

export interface Present {
  /** Adds a pass that writes `left` (and `right` from `options.split` on) into `output`. */
  encode(frame: Frame, output: Target | Surface, left: Target, right?: Target, options?: PresentOptions): void;
  dispose(): void;
}

export function createPresent(gpu: Gpu): Present {
  const view = effect(gpu, presentShader, { label: 'registry-thumbnail-present' });
  return {
    encode(frame, output, left, right = left, options = {}) {
      view.set({
        settings: {
          split: options.split ?? output.size[0],
          // An `-srgb` output encodes on write; anything else gets the bytes encoded here.
          encode: output.format.endsWith('-srgb') ? 0 : 1,
          divider: options.divider ?? 0,
          dividerGrey: options.dividerGrey ?? 0,
        },
        left,
        right,
      });
      frame.pass(output, view);
    },
    dispose() {
      view.dispose();
    },
  };
}
