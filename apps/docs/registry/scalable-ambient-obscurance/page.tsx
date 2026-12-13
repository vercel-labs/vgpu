'use client';

import { PageCanvas } from '../page-support/page-canvas';
import { createPicture } from './demo/picture';

export function Example() {
  return <PageCanvas name="scalable-ambient-obscurance" createView={createPicture} />;
}

export default Example;
