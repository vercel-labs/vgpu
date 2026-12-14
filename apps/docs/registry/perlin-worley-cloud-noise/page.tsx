'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createVolumeView } from './demo/volume-view';

export function Example() {
  return <PageCanvas name="perlin-worley-cloud-noise" createView={createVolumeView} />;
}

export default Example;
