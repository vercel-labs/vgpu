'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createSceneView } from './demo/scene-view';

/** The page of `light-tree`: any lamp against the lamps that matter. */
export function Example() {
  return <PageCanvas name="light-tree" createView={createSceneView} />;
}

export default Example;
