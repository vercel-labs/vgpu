'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createSceneView } from './demo/scene-view';

/** The page of `refit-bvh`: 5,000 tumbling blocks around a mirror ball, all of them moving. */
export function Example() {
  return <PageCanvas name="refit-bvh" createView={createSceneView} />;
}

export default Example;
