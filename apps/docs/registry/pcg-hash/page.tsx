'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createCellsView } from './demo/cells-view';

/** The page of `pcg-hash`: its raw output, cells laid out and coloured by the hash, and per-pixel noise. */
export function Example() {
  return <PageCanvas name="pcg-hash" createView={createCellsView} />;
}

export default Example;
