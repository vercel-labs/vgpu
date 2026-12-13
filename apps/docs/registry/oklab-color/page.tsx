'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createPaletteView } from './demo/palette-view';

/**
 * The page of `oklab-color`: the sRGB gamut in Oklch (hue across, lightness down, hues drifting) over four
 * gradients, each mixed in linear sRGB (beside an outlined square) and in Oklab (beside a filled square).
 */
export function Example() {
  return <PageCanvas name="oklab-color" createView={createPaletteView} />;
}

export default Example;
