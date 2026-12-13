'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createCompactionView } from './demo/compaction-view';

/** The page of `blelloch-scan`: drifting live cells (left) compacted in reading order at the slots their scan gives them (right). */
export function Example() {
  return <PageCanvas name="blelloch-scan" createView={createCompactionView} />;
}

export default Example;
