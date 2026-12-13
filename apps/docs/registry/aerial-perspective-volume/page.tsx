'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createTerrainView } from './demo/terrain-view';

/** The page of `aerial-perspective-volume`: hills without and with the volume's air, and the raw volume. */
export function Example() {
  return <PageCanvas name="aerial-perspective-volume" createView={createTerrainView} />;
}

export default Example;
