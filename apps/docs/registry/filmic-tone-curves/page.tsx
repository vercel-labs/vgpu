'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createCurvesView } from './demo/curves-view';

/** The page of `filmic-tone-curves`: each curve's raw output on exposure ramps, hues turning slowly. */
export function Example() {
  return <PageCanvas name="filmic-tone-curves" createView={createCurvesView} />;
}

export default Example;
