'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createHeightView } from './demo/height-view';

/** The page of `gerstner-waves`: its raw output, the height of the summed waves from above in grey, live. */
export function Example() {
  return <PageCanvas name="gerstner-waves" createView={createHeightView} />;
}

export default Example;
