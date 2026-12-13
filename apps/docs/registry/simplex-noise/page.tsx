'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createPanelsView } from './demo/panels-view';

/** The page of `simplex-noise`: 2D noise, the 3D gradient as a normal map, and 4D noise looping in time. */
export function Example() {
  return <PageCanvas name="simplex-noise" createView={createPanelsView} />;
}

export default Example;
