'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createViscosityView } from './demo/viscosity-view';
import { meta } from './meta';

export function Example() {
  return (
    <PageCanvas
      name="implicit-viscosity"
      createView={createViscosityView}
      requiredLimits={meta.thumb.requiredLimits}
    />
  );
}

export default Example;
