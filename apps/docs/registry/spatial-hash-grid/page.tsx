'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createGridView } from './demo/grid-view';

export function Example() {
  return <PageCanvas name="spatial-hash-grid" createView={createGridView} />;
}

export default Example;
