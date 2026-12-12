'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createSceneView } from './demo/scene-view';

/** The page of `sah-bvh`: node visits across a folded torus. */
export function Example() {
  return <PageCanvas name="sah-bvh" createView={createSceneView} />;
}

export default Example;
