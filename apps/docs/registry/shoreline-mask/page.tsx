'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createShoreView } from './demo/shore-view';

export function Example() {
  return <PageCanvas name="shoreline-mask" createView={createShoreView} />;
}

export default Example;
