'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createSpheresView } from './demo/spheres-view';

/** The page of `multiscatter-energy-compensation`: silver spheres from mirror to rough, single scattering above and compensated below. */
export function Example() {
  return <PageCanvas name="multiscatter-energy-compensation" createView={createSpheresView} />;
}

export default Example;
