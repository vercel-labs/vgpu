'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createMarchingCubesView } from './demo/picture';
import { meta } from './meta';

export function Example() {
  return <PageCanvas name="marching-cubes" createView={createMarchingCubesView} requiredLimits={meta.thumb.requiredLimits} />;
}

export default Example;
