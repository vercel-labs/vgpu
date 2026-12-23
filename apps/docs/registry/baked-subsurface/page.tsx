'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createView } from './demo/view';

export function Example() {
  return (
    <PageCanvas
      name="baked-subsurface"
      createView={createView}
      requiredLimits={{ maxStorageBuffersInVertexStage: 3 }}
    />
  );
}

export default Example;
