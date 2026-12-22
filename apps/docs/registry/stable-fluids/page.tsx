'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createFluidView } from './demo/fluid-view';

export function Example() {
  return <PageCanvas name="stable-fluids" createView={createFluidView} />;
}

export default Example;
