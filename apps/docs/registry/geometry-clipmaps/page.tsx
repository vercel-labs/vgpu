'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createTerrainView } from './demo/terrain-view';

export function Example() {
  return <PageCanvas name="geometry-clipmaps" createView={createTerrainView} />;
}

export default Example;
