'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createSunView } from './demo/sun-view';

/** The page of `froxel-volumetric-fog`: light shafts through standing stones in ground fog, the sun swinging slowly. */
export function Example() {
  return <PageCanvas name="froxel-volumetric-fog" createView={createSunView} />;
}

export default Example;
