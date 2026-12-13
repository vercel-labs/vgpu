'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createCompareView } from './demo/compare-view';

/** The page of `hosek-wilkie-sky`: its sky beside sky-view-lut's at the same sun, the sun going down and back up. */
export function Example() {
  return <PageCanvas name="hosek-wilkie-sky" createView={createCompareView} />;
}

export default Example;
