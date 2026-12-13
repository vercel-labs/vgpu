'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createFlowView } from './demo/flow-view';

/** The page of `curl-noise`: the velocity field as streamlines coloured by direction, moving with time. */
export function Example() {
  return <PageCanvas name="curl-noise" createView={createFlowView} />;
}

export default Example;
