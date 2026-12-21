'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createCellsView } from './demo/cells-view';

export function Example() {
  return <PageCanvas name="cellular-noise" createView={createCellsView} />;
}

export default Example;
