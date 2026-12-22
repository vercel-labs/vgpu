'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createShadingView } from './demo/shading-view';

/** The page of `microfacet-water`: the demo's sea under a low sun, shaded by the item, camera fixed, waves moving. */
export function Example() {
  return <PageCanvas name="microfacet-water" createView={createShadingView} />;
}

export default Example;
