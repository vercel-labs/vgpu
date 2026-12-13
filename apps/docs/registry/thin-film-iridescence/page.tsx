'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createSpheresView } from './demo/spheres-view';

/** The page of `thin-film-iridescence`: oxide-coated metal from thin to thick film, and soap bubbles. */
export function Example() {
  return <PageCanvas name="thin-film-iridescence" createView={createSpheresView} />;
}

export default Example;
