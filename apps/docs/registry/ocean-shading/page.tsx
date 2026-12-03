'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createShadingView } from './demo/shading-view';

/** The page of `ocean-shading`: the demo's sea under a low sun, shaded by the item, camera fixed, waves moving. */
export function Example() {
  return <PageCanvas name="ocean-shading" createView={createShadingView} />;
}

export default Example;
