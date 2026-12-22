'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createSceneView } from './demo/scene-view';

/** The page of `instanced-bvh`: one ring mesh, three moving instances. */
export function Example() {
  return <PageCanvas name="instanced-bvh" createView={createSceneView} />;
}

export default Example;
