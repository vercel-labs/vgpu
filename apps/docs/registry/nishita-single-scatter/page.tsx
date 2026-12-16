'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createNishitaView } from './demo/view';

/** The page of `nishita-single-scatter`: the sun setting behind a spherical atmosphere. */
export function Example() {
  return <PageCanvas name="nishita-single-scatter" createView={createNishitaView} />;
}

export default Example;
