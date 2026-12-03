'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createSkyView } from './demo/sky-view';

/** The page of `sky-atmosphere`: the sky at the horizon, the sun going down below it and back up, live. */
export function Example() {
  return <PageCanvas name="sky-atmosphere" createView={createSkyView} />;
}

export default Example;
