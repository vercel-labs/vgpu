'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createSphView } from './demo/sph-view';
import { meta } from './meta';

export function Example() {
  return <PageCanvas name="sph-fluid" createView={createSphView} requiredLimits={meta.thumb.requiredLimits} />;
}

export default Example;
