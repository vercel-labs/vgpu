'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createSkyView } from './demo/sky-view';

/** The page of `sky-view-lut`: the sky at the horizon, the sun going down below it and back up, live. */
export function Example() {
  return <PageCanvas name="sky-view-lut" createView={createSkyView} />;
}

export default Example;
