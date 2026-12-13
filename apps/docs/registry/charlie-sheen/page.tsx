'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createSpheresView } from './demo/spheres-view';

/** The page of `charlie-sheen`: cloth balls from sharp to soft sheen, the sheen alone above and velvet below. */
export function Example() {
  return <PageCanvas name="charlie-sheen" createView={createSpheresView} />;
}

export default Example;
