'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createMarchingCubesView } from './demo/picture';

export function Example() {
  return <PageCanvas name="marching-cubes" createView={createMarchingCubesView} />;
}

export default Example;
