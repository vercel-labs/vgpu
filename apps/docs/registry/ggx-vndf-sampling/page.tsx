'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createLobesView } from './demo/lobes-view';

/**
 * The page of `ggx-vndf-sampling`: each disc is the hemisphere of reflected directions seen from above.
 * Rows: the view 0, 45 and 75 degrees from the normal; columns: roughness from smooth to rough. Colour:
 * the density `ggxReflectionPdf`; white dots: samples of `ggxSampleReflection`; cyan ring: the mirror
 * direction.
 */
export function Example() {
  return <PageCanvas name="ggx-vndf-sampling" createView={createLobesView} />;
}

export default Example;
