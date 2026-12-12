'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createDotsView } from './demo/dots-view';

/** The page of `owen-scrambled-sobol`: the first points of the sequence in two pairs of dimensions beside random numbers, doubling in count. */
export function Example() {
  return <PageCanvas name="owen-scrambled-sobol" createView={createDotsView} />;
}

export default Example;
