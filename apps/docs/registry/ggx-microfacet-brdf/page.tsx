'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createSpheresView } from './demo/spheres-view';

/** The page of `ggx-microfacet-brdf`: plastic, gold and brushed-metal spheres from smooth to rough, the key light swinging. */
export function Example() {
  return <PageCanvas name="ggx-microfacet-brdf" createView={createSpheresView} />;
}

export default Example;
