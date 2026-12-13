'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createPanelsView } from './demo/panels-view';

/** The page of `improved-perlin-noise`: the noise, its gradient as a normal map, and a fractal sum, moving through the third coordinate. */
export function Example() {
  return <PageCanvas name="improved-perlin-noise" createView={createPanelsView} />;
}

export default Example;
