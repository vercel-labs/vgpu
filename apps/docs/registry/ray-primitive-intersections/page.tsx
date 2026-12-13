'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createSceneView } from './demo/scene-view';

/** The page of `ray-primitive-intersections`: a floor, spheres, a box and a tetrahedron traced with its four tests, the camera circling. */
export function Example() {
  return <PageCanvas name="ray-primitive-intersections" createView={createSceneView} />;
}

export default Example;
