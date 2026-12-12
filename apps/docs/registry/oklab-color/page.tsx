'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createPaletteView } from './demo/palette-view';

/** The page of `oklab-color`: the sRGB gamut in Oklch, hues drifting, over gradients mixed in linear sRGB and in Oklab. */
export function Example() {
  return <PageCanvas name="oklab-color" createView={createPaletteView} />;
}

export default Example;
