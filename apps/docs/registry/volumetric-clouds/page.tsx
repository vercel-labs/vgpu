'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createCloudsView } from './demo/clouds-view';

/** The page of `volumetric-clouds`: the cloud layer over its sky from the horizon, the wind moving it, live. */
export function Example() {
  return <PageCanvas name="volumetric-clouds" createView={createCloudsView} />;
}

export default Example;
