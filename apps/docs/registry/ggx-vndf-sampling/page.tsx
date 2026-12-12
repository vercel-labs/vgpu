'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createLobesView } from './demo/lobes-view';

/** The page of `ggx-vndf-sampling`: the density of reflected directions for three views and five roughnesses, with drifting samples on top. */
export function Example() {
  return <PageCanvas name="ggx-vndf-sampling" createView={createLobesView} />;
}

export default Example;
