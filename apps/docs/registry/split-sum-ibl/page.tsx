'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createSpheresView } from './demo/spheres-view';

/** The page of `split-sum-ibl`: gold and plastic spheres from mirror to rough, lit only by a turning studio environment. */
export function Example() {
  return <PageCanvas name="split-sum-ibl" createView={createSpheresView} />;
}

export default Example;
