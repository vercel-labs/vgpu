'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createSpheresView } from './demo/spheres-view';

/** The page of `ltc-area-lights`: silver spheres from smooth to rough under two rectangle lights. */
export function Example() {
  return <PageCanvas name="ltc-area-lights" createView={createSpheresView} />;
}

export default Example;
