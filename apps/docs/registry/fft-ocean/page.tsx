'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createHeightView } from './demo/height-view';

/** The page of `fft-ocean`: its raw output, the height of one field in grey, live. */
export function Example() {
  return <PageCanvas name="fft-ocean" createView={createHeightView} />;
}

export default Example;
