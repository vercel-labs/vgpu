'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createSlopeView } from './demo/slope-view';

export function Example() {
  return <PageCanvas name="virtual-pipe-erosion" createView={createSlopeView} />;
}

export default Example;
