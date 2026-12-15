'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createSurfaceNetsView } from './demo/picture';
import { meta } from './meta';

export function Example() {
  return <PageCanvas name="surface-nets" createView={createSurfaceNetsView} requiredLimits={meta.thumb.requiredLimits} />;
}

export default Example;
