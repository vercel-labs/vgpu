'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createCloudsView } from './demo/clouds-view';

/** The page of `raymarched-cloud-layer`: the cloud layer over its sky from the horizon, the wind moving it, live. */
export function Example() {
  return <PageCanvas name="raymarched-cloud-layer" createView={createCloudsView} />;
}

export default Example;
