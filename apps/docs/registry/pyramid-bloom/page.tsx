'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createSplitView } from './demo/split-view';

/** The page of `pyramid-bloom`: bright points and shapes on black, left half without bloom, right half with it, live. */
export function Example() {
  return <PageCanvas name="pyramid-bloom" createView={createSplitView} />;
}

export default Example;
